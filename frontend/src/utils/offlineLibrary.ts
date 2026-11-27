import axios from 'axios';
import type { ServiceLineup, Song } from '../types';

export type SavedLibrary = { songs: Song[]; lineups: ServiceLineup[]; savedAt: string };
export type DownloadState = { phase: 'idle' | 'saving' | 'ready' | 'error'; completed: number; total: number; savedAt?: string; message?: string };
const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '', timeout: 20000 });
let activeDownload: Promise<void> | null = null;
let state: DownloadState = { phase: 'idle', completed: 0, total: 0 };
const listeners = new Set<() => void>();
export const getDownloadState = () => state;
export function subscribeDownloads(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
function publish(next: DownloadState) { state = next; listeners.forEach(listener => listener()); }

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('fgft-offline-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('library');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readSavedLibrary(): Promise<SavedLibrary | undefined> {
  try {
    const db = await database();
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('library', 'readonly');
      const request = transaction.objectStore('library').get('current');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      transaction.oncomplete = () => db.close();
      transaction.onabort = () => db.close();
    });
  } catch { return undefined; }
}

async function saveLibrary(library: SavedLibrary) {
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('library', 'readwrite');
    transaction.objectStore('library').put(library, 'current');
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => { db.close(); reject(transaction.error); };
    transaction.onabort = () => { db.close(); reject(transaction.error); };
  });
}

// Commit a complete snapshot atomically. A failed refresh cannot erase a working download.
export function downloadLibrary(): Promise<void> {
  if (activeDownload) return activeDownload;
  activeDownload = (async () => {
    const previous = await readSavedLibrary();
    if (!navigator.onLine) {
      publish({ phase: previous ? 'ready' : 'error', completed: 0, total: 0, savedAt: previous?.savedAt,
        message: previous ? undefined : 'Connect to the internet once to download your songs and lineups.' });
      return;
    }
    publish({ phase: 'saving', completed: 0, total: 0, savedAt: previous?.savedAt });
    try {
      let songs: Song[] = [];
      let lineups: ServiceLineup[] = [];
      try {
        const { data } = await api.get<{ songs: Song[]; lineups: ServiceLineup[] }>('/api/offline');
        if (!Array.isArray(data.songs) || !Array.isArray(data.lineups)) throw new Error('Invalid library');
        songs = data.songs;
        lineups = data.lineups;
        if (songs.some(song => !Array.isArray(song.sections)) || lineups.some(lineup => !Array.isArray(lineup.sections))) throw new Error('Incomplete library');
        publish({ ...state, total: songs.length + lineups.length, completed: songs.length + lineups.length });
      } catch (error) {
        if (!axios.isAxiosError(error) || error.response?.status !== 404) throw error;
      const [songIndex, lineupIndex] = await Promise.all([
        api.get<Song[]>('/api/songs').then(response => response.data),
        api.get<ServiceLineup[]>('/api/lineups').then(response => response.data),
      ]);
      if (!Array.isArray(songIndex) || !Array.isArray(lineupIndex)) throw new Error('Invalid library');
      const jobs = [
        ...songIndex.map(song => async () => {
          const { data } = await api.get<Song>(`/api/songs/${encodeURIComponent(song.id)}`);
          if (!Array.isArray(data.sections)) throw new Error('Missing lyrics');
          songs.push(data);
        }),
        ...lineupIndex.map(lineup => async () => {
          const { data } = await api.get<ServiceLineup>(`/api/lineups/${encodeURIComponent(lineup.id)}`);
          if (!Array.isArray(data.sections)) throw new Error('Missing lineup');
          lineups.push(data);
        }),
      ];
      publish({ ...state, total: jobs.length });
      // Small batches avoid flooding the API or a phone connection.
      for (let index = 0; index < jobs.length; index += 3) {
        await Promise.all(jobs.slice(index, index + 3).map(job => job()));
        publish({ ...state, completed: Math.min(index + 3, jobs.length) });
      }
      songs.sort((a, b) => songIndex.findIndex(song => song.id === a.id) - songIndex.findIndex(song => song.id === b.id));
      lineups.sort((a, b) => lineupIndex.findIndex(lineup => lineup.id === a.id) - lineupIndex.findIndex(lineup => lineup.id === b.id));
      }
      // Referenced songs must be available before calling the download complete.
      if (lineups.some(lineup => lineup.sections.some(section => section.songs.some(entry => !songs.some(song => song.id === entry.song_id))))) {
        throw new Error('A lineup references unavailable lyrics');
      }
      const savedAt = new Date().toISOString();
      await saveLibrary({ songs, lineups, savedAt });
      publish({ phase: 'ready', completed: songs.length + lineups.length, total: songs.length + lineups.length, savedAt });
    } catch {
      publish({ ...state, phase: 'error', savedAt: previous?.savedAt,
        message: previous ? 'Could not check for updates. Your previously downloaded songs and lineups are still available.' : 'Download is not ready. Keep this page open with an internet connection, then retry.' });
    }
  })().finally(() => { activeDownload = null; });
  return activeDownload;
}

export async function withOfflineFallback<T>(online: () => Promise<T>, saved: (library: SavedLibrary) => T | undefined): Promise<T> {
  try {
    if (!navigator.onLine) throw new Error('Offline');
    return await online();
  } catch (error) {
    // Do not resurrect records the server explicitly says have been removed or denied.
    if (axios.isAxiosError(error) && [401, 403, 404].includes(error.response?.status || 0)) throw error;
    const library = await readSavedLibrary();
    const result = library && saved(library);
    if (result !== undefined) {
      window.dispatchEvent(new Event('fgft-using-saved-library'));
      return result;
    }
    throw error;
  }
}

export function requireOnline() {
  if (!navigator.onLine) throw new Error('Connect to the internet to save changes. Offline access is read-only.');
}

export async function refreshAfterLibraryChange() {
  if (activeDownload) await activeDownload;
  await downloadLibrary();
}
