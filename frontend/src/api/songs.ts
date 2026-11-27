import { withOfflineFallback, requireOnline, refreshAfterLibraryChange } from '../utils/offlineLibrary';
import axios from 'axios';
import { Song } from '../types';

const BASE = import.meta.env.VITE_API_URL || '';
const api = axios.create({ baseURL: BASE, timeout: 12000 });
api.interceptors.request.use(config => { if (config.method !== 'get') requireOnline(); return config; });
api.interceptors.response.use(response => { if (response.config.method !== 'get') void refreshAfterLibraryChange(); return response; });

export const fetchSongs = () =>
  withOfflineFallback(() => api.get<Song[]>('/api/songs').then(r => r.data), library => library.songs);

export const searchSongs = (q: string) =>
  withOfflineFallback(() => api.get<Song[]>(`/api/songs/search?q=${encodeURIComponent(q)}`).then(r => r.data), library => library.songs.filter(song => [song.title, song.artist, song.tags].some(value => value?.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()))));

export const fetchSong = (id: string) =>
  withOfflineFallback(() => api.get<Song>(`/api/songs/${id}`).then(r => r.data), library => library.songs.find(item => item.id === id));

export const addSong = (data: Omit<Song, 'id' | 'normalized_title' | 'created_at' | 'updated_at'>) =>
  api.post<Song>('/api/songs', data).then(r => r.data);

export const updateSong = (
  id: string,
  data: Omit<Song, 'id' | 'normalized_title' | 'created_at' | 'updated_at'>
) => api.put<Song>(`/api/songs/${id}`, data).then(r => r.data);

export const deleteSong = (id: string) =>
  api.delete(`/api/songs/${id}`).then(r => r.data);

export const getSongDocxExportUrl = (id: string): string =>
  `${BASE}/api/songs/${id}/export/docx`;
