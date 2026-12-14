import { useEffect, useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { fetchSongs } from '../api/songs';
import { LineupSection, ServiceLineupInput, Song } from '../types';
import AppDialog from './AppDialog';
import { rankSearchResults } from '../utils/searchRanking';

const DEFAULT_SECTIONS = ['Opening Song', 'Fast Song', 'Slow Song'];
const OPTIONAL_SECTIONS = [
  'Offering Song',
  'Closing Song',
  'Special Number',
  'Communion Song',
  'Prayer Song',
  'Other',
];

type LineupSongItem = LineupSection['songs'][number];

type SortableLineupSong = LineupSongItem & {
  client_id?: string;
  id?: string;
};

type SortableLineupSection = Omit<LineupSection, 'songs'> & {
  client_id?: string;
  id?: string;
  songs: SortableLineupSong[];
};

type DndSensors = ReturnType<typeof useSensors>;

function makeClientId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function getSectionDragId(section: SortableLineupSection, index: number) {
  return section.client_id || section.id || `section-${index}`;
}

function getSongDragId(song: SortableLineupSong, index: number) {
  return song.client_id || song.id || `song-${index}`;
}

function getSongTitle(songId: string, songs: Song[]) {
  const found = songs.find(song => song.id === songId);

  return found?.title || 'No song selected';
}

function ReorderButton({ direction, label, disabled, onClick }: {
  direction: 'up' | 'down';
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" className="btn-secondary text-xs px-3" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      Move {direction}
    </button>
  );
}

function formatLocalDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function getTodayDate() {
  return formatLocalDate(new Date());
}

function getNextSundayDate() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const day = today.getDay();
  const daysUntilSunday = day === 0 ? 0 : 7 - day;

  const nextSunday = new Date(today);
  nextSunday.setDate(today.getDate() + daysUntilSunday);

  return formatLocalDate(nextSunday);
}

function getDateInputValue(dateValue: string | null | undefined) {
  if (!dateValue) return getTodayDate();

  return String(dateValue).slice(0, 10);
}

function titleHasSunday(title: string) {
  return title.toLowerCase().includes('sunday');
}

function createSection(sectionName: string, order: number): SortableLineupSection {
  return {
    client_id: makeClientId(),
    section_name: sectionName,
    section_order: order,
    songs: [],
  };
}

function createSongItem(songId = '', order = 0): SortableLineupSong {
  return {
    client_id: makeClientId(),
    song_id: songId,
    song_order: order,
    key_override: '',
    song_link: '',
    notes: '',
  };
}

function withClientIds(sections: SortableLineupSection[]): SortableLineupSection[] {
  return sections.map((section, index) => ({
    ...section,
    client_id: section.client_id || section.id || makeClientId(),
    section_order: index,
    songs: section.songs.map((song, songIndex) => ({
      ...song,
      client_id: song.client_id || song.id || makeClientId(),
      song_order: songIndex,
    })),
  }));
}

function reorderSections(sections: SortableLineupSection[]) {
  return sections.map((section, index) => ({
    ...section,
    section_order: index,
    songs: section.songs.map((song, songIndex) => ({
      ...song,
      song_order: songIndex,
    })),
  }));
}

function reorderSongs(songs: SortableLineupSong[]) {
  return songs.map((song, index) => ({
    ...song,
    song_order: index,
  }));
}

function SortableReorderSong({
  song,
  songIndex,
  songs,
  onMove,
}: {
  song: SortableLineupSong;
  songIndex: number;
  songs: Song[];
  onMove: (direction: 'up' | 'down') => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: getSongDragId(song, songIndex),
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`rounded-xl border border-church-border bg-[rgb(var(--color-surface))] p-3 transition-all ${
        isDragging ? 'opacity-70 shadow-lg scale-[1.02]' : ''
      }`}
    >
      <div className="flex items-center gap-3">
        <div
          {...attributes}
          {...listeners}
          className="flex h-11 w-11 shrink-0 cursor-grab items-center justify-center rounded-lg bg-church-lightblue text-primary active:cursor-grabbing touch-none"
          aria-label={'Drag to reorder song ' + (songIndex + 1) + '. Use Move up or Move down as an alternative.'}
          title="Drag to reorder"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold text-primary uppercase tracking-wide">
            Song #{songIndex + 1}
          </p>

          <p className="font-bold text-church-navy break-words leading-tight">
            {getSongTitle(song.song_id, songs)}
          </p>

          {(song.key_override || song.notes) && (
            <p className="text-xs text-gray-500 mt-1 break-words">
              {song.key_override ? `Key: ${song.key_override}` : ''}
              {song.key_override && song.notes ? ' • ' : ''}
              {song.notes || ''}
            </p>
          )}
        </div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <ReorderButton direction="up" label={'Move song ' + (songIndex + 1) + ' up'} disabled={songIndex === 0} onClick={() => onMove('up')} />
        <ReorderButton direction="down" label={'Move song ' + (songIndex + 1) + ' down'} disabled={songIndex === songs.length - 1} onClick={() => onMove('down')} />
      </div>
    </div>
  );
}

function SortableReorderSection({
  section,
  sectionIndex,
  songs,
  sensors,
  handleSongDragEnd,
  onMoveSection,
  onMoveSong,
  sectionCount,
}: {
  section: SortableLineupSection;
  sectionIndex: number;
  songs: Song[];
  sensors: DndSensors;
  handleSongDragEnd: (sectionIndex: number, event: DragEndEvent) => void;
  onMoveSection: (direction: 'up' | 'down') => void;
  onMoveSong: (songIndex: number, direction: 'up' | 'down') => void;
  sectionCount: number;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: getSectionDragId(section, sectionIndex),
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`rounded-2xl border border-church-border bg-white p-3 transition-all ${
        isDragging ? 'opacity-70 shadow-xl scale-[1.01]' : ''
      }`}
    >
      <div className="flex items-center gap-3">
        <div
          {...attributes}
          {...listeners}
          className="flex h-11 w-11 shrink-0 cursor-grab items-center justify-center rounded-lg bg-church-lightblue text-primary active:cursor-grabbing touch-none"
          aria-label={'Drag to reorder section ' + (sectionIndex + 1) + '. Use Move up or Move down as an alternative.'}
          title="Drag to reorder section"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold text-primary uppercase tracking-wide">
            Section #{sectionIndex + 1}
          </p>

          <p className="font-bold text-church-navy break-words leading-tight">
            {section.section_name || 'Untitled Section'}
          </p>

          <p className="text-xs text-gray-500 mt-1">
            {section.songs.length} song(s)
          </p>
        </div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <ReorderButton direction="up" label={'Move section ' + (sectionIndex + 1) + ' up'} disabled={sectionIndex === 0} onClick={() => onMoveSection('up')} />
        <ReorderButton direction="down" label={'Move section ' + (sectionIndex + 1) + ' down'} disabled={sectionIndex === sectionCount - 1} onClick={() => onMoveSection('down')} />
      </div>

      <div className="mt-3 rounded-xl bg-church-lightblue p-3">
        <p className="text-xs font-bold text-primary mb-2">
          Songs in this section
        </p>

        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={event => handleSongDragEnd(sectionIndex, event)}
        >
          <SortableContext
            items={section.songs.map((song, songIndex) => getSongDragId(song, songIndex))}
            strategy={verticalListSortingStrategy}
          >
            <div className="flex flex-col gap-2">
              {section.songs.length === 0 ? (
                <p className="text-xs text-gray-400 py-2">
                  No songs added in this section yet.
                </p>
              ) : (
                section.songs.map((song, songIndex) => (
                  <SortableReorderSong
                    key={getSongDragId(song, songIndex)}
                    song={song}
                    songIndex={songIndex}
                    songs={songs}
                    onMove={direction => onMoveSong(songIndex, direction)}
                  />
                ))
              )}
            </div>
          </SortableContext>
        </DndContext>
      </div>
    </div>
  );
}

export default function LineupForm({
  initialData,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initialData?: Partial<ServiceLineupInput>;
  submitLabel: string;
  onSubmit: (data: ServiceLineupInput) => Promise<void>;
  onCancel: () => void;
}) {
  const isEditing = Boolean(initialData?.service_date);

  const [songs, setSongs] = useState<Song[]>([]);
  const [loadingSongs, setLoadingSongs] = useState(true);

  const [title, setTitle] = useState(initialData?.title || 'Sunday Worship Service');
  const [serviceDate, setServiceDate] = useState(
    initialData?.service_date
      ? getDateInputValue(initialData.service_date)
      : titleHasSunday(initialData?.title || 'Sunday Worship Service')
        ? getNextSundayDate()
        : getTodayDate()
  );
  const [dateTouched, setDateTouched] = useState(false);

  const [songLeader, setSongLeader] = useState(initialData?.song_leader || '');
  const [notes, setNotes] = useState(initialData?.notes || '');
  const [sectionToAdd, setSectionToAdd] = useState('Offering Song');
  const [submitting, setSubmitting] = useState(false);
  const [reorderMode, setReorderMode] = useState(false);
  const [sectionDraft, setSectionDraft] = useState<{ section: SortableLineupSection; index: number | null } | null>(null);
  const [songDraft, setSongDraft] = useState<{ song: SortableLineupSong; sectionIndex: number; songIndex: number | null } | null>(null);
  const [songSearch, setSongSearch] = useState('');
  const [songSearchTouched, setSongSearchTouched] = useState(false);

  const [sections, setSections] = useState<SortableLineupSection[]>(
    initialData?.sections?.length
      ? withClientIds(initialData.sections as SortableLineupSection[])
      : DEFAULT_SECTIONS.map((name, index) => createSection(name, index))
  );

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        delay: 200,
        tolerance: 5,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  useEffect(() => {
    fetchSongs()
      .then(setSongs)
      .catch(() => toast.error('Failed to load songs'))
      .finally(() => setLoadingSongs(false));
  }, []);

  useEffect(() => {
    if (!songDraft?.song.song_id || songSearchTouched) return;
    const selected = songs.find(song => song.id === songDraft.song.song_id);
    if (selected) setSongSearch(selected.title);
  }, [songDraft?.song.song_id, songs, songSearchTouched]);

  useEffect(() => {
    if (isEditing) return;
    if (dateTouched) return;

    if (titleHasSunday(title)) {
      setServiceDate(getNextSundayDate());
    }
  }, [title, isEditing, dateTouched]);

  function addSection() {
    const name = sectionToAdd === 'Other' ? 'New Section' : sectionToAdd;
    setSectionDraft({ section: createSection(name, sections.length), index: null });
  }

  function openSectionEditor(sectionIndex: number) {
    setSectionDraft({ section: { ...sections[sectionIndex] }, index: sectionIndex });
  }

  function saveSectionDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sectionDraft?.section.section_name.trim()) return toast.error('Section name is required');
    if (sectionDraft.index === null) {
      setSections(prev => reorderSections([...prev, { ...sectionDraft.section, section_name: sectionDraft.section.section_name.trim() }]));
    } else {
      setSections(prev => prev.map((section, index) => index === sectionDraft.index
        ? { ...section, section_name: sectionDraft.section.section_name.trim() }
        : section));
    }
    setSectionDraft(null);
    toast.success(`Section updated in this form. Tap ${submitLabel} to save the lineup.`);
  }

  function removeSection(sectionIndex: number) {
    setSections(prev =>
      reorderSections(prev.filter((_, index) => index !== sectionIndex))
    );
  }

  function moveSection(sectionIndex: number, direction: 'up' | 'down') {
    setSections(prev => {
      const nextIndex = sectionIndex + (direction === 'up' ? -1 : 1);
      if (nextIndex < 0 || nextIndex >= prev.length) return prev;
      return reorderSections(arrayMove(prev, sectionIndex, nextIndex));
    });
  }

  function moveSong(sectionIndex: number, songIndex: number, direction: 'up' | 'down') {
    setSections(prev => prev.map((section, index) => {
      if (index !== sectionIndex) return section;
      const nextIndex = songIndex + (direction === 'up' ? -1 : 1);
      if (nextIndex < 0 || nextIndex >= section.songs.length) return section;
      return { ...section, songs: reorderSongs(arrayMove(section.songs, songIndex, nextIndex)) };
    }));
  }

  function addSongToSection(sectionIndex: number) {
    if (songs.length === 0) {
      toast.error('No songs available yet');
      return;
    }

    setSongSearch('');
    setSongSearchTouched(false);
    setSongDraft({ song: createSongItem('', sections[sectionIndex].songs.length), sectionIndex, songIndex: null });
  }

  function openSongEditor(sectionIndex: number, songIndex: number) {
    const song = { ...sections[sectionIndex].songs[songIndex] };
    setSongSearch(songs.find(item => item.id === song.song_id)?.title || '');
    setSongSearchTouched(false);
    setSongDraft({ song, sectionIndex, songIndex });
  }

  function saveSongDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!songDraft?.song.song_id) return toast.error('Choose a song first');
    setSections(prev => prev.map((section, sectionIndex) => {
      if (sectionIndex !== songDraft.sectionIndex) return section;
      const nextSongs = [...section.songs];
      if (songDraft.songIndex === null) nextSongs.push(songDraft.song);
      else nextSongs[songDraft.songIndex] = songDraft.song;
      return { ...section, songs: reorderSongs(nextSongs) };
    }));
    setSongDraft(null);
    setSongSearch('');
    setSongSearchTouched(false);
    toast.success(`Song updated in this form. Tap ${submitLabel} to save the lineup.`);
  }

  function removeSongFromSection(sectionIndex: number, songIndex: number) {
    setSections(prev =>
      prev.map((section, index) =>
        index === sectionIndex
          ? {
              ...section,
              songs: reorderSongs(section.songs.filter((_, sIndex) => sIndex !== songIndex)),
            }
          : section
      )
    );
  }

  function handleSectionDragEnd(event: DragEndEvent) {
    const { active, over } = event;

    if (!over || active.id === over.id) return;

    setSections(prev => {
      const oldIndex = prev.findIndex((section, index) => getSectionDragId(section, index) === active.id);
      const newIndex = prev.findIndex((section, index) => getSectionDragId(section, index) === over.id);

      if (oldIndex === -1 || newIndex === -1) return prev;

      return reorderSections(arrayMove(prev, oldIndex, newIndex));
    });
  }

  function handleSongDragEnd(sectionIndex: number, event: DragEndEvent) {
    const { active, over } = event;

    if (!over || active.id === over.id) return;

    setSections(prev =>
      prev.map((section, index) => {
        if (index !== sectionIndex) return section;

        const oldIndex = section.songs.findIndex((song, songIndex) => getSongDragId(song, songIndex) === active.id);
        const newIndex = section.songs.findIndex((song, songIndex) => getSongDragId(song, songIndex) === over.id);

        if (oldIndex === -1 || newIndex === -1) return section;

        return {
          ...section,
          songs: reorderSongs(arrayMove(section.songs, oldIndex, newIndex)),
        };
      })
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    if (!title.trim()) return toast.error('Title is required');
    if (!serviceDate) return toast.error('Service date is required');
    if (!songLeader.trim()) return toast.error('Song leader is required');

    const cleanSections = reorderSections(sections)
      .map(section => {
        const { client_id: _sectionClientId, songs: sectionSongs, ...sectionWithoutClientId } = section;

        return {
          ...sectionWithoutClientId,
          section_name: section.section_name.trim(),
          songs: sectionSongs
            .filter(song => song.song_id)
            .map((song, index) => {
              const { client_id: _songClientId, ...songWithoutClientId } = song;

              return {
                ...songWithoutClientId,
                song_order: index,
                key_override: song.key_override?.trim() || null,
                song_link: song.song_link?.trim() || null,
                notes: song.notes?.trim() || null,
              };
            }),
        };
      })
      .filter(section => section.section_name && section.songs.length > 0);

    if (cleanSections.length === 0) {
      return toast.error('Add at least one song to the lineup');
    }

    setSubmitting(true);
    try {
      await onSubmit({
        title: title.trim(),
        service_date: serviceDate,
        song_leader: songLeader.trim(),
        notes: notes.trim(),
        sections: cleanSections as LineupSection[],
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-5 pb-6">
      <div className="card flex flex-col gap-3">
        <h2 className="font-semibold text-primary">Service Info</h2>

        <div>
          <label className="text-sm font-medium text-gray-600 mb-1 block">
            Title <span className="text-red-500">*</span>
          </label>
          <input
            value={title}
            onChange={e => setTitle(e.target.value)}
            className="input-field text-base sm:text-sm"
            placeholder="Sunday Worship Service"
          />
          <p className="text-[11px] text-gray-400 mt-1">
            If the title contains “Sunday”, the date will auto-select the nearest Sunday unless you manually change it.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-sm font-medium text-gray-600 mb-1 block">
              Date <span className="text-red-500">*</span>
            </label>
            <input
              type="date"
              value={serviceDate}
              onChange={e => {
                setDateTouched(true);
                setServiceDate(e.target.value);
              }}
              className="input-field text-base sm:text-sm"
            />
          </div>

          <div>
            <label className="text-sm font-medium text-gray-600 mb-1 block">
              Song Leader <span className="text-red-500">*</span>
            </label>
            <input
              value={songLeader}
              onChange={e => setSongLeader(e.target.value)}
              className="input-field text-base sm:text-sm"
              placeholder="e.g. Me"
            />
          </div>
        </div>

        <div>
          <label className="text-sm font-medium text-gray-600 mb-1 block">
            Notes
          </label>
          <textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            rows={3}
            className="resize-none input-field text-base sm:text-sm"
            placeholder="Optional notes..."
          />
        </div>
      </div>

      <div className="card flex flex-col gap-4 song-lineup-bordered-fields">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="font-semibold text-primary">Song Lineup</h2>
            <p className="text-xs text-gray-400">
              {reorderMode
                ? 'Drag sections or songs, or use the Move up and Move down buttons.'
                : 'Add songs, leader keys, and optional song links.'}
            </p>
            <p className="mt-1 text-xs font-medium text-primary">Changes are saved when you tap {submitLabel} at the bottom.</p>
          </div>

          <button
            type="button"
            onClick={() => setReorderMode(prev => !prev)}
            className={reorderMode ? 'btn-primary text-sm w-full sm:w-auto' : 'btn-secondary text-sm w-full sm:w-auto'}
          >
            {reorderMode ? 'Done Reordering' : 'Reorder Lineup'}
          </button>
        </div>

        {reorderMode ? (
          <div className="flex flex-col gap-3">
            <div className="rounded-xl bg-primary-light p-3">
              <p className="text-sm font-semibold text-church-navy">
                Reorder Mode
              </p>
              <p className="text-xs text-gray-500 mt-1">
                Drag the grip or use Move up and Move down. Inputs are hidden while reordering.
              </p>
            </div>

            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleSectionDragEnd}
            >
              <SortableContext
                items={sections.map((section, index) => getSectionDragId(section, index))}
                strategy={verticalListSortingStrategy}
              >
                <div className="flex flex-col gap-3">
                  {sections.map((section, sectionIndex) => (
                    <SortableReorderSection
                      key={getSectionDragId(section, sectionIndex)}
                      section={section}
                      sectionIndex={sectionIndex}
                      songs={songs}
                      sensors={sensors}
                      handleSongDragEnd={handleSongDragEnd}
                      onMoveSection={direction => moveSection(sectionIndex, direction)}
                      onMoveSong={(songIndex, direction) => moveSong(sectionIndex, songIndex, direction)}
                      sectionCount={sections.length}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <p className="text-xs text-gray-400">
                  Use Reorder Lineup if you need to rearrange sections or songs.
                </p>
              </div>

              <div className="flex gap-2 w-full sm:w-auto">
                <select
                  value={sectionToAdd}
                  onChange={e => setSectionToAdd(e.target.value)}
                  className="input-field text-sm flex-1 sm:w-auto"
                >
                  {[...DEFAULT_SECTIONS, ...OPTIONAL_SECTIONS].map(section => (
                    <option key={section} value={section}>{section}</option>
                  ))}
                </select>

                <button type="button" onClick={addSection} className="btn-secondary text-sm">
                  + Section
                </button>
              </div>
            </div>

            {sections.map((section, sectionIndex) => (
              <div key={getSectionDragId(section, sectionIndex)} className="border border-church-border rounded-xl p-3 sm:p-4 bg-white flex flex-col gap-3">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-church-navy break-words">{section.section_name || 'Untitled section'}</h3>
                    <p className="text-xs text-gray-500 mt-1">{section.songs.length} song{section.songs.length === 1 ? '' : 's'}</p>
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    <button type="button" className="btn-secondary text-xs" onClick={() => openSectionEditor(sectionIndex)}>Edit section</button>
                    <button type="button" className="btn-quiet-danger" onClick={() => removeSection(sectionIndex)}>Remove</button>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  {section.songs.length === 0 ? (
                    <p className="text-xs text-gray-400 py-2">No songs added in this section yet.</p>
                  ) : (
                    section.songs.map((song, songIndex) => (
                      <div key={getSongDragId(song, songIndex)} className="bg-church-lightblue rounded-lg p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-church-navy break-words">{getSongTitle(song.song_id, songs)}</p>
                          <p className="text-xs text-gray-500 break-words mt-1">
                            {song.key_override ? `Leader key: ${song.key_override}` : 'Use song’s original key'}
                            {song.notes ? ` · ${song.notes}` : ''}
                            {song.song_link ? ' · Link added' : ''}
                          </p>
                        </div>
                        <div className="flex gap-2 flex-wrap">
                          <button type="button" className="btn-secondary text-xs" onClick={() => openSongEditor(sectionIndex, songIndex)}>Edit</button>
                          <button type="button" className="btn-quiet-danger" onClick={() => removeSongFromSection(sectionIndex, songIndex)}>Remove</button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <button type="button" onClick={() => addSongToSection(sectionIndex)} disabled={loadingSongs} className="btn-secondary text-sm w-full mt-1">
                  + Add song
                </button>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="form-actions">
        <button type="submit" disabled={submitting} className="btn-primary flex-1 py-3">
          {submitting ? 'Saving...' : submitLabel}
        </button>

        <button type="button" onClick={onCancel} className="btn-secondary py-3">
          Cancel
        </button>
      </div>
    </form>
    {sectionDraft && <AppDialog title={sectionDraft.index === null ? 'Add section' : 'Edit section'} onClose={() => setSectionDraft(null)}>
      <form onSubmit={saveSectionDraft} className="flex flex-col gap-4">
        <div>
          <label htmlFor="lineup-section-name" className="block text-sm font-medium text-gray-600 mb-1">Section name</label>
          <input id="lineup-section-name" autoFocus value={sectionDraft.section.section_name} onChange={e => setSectionDraft(current => current ? { ...current, section: { ...current.section, section_name: e.target.value } } : current)} className="input-field" placeholder="Opening song, Fast song..." />
        </div>
        <div className="form-actions">
          <button type="submit" className="btn-primary">Apply section</button>
          <button type="button" className="btn-secondary" onClick={() => setSectionDraft(null)}>Cancel</button>
        </div>
      </form>
    </AppDialog>}
    {songDraft && <AppDialog title={songDraft.songIndex === null ? 'Add song to lineup' : 'Edit lineup song'} onClose={() => { setSongDraft(null); setSongSearch(''); setSongSearchTouched(false); }}>
      <form onSubmit={saveSongDraft} className="flex flex-col gap-4">
        <div>
          <label htmlFor="lineup-song-search" className="block text-sm font-semibold text-gray-700 mb-1">Find a song</label>
          <input
            id="lineup-song-search"
            type="search"
            autoFocus
            disabled={loadingSongs}
            value={songSearch}
            onChange={event => {
              const value = event.target.value;
              setSongSearch(value);
              setSongSearchTouched(true);
              setSongDraft(current => {
                if (!current) return current;
                const selected = songs.find(song => song.id === current.song.song_id);
                const keepSelection = selected?.title.toLocaleLowerCase() === value.trim().toLocaleLowerCase();
                return keepSelection ? current : { ...current, song: { ...current.song, song_id: '' } };
              });
            }}
            className="input-field w-full"
            placeholder="Type the song title or artist"
            aria-describedby="lineup-song-help"
          />
          <p id="lineup-song-help" className="mt-1 text-xs text-gray-500">Choose a result to add it to this lineup.</p>
          <div className="lineup-song-search-results mt-2" role="listbox" aria-label="Matching songs">
            {rankSearchResults(songs, songSearch, song => [song.title, song.artist || '', song.tags || ''], song => song.title)
              .slice(0, 8)
              .map(song => (
                <button
                  type="button"
                  key={song.id}
                  role="option"
                  aria-selected={songDraft.song.song_id === song.id}
                  onClick={() => {
                    setSongSearch(song.title);
                    setSongSearchTouched(true);
                    setSongDraft(current => current ? { ...current, song: { ...current.song, song_id: song.id } } : current);
                  }}
                  className={`lineup-song-search-result${songDraft.song.song_id === song.id ? ' is-selected' : ''}`}
                >
                  <span>{song.title}</span>
                  <small>{song.artist || 'No artist'}{song.original_key ? ` · Key ${song.original_key}` : ''}</small>
                </button>
              ))}
            {songs.length === 0 && <p className="rounded-lg bg-primary-light p-3 text-sm text-gray-600">{loadingSongs ? 'Loading songs…' : 'No songs are available yet.'}</p>}
            {songs.length > 0 && rankSearchResults(songs, songSearch, song => [song.title, song.artist || '', song.tags || ''], song => song.title).length === 0 && <p className="rounded-lg bg-primary-light p-3 text-sm text-gray-600">No matching song. Try another title.</p>}
          </div>
          {songDraft.song.song_id && <p className="mt-2 text-sm font-semibold text-primary">Selected: {getSongTitle(songDraft.song.song_id, songs)}</p>}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="lineup-song-key" className="block text-sm font-medium text-gray-600 mb-1">Leader key</label>
            <input id="lineup-song-key" value={songDraft.song.key_override || ''} onChange={e => setSongDraft(current => current ? { ...current, song: { ...current.song, key_override: e.target.value } } : current)} className="input-field" placeholder="Optional, e.g. E" />
          </div>
          <div>
            <label htmlFor="lineup-song-link" className="block text-sm font-medium text-gray-600 mb-1">Song link</label>
            <input id="lineup-song-link" type="url" value={songDraft.song.song_link || ''} onChange={e => setSongDraft(current => current ? { ...current, song: { ...current.song, song_link: e.target.value } } : current)} className="input-field" placeholder="Optional link" />
          </div>
        </div>
        <div>
          <label htmlFor="lineup-song-notes" className="block text-sm font-medium text-gray-600 mb-1">Notes</label>
          <input id="lineup-song-notes" value={songDraft.song.notes || ''} onChange={e => setSongDraft(current => current ? { ...current, song: { ...current.song, notes: e.target.value } } : current)} className="input-field" placeholder="Optional" />
        </div>
        <div className="form-actions">
          <button type="submit" className="btn-primary" disabled={loadingSongs || !songDraft.song.song_id}>{songDraft.songIndex === null ? 'Add to lineup draft' : 'Apply song changes'}</button>
          <button type="button" className="btn-secondary" onClick={() => { setSongDraft(null); setSongSearch(''); setSongSearchTouched(false); }}>Cancel</button>
        </div>
      </form>
    </AppDialog>}
    </>
  );
}
