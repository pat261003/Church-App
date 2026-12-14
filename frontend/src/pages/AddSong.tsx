import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { addSong } from '../api/songs';
import { SongSection } from '../types';
import { ALL_KEYS } from '../utils/transpose';
import SongSectionsEditor, { createSection } from '../components/SongSectionsEditor';
import AppDialog from '../components/AppDialog';

export default function AddSong() {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [originalKey, setOriginalKey] = useState('G');
  const [artist, setArtist] = useState('');
  const [tags, setTags] = useState('');
  const [sections, setSections] = useState<SongSection[]>([
    createSection('Verse 1', 0),
    createSection('Chorus', 1),
  ]);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    // Ignore submit events from nested dialog forms rendered through React portals.
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    if (!title.trim()) return toast.error('Song title is required');
    const completedSections = sections.filter(section => section.section_type.trim() && section.content.trim());
    if (completedSections.length === 0) return toast.error('Add lyrics or chords to at least one section');
    if (sections.some(section => section.content.trim() && !section.section_type.trim())) return toast.error('Name each section that has lyrics or chords');

    setSubmitting(true);
    try {
      const song = await addSong({
        title,
        original_key: originalKey,
        current_key: originalKey,
        artist,
        tags,
        sections: completedSections.map((section, index) => ({
          ...section,
          section_order: index,
        })),
      });
      toast.success(`"${song.title}" added!`);
      navigate(`/songs/${song.id}`);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(msg || 'Failed to add song');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppDialog title="Add new song" onClose={() => navigate('/songs')}>
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
        {/* Song info */}
        <div className="card flex flex-col gap-3">
          <h2 className="font-semibold text-primary">Song Info</h2>
          <div>
            <label htmlFor="song-title" className="text-sm font-medium text-gray-600 mb-1 block">
              Title <span className="text-red-500">*</span>
            </label>
            <input id="song-title"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="e.g. Amazing Grace"
              className="input-field"
            />
          </div>

          <div className="grid grid-cols-1 min-[400px]:grid-cols-2 gap-3">
            <div>
              <label htmlFor="song-key" className="text-sm font-medium text-gray-600 mb-1 block">
                Key <span className="text-red-500">*</span>
              </label>
            <select id="song-key"
                value={originalKey}
                onChange={e => setOriginalKey(e.target.value)}
                className="input-field"
              >
                {ALL_KEYS.map(k => <option key={k} value={k}>{k}</option>)}
              </select>
            </div>

            <div>
              <label htmlFor="song-artist" className="text-sm font-medium text-gray-600 mb-1 block">Artist / Source</label>
            <input id="song-artist"
                value={artist}
                onChange={e => setArtist(e.target.value)}
                placeholder="Optional"
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label htmlFor="song-tags" className="text-sm font-medium text-gray-600 mb-1 block">
              Tags <span className="text-xs text-gray-400">(comma-separated)</span>
            </label>
            <input id="song-tags"
              value={tags}
              onChange={e => setTags(e.target.value)}
              placeholder="e.g. Worship, Hymn, Fast"
              className="input-field"
            />
          </div>
        </div>

        {/* Sections */}
        <SongSectionsEditor sections={sections} setSections={setSections} saveActionLabel="Save Song" />

        <div className="flex gap-3">
          <button type="submit" disabled={submitting} className="btn-primary flex-1">
            {submitting ? 'Saving...' : 'Save Song'}
          </button>

          <button
            type="button"
            onClick={() => navigate('/songs')}
            className="btn-secondary"
          >
            Cancel
          </button>
        </div>
      </form>
    </AppDialog>
  );
}
