import { useEffect, useId, useMemo, useRef, useState, type Dispatch, type SetStateAction, type FormEvent } from 'react';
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
import { SongSection } from '../types';
import AppDialog from './AppDialog';
import ChordSheet from './ChordSheet';
import { convertLegacyChordLines, extractChordNames } from '../utils/chordSheet';

const SECTION_SUGGESTIONS = [
  'Intro',
  'Verse 1',
  'Verse 2',
  'Verse 3',
  'Verse 4',
  'Pre-Chorus',
  'Chorus',
  'Chorus 2',
  'Bridge',
  'Bridge 2',
  'Tag',
  'Ending',
  'Outro',
  'Instrumental',
];

const PASTE_DRAFT_KEY = 'church-app-song-paste-draft';

type EditorMode = 'edit' | 'preview' | 'lyrics-only';

function makeClientId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function createSection(sectionType = 'Verse 1', order = 0): SongSection {
  return {
    client_id: makeClientId(),
    section_type: sectionType,
    section_order: order,
    content: '',
  };
}

export function withClientIds(sections: SongSection[]): SongSection[] {
  return sections.map((section, index) => ({
    ...section,
    client_id: section.client_id || section.id || makeClientId(),
    section_order: index,
  }));
}

function reorderSections(sections: SongSection[]) {
  return sections.map((section, index) => ({
    ...section,
    section_order: index,
  }));
}

function cleanHeading(line: string) {
  return line
    .trim()
    .replace(/^\[/, '')
    .replace(/\]$/, '')
    .replace(/:$/, '')
    .trim();
}

function detectSectionHeading(line: string) {
  const trimmedLine = line.trim();
  const cleaned = cleanHeading(line);
  const lower = cleaned.toLowerCase();

  if (!cleaned) return null;

  const isBracketedHeading = /^\[[^\]]+\]$/.test(trimmedLine);

  if (/^(intro|introduction)$/.test(lower)) return 'Intro';

  const verseMatch = lower.match(/^verse\s*(\d+)?$/);
  if (verseMatch) {
    return verseMatch[1] ? `Verse ${verseMatch[1]}` : 'Verse';
  }

  if (/^(pre[-\s]?chorus|pre chorus)$/.test(lower)) return 'Pre-Chorus';

  const chorusMatch = lower.match(/^(chorus|refrain)\s*(\d+)?$/);
  if (chorusMatch) {
    return chorusMatch[2] ? `Chorus ${chorusMatch[2]}` : 'Chorus';
  }

  const bridgeMatch = lower.match(/^bridge\s*(\d+)?$/);
  if (bridgeMatch) {
    return bridgeMatch[1] ? `Bridge ${bridgeMatch[1]}` : 'Bridge';
  }

  if (/^(tag)$/.test(lower)) return 'Tag';
  if (/^(ending|end)$/.test(lower)) return 'Ending';
  if (/^(outro)$/.test(lower)) return 'Outro';
  if (/^(instrumental|interlude)$/.test(lower)) return 'Instrumental';

  if (isBracketedHeading) {
    const shortVerseMatch = lower.match(/^v\s*(\d+)$/);
    if (shortVerseMatch) return `Verse ${shortVerseMatch[1]}`;

    const shortChorusMatch = lower.match(/^c\s*(\d+)$/);
    if (shortChorusMatch) return `Chorus ${shortChorusMatch[1]}`;

    const shortBridgeMatch = lower.match(/^br\s*(\d+)?$/);
    if (shortBridgeMatch) {
      return shortBridgeMatch[1] ? `Bridge ${shortBridgeMatch[1]}` : 'Bridge';
    }
  }

  return null;
}

function uniqueSectionName(baseName: string, existingNames: string[]) {
  if (baseName === 'Verse') {
    const verseCount = existingNames.filter(name =>
      name.toLowerCase().startsWith('verse')
    ).length;

    return `Verse ${verseCount + 1}`;
  }

  if (!existingNames.includes(baseName)) {
    return baseName;
  }

  let count = 2;
  let nextName = `${baseName} ${count}`;

  while (existingNames.includes(nextName)) {
    count++;
    nextName = `${baseName} ${count}`;
  }

  return nextName;
}

function isLikelyChordToken(token: string) {
  return /^[A-G](?:#|b)?(?:maj|min|m|dim|aug|sus|add|M)?[0-9]*(?:sus[0-9]*)?(?:add[0-9]*)?(?:[#b][0-9]+)*(?:\/[A-G](?:#|b)?)?$/.test(token);
}

function isLikelyChordLine(line: string) {
  const trimmed = line.trim();

  if (!trimmed) return false;

  const tokens = trimmed.split(/\s+/);

  return tokens.length > 0 && tokens.every(isLikelyChordToken);
}

function cleanSectionContent(linesToClean: string[]) {
  let start = 0;
  let end = linesToClean.length;

  while (start < end && linesToClean[start].trim() === '') {
    start++;
  }

  while (end > start && linesToClean[end - 1].trim() === '') {
    end--;
  }

  return linesToClean.slice(start, end).join('\n');
}

function normalizeSongTextPreserveSpacing(text: string) {
  const normalized = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00A0/g, ' ')
    .replace(/\t/g, '    ')
    .split('\n')
    .map(line => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{4,}/g, '\n\n\n');

  return cleanSectionContent(normalized.split('\n'));
}

function getLyricsOnlyText(content: string) {
  return content
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter(line => !isLikelyChordLine(line))
    .map(line => line.replace(/\[[^\]]+\]/g, '').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function sectionsToFullSongText(sections: SongSection[]) {
  return sections
    .map(section => {
      const heading = `[${section.section_type || 'Verse'}]`;
      const content = normalizeSongTextPreserveSpacing(convertLegacyChordLines(section.content || ''));

      return `${heading}\n${content}`;
    })
    .join('\n\n');
}

function parseFullSong(rawText: string): SongSection[] {
  const cleanedRawText = normalizeSongTextPreserveSpacing(rawText);
  const lines = cleanedRawText.split('\n');

  const parsedSections: SongSection[] = [];
  let currentSectionName = '';
  let currentLines: string[] = [];

  function saveCurrentSection() {
    const content = cleanSectionContent(currentLines);

    if (!content.trim()) return;

    const existingNames = parsedSections.map(section => section.section_type);
    const finalName = uniqueSectionName(currentSectionName || 'Verse', existingNames);

    parsedSections.push({
      client_id: makeClientId(),
      section_type: finalName,
      section_order: parsedSections.length,
      content,
    });

    currentLines = [];
  }

  for (const line of lines) {
    const heading = detectSectionHeading(line);

    if (heading) {
      saveCurrentSection();
      currentSectionName = heading;
      continue;
    }

    currentLines.push(line);
  }

  saveCurrentSection();

  if (parsedSections.length > 0) {
    return parsedSections;
  }

  const fallbackContent = cleanSectionContent(lines);

  if (!fallbackContent.trim()) return [];

  return [
    {
      client_id: makeClientId(),
      section_type: 'Verse 1',
      section_order: 0,
      content: fallbackContent,
    },
  ];
}

function CountSummary({
  content,
}: {
  content: string;
}) {
  const lines = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const chordLines = extractChordNames(content).length;
  const lyricLines = lines.filter(line => line.trim() && !isLikelyChordLine(line)).length;

  return (
    <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
      <div className="rounded-lg border border-slate-300 bg-white/70 p-2">
        <p className="font-bold text-primary">{lines.filter(line => line.trim()).length}</p>
        <p className="text-gray-500">Lines</p>
      </div>

      <div className="rounded-lg border border-slate-300 bg-white/70 p-2">
        <p className="font-bold text-primary">{chordLines}</p>
        <p className="text-gray-500">Chord</p>
      </div>

      <div className="rounded-lg border border-slate-300 bg-white/70 p-2">
        <p className="font-bold text-primary">{lyricLines}</p>
        <p className="text-gray-500">Lyrics</p>
      </div>
    </div>
  );
}

function ModeTabs({
  mode,
  onChange,
}: {
  mode: EditorMode;
  onChange: (mode: EditorMode) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-1 rounded-xl bg-church-lightblue p-1 border border-slate-300">
      <button
        type="button"
        onClick={() => onChange('edit')}
        className={`rounded-lg py-2.5 px-2 text-[11px] sm:text-xs font-bold transition-colors ${
          mode === 'edit'
            ? 'bg-primary text-white'
            : 'text-primary hover:bg-primary-light'
        }`}
      >
        Edit Chords
      </button>

      <button
        type="button"
        onClick={() => onChange('preview')}
        className={`rounded-lg py-2.5 px-2 text-[11px] sm:text-xs font-bold transition-colors ${
          mode === 'preview'
            ? 'bg-primary text-white'
            : 'text-primary hover:bg-primary-light'
        }`}
      >
        Preview
      </button>

      <button
        type="button"
        onClick={() => onChange('lyrics-only')}
        className={`rounded-lg py-2.5 px-2 text-[11px] sm:text-xs font-bold transition-colors ${
          mode === 'lyrics-only'
            ? 'bg-primary text-white'
            : 'text-primary hover:bg-primary-light'
        }`}
      >
        Lyrics Only
      </button>
    </div>
  );
}

function ChordContentEditor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const inputId = useId();

  function insertChordMarker() {
    const element = textarea.current;
    if (!element) return;
    const start = element.selectionStart;
    const end = element.selectionEnd;
    const next = `${value.slice(0, start)}[G]${value.slice(end)}`;
    onChange(next);
    requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(start + 1, start + 2);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <label htmlFor={inputId} className="text-sm font-medium text-gray-600">Lyrics and chords</label>
        <button type="button" className="btn-secondary text-sm" onMouseDown={event => event.preventDefault()} onClick={insertChordMarker}>Insert chord at cursor</button>
      </div>
      <textarea
        ref={textarea}
        id={inputId}
        value={value}
        onChange={event => onChange(event.target.value)}
        rows={10}
        className="input-field chord-content-textarea font-mono text-lg leading-8"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        placeholder={'[G]Amazing grace how [C]sweet the [G]sound'}
      />
      <p className="text-xs text-gray-500">Put the cursor before the word where a chord changes, then insert a chord marker. The chord stays attached when the line wraps.</p>
      <div className="rounded-lg bg-church-lightblue p-3" aria-label="Chord alignment preview">
        <ChordSheet content={value} />
      </div>
    </div>
  );
}

function SavedLookPreview({
  sections,
  mode,
}: {
  sections: SongSection[];
  mode: EditorMode;
}) {
  if (sections.length === 0) {
    return (
      <div className="rounded-xl border border-slate-300 bg-church-lightblue p-4 text-gray-400">
        No song content yet.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-300 bg-white p-3 sm:p-4">
      <div className="flex flex-col gap-5">
        {sections.map((section, index) => {
          const content = normalizeSongTextPreserveSpacing(section.content || '');
          const lyricsOnly = getLyricsOnlyText(content);

          return (
            <div key={section.client_id || section.id || index}>
              <span className="section-label mb-2 inline-block">
                {section.section_type}
              </span>

              {mode === 'lyrics-only' ? (
                <div className="chord-lyrics-box text-[15px] sm:text-base bg-church-lightblue rounded-lg p-4 max-w-full whitespace-pre-wrap leading-8">
                  {lyricsOnly || (
                    <span className="text-gray-400">
                      No lyrics found for this section.
                    </span>
                  )}
                </div>
              ) : (
                <div className="chord-lyrics-box font-mono text-base leading-relaxed bg-church-lightblue rounded-lg p-3 max-w-full">
                  <ChordSheet content={content} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SectionDetectionPreview({
  sections,
}: {
  sections: SongSection[];
}) {
  if (sections.length === 0) {
    return (
      <div className="rounded-xl border border-slate-300 bg-white/70 p-3 text-xs text-gray-500">
        No sections detected yet. Use headings like Verse 1, Chorus, Bridge, Intro, Ending.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-300 bg-white/70 p-3">
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-xs font-bold text-primary uppercase tracking-wide">
          Detected Sections
        </p>

        <span className="text-[11px] text-gray-500">
          {sections.length} section{sections.length !== 1 ? 's' : ''}
        </span>
      </div>

      <div className="flex flex-col gap-2 max-h-52 overflow-y-auto pr-1">
        {sections.map((section, index) => {
          const lyricPreview = getLyricsOnlyText(section.content)
            .split('\n')
            .find(line => line.trim()) || 'No lyric line preview';

          return (
            <div
              key={`${section.section_type}-${index}`}
              className="rounded-lg border border-slate-200 bg-white p-2"
            >
              <p className="text-sm font-bold text-church-navy">
                {index + 1}. {section.section_type}
              </p>

              <p className="text-[11px] text-gray-500 mt-0.5 line-clamp-1">
                {lyricPreview}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SortableSection({
  section,
  index,
  sectionMode,
  onEdit,
  onRemove,
}: {
  section: SongSection;
  index: number;
  sectionMode: EditorMode;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: section.client_id || section.id || String(index),
  });
  const style = { transform: CSS.Transform.toString(transform), transition };
  const previewMode = sectionMode;
  const lyricPreview = getLyricsOnlyText(section.content).split('\n').find(line => line.trim()) || 'No lyrics added yet';

  return (
    <div ref={setNodeRef} style={style} className={`border border-slate-300 rounded-2xl p-3 sm:p-4 bg-white ${isDragging ? 'opacity-70 shadow-lg' : ''}`}>
      <div className="flex items-start gap-3">
        <button type="button" {...attributes} {...listeners} className="flex h-11 w-11 shrink-0 cursor-grab items-center justify-center rounded-xl bg-church-lightblue text-primary active:cursor-grabbing touch-none border border-slate-300" aria-label={`Drag to reorder ${section.section_type}. Use keyboard controls if needed.`} title="Drag to reorder">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <h3 className="font-semibold text-church-navy break-words">{section.section_type || 'Untitled section'}</h3>
              <p className="text-xs text-gray-500 mt-1 line-clamp-2">{lyricPreview}</p>
            </div>
            {sectionMode === 'edit' && <div className="flex gap-2 flex-wrap">
              <button type="button" className="btn-secondary text-xs" onClick={onEdit}>Edit section</button>
              <button type="button" className="btn-quiet-danger" onClick={onRemove}>Remove</button>
            </div>}
          </div>
          <div className="mt-3">
            {sectionMode === 'edit' ? (
              <div className="rounded-xl border border-slate-200 bg-church-lightblue p-3 text-base leading-relaxed text-church-navy break-words">
                <ChordSheet content={section.content} />
              </div>
            ) : <SavedLookPreview sections={[section]} mode={previewMode} />}
          </div>
        </div>
      </div>
    </div>
  );
}
export default function SongSectionsEditor({
  sections,
  setSections,
  saveActionLabel = 'Save Changes',
}: {
  sections: SongSection[];
  setSections: Dispatch<SetStateAction<SongSection[]>>;
  saveActionLabel?: string;
}) {
  const [newSectionName, setNewSectionName] = useState('Verse 1');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [fullSongText, setFullSongText] = useState('');
  const [sectionMode, setSectionMode] = useState<EditorMode>('edit');
  const [fullSongMode, setFullSongMode] = useState<EditorMode>('edit');
  const [savedDraft, setSavedDraft] = useState('');
  const [sectionDraft, setSectionDraft] = useState<SongSection | null>(null);
  const [editingSectionIndex, setEditingSectionIndex] = useState<number | null>(null);

  const hasExistingSongContent = sections.some(section => section.content.trim());

  useEffect(() => {
    if (sections.some(section => !section.client_id)) {
      setSections(prev => withClientIds(prev));
    }
  }, [sections, setSections]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(PASTE_DRAFT_KEY) || '';
      setSavedDraft(saved);
    } catch {
      // Ignore localStorage errors.
    }
  }, []);

  useEffect(() => {
    try {
      if (fullSongText.trim()) {
        localStorage.setItem(PASTE_DRAFT_KEY, fullSongText);
        setSavedDraft(fullSongText);
      }
    } catch {
      // Ignore localStorage errors.
    }
  }, [fullSongText]);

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

  const detectedSections = useMemo(() => {
    if (!fullSongText.trim()) return [];

    return parseFullSong(fullSongText);
  }, [fullSongText]);

  function removeSection(index: number) {
    setSections(prev => reorderSections(prev.filter((_, sectionIndex) => sectionIndex !== index)));
  }

  function openSectionEditor(index: number | null) {
    setEditingSectionIndex(index);
    const section = index === null
      ? createSection(newSectionName.trim() || 'Verse 1', sections.length)
      : { ...sections[index] };
    setSectionDraft({ ...section, content: convertLegacyChordLines(section.content) });
  }

  function saveSection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sectionDraft?.section_type.trim()) return toast.error('Section name is required');
    if (!sectionDraft.content.trim()) return toast.error('Add lyrics or chords before saving this section');
    const saved = { ...sectionDraft, section_type: sectionDraft.section_type.trim(), content: normalizeSongTextPreserveSpacing(sectionDraft.content) };
    if (editingSectionIndex === null) {
      setSections(prev => reorderSections([...prev, { ...saved, section_order: prev.length }]));
    } else {
      setSections(prev => reorderSections(prev.map((section, index) => index === editingSectionIndex ? saved : section)));
    }
    setNewSectionName(saved.section_type);
    setSectionDraft(null);
    setEditingSectionIndex(null);
    toast.success(`Section updated in this form. Tap ${saveActionLabel} to save the song.`);
  }

  function addSection() {
    openSectionEditor(null);
  }

  function openFullSongEditor() {
    if (hasExistingSongContent) {
      setFullSongText(sectionsToFullSongText(sections));
      setFullSongMode('edit');
      setShowPasteBox(true);
      return;
    }

    if (!fullSongText && savedDraft) {
      setFullSongText(savedDraft);
    }

    setFullSongMode('edit');
    setShowPasteBox(true);
  }

  function handleCleanPaste() {
    const cleaned = normalizeSongTextPreserveSpacing(fullSongText);

    setFullSongText(cleaned);
    toast.success('Extra spacing cleaned');
  }

  function handleClearPaste() {
    setFullSongText('');
    setSavedDraft('');

    try {
      localStorage.removeItem(PASTE_DRAFT_KEY);
    } catch {
      // Ignore localStorage errors.
    }
  }

  function handleRestoreDraft() {
    if (!savedDraft) return;

    setFullSongText(savedDraft);
    setShowPasteBox(true);
    toast.success('Draft restored');
  }

  function handleAutoSplitSong() {
    const parsed = parseFullSong(fullSongText);

    if (parsed.length === 0) {
      toast.error('Paste a song first');
      return;
    }

    setSections(parsed);
    setShowPasteBox(false);
    setFullSongText('');
    setSavedDraft('');
    setSectionMode('edit');

    try {
      localStorage.removeItem(PASTE_DRAFT_KEY);
    } catch {
      // Ignore localStorage errors.
    }

    toast.success(`Sections updated in this form. Tap ${saveActionLabel} to save the song.`);
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;

    if (!over || active.id === over.id) return;

    setSections(prev => {
      const oldIndex = prev.findIndex(section => (section.client_id || section.id) === active.id);
      const newIndex = prev.findIndex(section => (section.client_id || section.id) === over.id);

      if (oldIndex === -1 || newIndex === -1) return prev;

      return reorderSections(arrayMove(prev, oldIndex, newIndex));
    });
  }

  return (
    <div className="card flex flex-col gap-4">
      <datalist id="section-suggestions">
        {SECTION_SUGGESTIONS.map(section => (
          <option key={section} value={section} />
        ))}
      </datalist>

      <div className="song-sections-toolbar flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="font-semibold text-primary">Song Sections</h2>
          <p className="text-xs text-gray-400">
            Paste a copied chord sheet or add one verse at a time. Chords stay attached as lyrics wrap.
          </p>
          <p className="text-xs font-medium text-primary">Changes are saved to the song when you tap {saveActionLabel} at the bottom.</p>
        </div>

        <div className="flex gap-2 flex-col sm:flex-row w-full sm:w-auto">
          {savedDraft && !fullSongText && !hasExistingSongContent && (
            <button
              type="button"
              onClick={handleRestoreDraft}
              className="btn-secondary text-sm py-3"
            >
              Restore Draft
            </button>
          )}

          <button
            type="button"
            onClick={showPasteBox ? () => setShowPasteBox(false) : openFullSongEditor}
            className="btn-primary sm:btn-secondary text-base w-full sm:w-auto py-3"
          >
            {showPasteBox
              ? 'Hide Full Song Editor'
              : hasExistingSongContent
                ? 'Edit Full Song'
                : 'Paste a full chord sheet'}
          </button>
        </div>
      </div>

      {showPasteBox && (
        <AppDialog
          title={hasExistingSongContent ? 'Edit full song' : 'Paste full song'}
          description="Edit the song, preview chord alignment, then split it into sections."
          onClose={() => setShowPasteBox(false)}
        >
          <div className="flex flex-col gap-3">

            <ModeTabs mode={fullSongMode} onChange={setFullSongMode} />

            {fullSongMode === 'edit' ? (
              <>
                <ChordContentEditor value={fullSongText} onChange={setFullSongText} />

                <p className="text-[11px] text-gray-500">
                  Draft auto-saves on this device while you type. Use headings such as Verse 1, Chorus, or Bridge.
                </p>
              </>
            ) : (
              <SavedLookPreview
                sections={detectedSections}
                mode={fullSongMode}
              />
            )}

            <CountSummary content={fullSongText} />

            <SectionDetectionPreview sections={detectedSections} />

            <div className="sticky bottom-0 sm:static bg-primary-light pt-2 pb-2 flex gap-2 flex-col sm:flex-row">
              <button
                type="button"
                onClick={handleAutoSplitSong}
                className="btn-primary text-sm flex-1 py-3"
              >
                {hasExistingSongContent ? 'Apply sections to song form' : 'Apply split to song form'}
              </button>

              <button
                type="button"
                onClick={handleCleanPaste}
                className="btn-secondary text-sm py-3"
              >
                Clean Paste
              </button>

              <button
                type="button"
                onClick={handleClearPaste}
                className="btn-secondary text-sm py-3"
              >
                Clear
              </button>
            </div>
          </div>
        </AppDialog>
      )}

      <div className="rounded-2xl border border-slate-300 bg-white/60 p-3 flex flex-col gap-2">
        <div>
          <p className="text-xs font-bold text-primary uppercase tracking-wide">
            Split Sections View
          </p>

          <p className="text-[11px] text-gray-500">
            Choose Edit Chords to open a section editor. Preview modes only change how the song is displayed.
          </p>
        </div>

        <ModeTabs mode={sectionMode} onChange={setSectionMode} />
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext
          items={sections.map(section => section.client_id || section.id || '')}
          strategy={verticalListSortingStrategy}
        >
          <div className="flex flex-col gap-3">
            {sections.map((section, index) => (
              <SortableSection
                key={section.client_id || section.id || index}
                section={section}
                index={index}
                sectionMode={sectionMode}
                onEdit={() => openSectionEditor(index)}
                onRemove={() => removeSection(index)}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      {sectionMode === 'edit' && (
        <button type="button" onClick={addSection} className="btn-secondary w-full sm:w-auto self-start">
          + Add section
        </button>
      )}
      {sectionDraft && <AppDialog title={editingSectionIndex === null ? 'Add song section' : `Edit ${sectionDraft.section_type}`} onClose={() => { setSectionDraft(null); setEditingSectionIndex(null); }}>
        <form onSubmit={saveSection} className="flex flex-col gap-4">
          <div>
            <label htmlFor="song-section-name" className="block text-sm font-medium text-gray-600 mb-1">Section name</label>
            <input id="song-section-name" list="section-suggestions" autoFocus value={sectionDraft.section_type} onChange={e => setSectionDraft(current => current ? { ...current, section_type: e.target.value } : current)} className="input-field" placeholder="Verse 1, Chorus, Bridge..." />
          </div>
          <ChordContentEditor value={sectionDraft.content} onChange={value => setSectionDraft(current => current ? { ...current, content: value } : current)} />
          <div className="form-actions">
            <button type="submit" className="btn-primary">Apply section</button>
            <button type="button" className="btn-secondary" onClick={() => { setSectionDraft(null); setEditingSectionIndex(null); }}>Cancel</button>
          </div>
        </form>
      </AppDialog>}
    </div>
  );
}
