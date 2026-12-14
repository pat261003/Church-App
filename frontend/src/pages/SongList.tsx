import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { fetchSongs, searchSongs, deleteSong } from '../api/songs';
import { Song } from '../types';
import ConfirmModal from '../components/ConfirmModal';
import LoadError from '../components/LoadError';
import LoadingSpinner from '../components/LoadingSpinner';
import { rankSearchResults } from '../utils/searchRanking';

export default function SongList() {
  const [songs, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [composing, setComposing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [deleteTarget, setDeleteTarget] = useState<Song | null>(null);

  useEffect(() => {
    if (composing) return;
    let stale = false;
    setLoading(true);
    setError('');
    const timer = window.setTimeout(async () => {
      try {
        const data = await (search.trim() ? searchSongs(search.trim()) : fetchSongs());
        if (!stale) setSongs(rankSearchResults(data, search, song => [song.title, song.artist || '', song.tags || ''], song => song.title));
      } catch {
        if (!stale) setError('Songs could not be loaded');
      } finally {
        if (!stale) setLoading(false);
      }
    }, search ? 300 : 0);
    return () => { stale = true; window.clearTimeout(timer); };
  }, [search, retry, composing]);

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      await deleteSong(deleteTarget.id);
      setSongs(prev => prev.filter(s => s.id !== deleteTarget.id));
      toast.success(`"${deleteTarget.title}" deleted`);
      setDeleteTarget(null);
    } catch {
      toast.error('Failed to delete song');
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div><h1 className="text-2xl font-bold text-church-navy">Song Library</h1><p className="text-sm text-gray-500 mt-1">Lyrics, chords, and keys for every service.</p></div>
        <Link to="/songs/add" className="library-online-action btn-primary text-sm">+ Add Song</Link>
      </div>

      <div className="search-field"><input
        ref={input}
        type="search" aria-label="Search songs"
        onCompositionStart={() => setComposing(true)}
        onCompositionEnd={() => setComposing(false)}
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder="Search by title, artist, or tag..."
        className="input-field-2"
      />{search && <button type="button" aria-label="Clear search" onClick={() => { setSearch(''); input.current?.focus(); }}>Clear</button>}</div>

      {loading ? (
        <LoadingSpinner label={search ? 'Searching songs...' : 'Loading songs...'} />
      ) : error ? <LoadError message={error} onRetry={() => setRetry(value => value + 1)} /> : songs.length === 0 ? (
        <div className="card text-center py-16 text-gray-500">
          <h2 className="text-lg font-semibold mb-2 text-primary">{search ? 'Try another search' : 'Build your song library'}</h2>
          <p className="mb-4">{search ? 'No songs found.' : 'No songs added yet.'}</p>
          {!search && <Link to="/songs/add" className="library-online-action btn-primary text-sm">Add First Song</Link>}
        </div>
      ) : (
        <div className="library-grid">
          {songs.map(s => (
            <div key={s.id} className="card library-card">
              <div className="flex flex-col gap-3">
                <div className="min-w-0">
                  <Link
                    to={`/songs/${s.id}`}
                    className="font-bold text-church-navy hover:text-primary transition-colors break-words block text-lg"
                  >
                    {s.title}
                  </Link>

                  {s.artist && (
                    <p className="text-sm text-gray-500 mt-0.5">
                      {s.artist}
                    </p>
                  )}

                  <div className="flex gap-2 mt-2 flex-wrap">
                    <span className="text-xs bg-primary-light text-primary px-2 py-0.5 rounded-full font-semibold">
                      Key: {s.current_key || s.original_key}
                    </span>

                    {s.tags && s.tags.split(',').map(t => (
                      <span
                        key={t}
                        className="text-xs bg-[rgb(var(--color-surface))] border border-church-border text-gray-500 px-2 py-0.5 rounded-full"
                      >
                        {t.trim()}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="library-actions flex items-center justify-between gap-2 flex-wrap pt-3 border-t border-church-border">
                  <Link
                    to={`/songs/${s.id}`}
                    className="text-xs font-bold text-primary hover:underline"
                  >
                    Open Lyrics
                  </Link>

                  <div className="flex gap-2 flex-wrap">
                    <Link
                      to={`/songs/${s.id}/edit`}
                      className="library-online-action btn-edit-small"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"
                        />
                      </svg>
                      Edit
                    </Link>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(s)}
                      className="library-online-action btn-delete-small"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6M9 7h6m2 0H7m3-3h4a1 1 0 011 1v2H9V5a1 1 0 011-1z"
                        />
                      </svg>
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {deleteTarget && (
        <ConfirmModal
          title="Delete Song"
          message={`Delete "${deleteTarget.title}"? This cannot be undone.`}
          onConfirm={handleDelete}
          onCancel={() => setDeleteTarget(null)}
          confirmLabel="Delete"
          danger
        />
      )}
    </div>
  );
}
