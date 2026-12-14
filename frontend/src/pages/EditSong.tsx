import { useState, useEffect, type FormEvent } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { fetchSong, updateSong } from '../api/songs';
import { Song, SongSection } from '../types';
import LoadingSpinner from '../components/LoadingSpinner';
import { ALL_KEYS } from '../utils/transpose';
import SongSectionsEditor, { withClientIds } from '../components/SongSectionsEditor';
import AppDialog from '../components/AppDialog';

export default function EditSong() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [song, setSong] = useState<Song | null>(null);

  const [title, setTitle] = useState('');
  const [originalKey, setOriginalKey] = useState('G');
  const [artist, setArtist] = useState('');
  const [tags, setTags] = useState('');
  const [sections, setSections] = useState<SongSection[]>([]);

  useEffect(() => {
    if (!id) return;

    fetchSong(id)
      .then(data => {
        setSong(data);
        setTitle(data.title);
        setOriginalKey(data.original_key);
        setArtist(data.artist || '');
        setTags(data.tags || '');
        setSections(withClientIds(data.sections));
      })
      .catch(() => toast.error('Failed to load song'))
      .finally(() => setLoading(false));
  }, [id]);

  async function handleSubmit(e: FormEvent) {
    // Ignore submit events from nested dialog forms rendered through React portals.
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    if (!title.trim()) return toast.error('Title is required');
    if (!id) return;
    if (sections.some(s => !s.content.trim())) return toast.error('All sections need content');

    setSubmitting(true);
    try {
      await updateSong(id, {
        title: title.trim(),
        original_key: originalKey,
        current_key: originalKey,
        artist,
        tags,
        sections: sections.map((section, index) => ({
          ...section,
          section_order: index,
        })),
      });
      toast.success('Song saved');
      navigate(`/songs/${id}`, { replace: true });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(msg || 'Failed to update song');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <AppDialog title="Edit song" onClose={() => navigate(`/songs/${id}`)}><LoadingSpinner label="Loading song..." /></AppDialog>;
  if (!song) return <AppDialog title="Edit song" onClose={() => navigate(`/songs/${id}`)}><p className="text-center text-gray-400 py-12">Song not found.</p></AppDialog>;

  return (
    <AppDialog title="Edit song" onClose={() => navigate(`/songs/${id}`)}>
      <form noValidate onSubmit={handleSubmit} className="song-edit-form flex flex-col gap-5">
        <div className="card flex flex-col gap-3">
          <h2 className="font-semibold text-primary">Song Info</h2>

          <div>
            <label htmlFor="song-title" className="text-sm font-medium text-gray-600 mb-1 block">Title</label>
            <input id="song-title"
              value={title}
              onChange={e => setTitle(e.target.value)}
              className="input-field"
            />
          </div>

          <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-3">
            <div>
              <label htmlFor="song-key" className="text-sm font-medium text-gray-600 mb-1 block">Key</label>
            <select id="song-key"
                value={originalKey}
                onChange={e => setOriginalKey(e.target.value)}
                className="input-field"
              >
                {ALL_KEYS.map(k => <option key={k} value={k}>{k}</option>)}
              </select>
            </div>

            <div>
              <label htmlFor="song-artist" className="text-sm font-medium text-gray-600 mb-1 block">Artist</label>
            <input id="song-artist"
                value={artist}
                onChange={e => setArtist(e.target.value)}
                className="input-field"
                placeholder="Optional"
              />
            </div>
          </div>

          <div>
            <label htmlFor="song-tags" className="text-sm font-medium text-gray-600 mb-1 block">Tags</label>
            <input id="song-tags"
              value={tags}
              onChange={e => setTags(e.target.value)}
              className="input-field"
              placeholder="Worship, Hymn..."
            />
          </div>
        </div>

        <SongSectionsEditor sections={sections} setSections={setSections} saveActionLabel="Save Changes" />

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={submitting} className="btn-primary min-w-0 flex-1">
            {submitting ? 'Saving...' : 'Save Changes'}
          </button>

          <button
            type="button"
            onClick={() => navigate(`/songs/${id}`)}
            className="btn-secondary"
          >
            Cancel
          </button>
        </div>
      </form>
    </AppDialog>
  );
}
