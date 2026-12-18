import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { fetchLineup } from '../api/lineups';
import { fetchSong } from '../api/songs';
import {
  LineupSongItem,
  ServiceLineup,
  Song,
  SongSection,
} from '../types';
import { formatDatePH } from '../utils/csv';
import LyricsScrollDock from '../components/LyricsScrollDock';
import type { ChordColor } from '../utils/useChordColor';

const SHARP_KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const PRINT_CHORD_COLORS = [
  { id: 'original', value: '#31549c', outline: '#b8c7df' },
  { id: 'sky', value: '#0369a1', outline: '#a9d4eb' },
  { id: 'rose', value: '#be185d', outline: '#e8b1cc' },
] as const;

function normalizeToSharp(note: string) {
  const index = FLAT_KEYS.indexOf(note);
  return index !== -1 ? SHARP_KEYS[index] : note;
}

function getSemitones(fromKey: string, toKey: string) {
  const fromSharp = normalizeToSharp(fromKey);
  const toSharp = normalizeToSharp(toKey);

  const fromIndex = SHARP_KEYS.indexOf(fromSharp);
  const toIndex = SHARP_KEYS.indexOf(toSharp);

  if (fromIndex === -1 || toIndex === -1) return 0;

  return ((toIndex - fromIndex) + 12) % 12;
}

function useFlatsForKey(key: string) {
  const flatKeys = ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm'];
  return flatKeys.some(flatKey => key.startsWith(flatKey));
}

function transposeNote(note: string, semitones: number, preferFlat = false): string {
  if (note.includes('/')) {
    const [root, bass] = note.split('/');
    return `${transposeNote(root, semitones, preferFlat)}/${transposeNote(bass, semitones, preferFlat)}`;
  }

  const match = note.match(/^([A-G][b#]?)(.*)$/);
  if (!match) return note;

  const [, root, suffix] = match;
  const sharpRoot = normalizeToSharp(root);
  const index = SHARP_KEYS.indexOf(sharpRoot);

  if (index === -1) return note;

  const newIndex = ((index + semitones) % 12 + 12) % 12;
  const newRoot = preferFlat ? FLAT_KEYS[newIndex] : SHARP_KEYS[newIndex];

  return newRoot + suffix;
}

function isChordToken(token: string) {
  const cleaned = token
    .replace(/[()[\]{}]/g, '')
    .replace(/[|,]/g, '')
    .trim();

  if (!cleaned) return true;
  if (/^N\.?C\.?$/i.test(cleaned)) return true;

  return /^[A-G][b#]?(m|maj|min|dim|aug|sus|add)?[0-9]*(\([^)]+\))?(\/[A-G][b#]?)?$/.test(cleaned);
}

function looksLikeChordLine(line: string) {
  const trimmed = line.trim();

  if (!trimmed) return false;
  if (trimmed.includes('[') && trimmed.includes(']')) return false;

  const tokens = trimmed.split(/\s+/);
  const meaningfulTokens = tokens.filter(token => token.replace(/[|,]/g, '').trim());

  if (meaningfulTokens.length === 0) return false;

  return meaningfulTokens.every(isChordToken);
}

function transposeChordLine(line: string, fromKey: string, toKey: string) {
  if (fromKey === toKey) return line;

  const semitones = getSemitones(fromKey, toKey);
  const preferFlat = useFlatsForKey(toKey);

  return line.replace(
    /([A-G][b#]?(?:m|maj|min|dim|aug|sus|add)?[0-9]*(?:\([^)]+\))?(?:\/[A-G][b#]?)?)/g,
    chord => transposeNote(chord, semitones, preferFlat)
  );
}

function transposeBracketChords(content: string, fromKey: string, toKey: string) {
  if (fromKey === toKey) return content;

  const semitones = getSemitones(fromKey, toKey);
  const preferFlat = useFlatsForKey(toKey);

  return content.replace(/\[([^\]]+)\]/g, (_, chord) => {
    return `[${transposeNote(chord, semitones, preferFlat)}]`;
  });
}

function transposeSongContent(content: string, fromKey: string, toKey: string) {
  const withBracketChords = transposeBracketChords(content, fromKey, toKey);

  return withBracketChords
    .split('\n')
    .map(line => {
      if (looksLikeChordLine(line)) {
        return transposeChordLine(line, fromKey, toKey);
      }

      return line;
    })
    .join('\n');
}

type PrintChordAnchor = { chord: string; column: number };

function parseBracketChords(line: string) {
  const chords: PrintChordAnchor[] = [];
  let lyric = '';
  let sourcePosition = 0;
  const pattern = /\[([^\]]+)\]/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(line)) !== null) {
    lyric += line.slice(sourcePosition, match.index);
    chords.push({ chord: match[1].trim(), column: lyric.length });
    sourcePosition = pattern.lastIndex;
  }

  lyric += line.slice(sourcePosition);
  return { lyric, chords };
}

function parseChordLine(line: string) {
  const chords: PrintChordAnchor[] = [];
  const pattern = /\S+/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(line)) !== null) {
    const chord = match[0].replace(/[|,]/g, '').trim();
    if (chord && isChordToken(chord)) chords.push({ chord, column: match.index });
  }

  return chords;
}

function stackOverlappingChords(anchors: PrintChordAnchor[]) {
  const rows: PrintChordAnchor[][] = [];
  const rowEnds: number[] = [];

  anchors.forEach(anchor => {
    const freeRow = rowEnds.findIndex(end => end + 1 <= anchor.column);
    const rowIndex = freeRow < 0 ? rows.length : freeRow;
    if (!rows[rowIndex]) rows.push([]);
    rows[rowIndex].push(anchor);
    rowEnds[rowIndex] = anchor.column + anchor.chord.length;
  });

  return rows;
}

function splitAnchoredLyric(lyric: string, anchors: PrintChordAnchor[], maxChars: number) {
  if (!lyric.length) return [{ lyric, chords: anchors }];

  const width = Math.max(12, maxChars);
  const finalChordEnd = anchors.reduce((end, anchor) => Math.max(end, anchor.column + anchor.chord.length), lyric.length);
  const alignedLyric = lyric.padEnd(finalChordEnd, ' ');
  const pieces: Array<{ lyric: string; chords: PrintChordAnchor[] }> = [];
  let start = 0;

  while (start < alignedLyric.length) {
    let end = Math.min(alignedLyric.length, start + width);
    if (end < alignedLyric.length) {
      const wordBreak = lyric.lastIndexOf(' ', end - 1);
      if (wordBreak > start + Math.floor(width * 0.6)) end = wordBreak + 1;
    }

    // Keep each chord label wholly above the lyric characters it belongs to.
    let crossingChord = anchors.find(anchor => anchor.column < end && anchor.column + anchor.chord.length > end);
    while (crossingChord && crossingChord.column > start) {
      end = crossingChord.column;
      crossingChord = anchors.find(anchor => anchor.column < end && anchor.column + anchor.chord.length > end);
    }
    if (end <= start) end = Math.min(alignedLyric.length, start + width);

    pieces.push({
      lyric: alignedLyric.slice(start, end),
      chords: anchors
        .filter(anchor => anchor.column >= start && anchor.column < end)
        .map(anchor => ({ ...anchor, column: anchor.column - start })),
    });
    start = end;
  }

  return pieces;
}

function renderChordLyrics(content: string, maxChars: number) {
  const lines = content.replace(/\r/g, '').replace(/\t/g, '    ').split('\n');
  const rows: Array<{ key: number; lyric: string; chords: PrintChordAnchor[]; spacer?: boolean }> = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];

    if (!line.trim()) {
      rows.push({ key: index, lyric: '', chords: [], spacer: true });
      continue;
    }

    if (looksLikeChordLine(line)) {
      const nextLine = lines[index + 1];
      const chordLine = parseChordLine(line);

      if (nextLine?.trim() && !looksLikeChordLine(nextLine)) {
        const lyricLine = parseBracketChords(nextLine);
        const mergedChords = [...chordLine, ...lyricLine.chords]
          .sort((left, right) => left.column - right.column)
          .filter((anchor, chordIndex, anchors) => {
            const previous = anchors[chordIndex - 1];
            return !previous || previous.column !== anchor.column || previous.chord !== anchor.chord;
          });
        rows.push({
          key: index,
          lyric: lyricLine.lyric,
          chords: mergedChords,
        });
        index += 1;
      } else {
        rows.push({ key: index, lyric: '', chords: chordLine });
      }
      continue;
    }

    const row = parseBracketChords(line);
    rows.push({ key: index, lyric: row.lyric, chords: row.chords });
  }

  return rows.flatMap(row => {
    if (row.spacer) return [<div key={row.key} className="print-lyric-spacer" aria-hidden="true" />];

    const orderedChords = row.chords.slice().sort((left, right) => left.column - right.column);
    const visualRows = splitAnchoredLyric(row.lyric, orderedChords, maxChars);

    return visualRows.map((visualRow, visualIndex) => {
      const chordOnlyRow = visualRow.chords.length > 0 && !visualRow.lyric;
      const chordRows = chordOnlyRow ? [visualRow.chords] : stackOverlappingChords(visualRow.chords);

      return (
        <div key={`${row.key}-${visualIndex}`} className={`print-chord-lyric-pair${chordOnlyRow ? ' is-chord-only' : ''}`}>
          {chordRows.map((anchors, rowIndex) => (
            <div
              key={`${row.key}-${visualIndex}-chords-${rowIndex}`}
              className={`print-chord-row${chordOnlyRow ? ' print-chord-row--standalone' : ''}`}
              aria-label={`Chords: ${anchors.map(anchor => anchor.chord).join(', ')}`}
            >
              {anchors.map((anchor, chordIndex) => (
                <span key={`${anchor.chord}-${chordIndex}`} style={chordOnlyRow ? undefined : { left: `${anchor.column}ch` }}>
                  {anchor.chord}
                </span>
              ))}
            </div>
          ))}
          {visualRow.lyric ? <div className="print-lyric-row">{visualRow.lyric}</div> : null}
        </div>
      );
    });
  });
}

function getLeaderKey(lineupSong: LineupSongItem, fullSong?: Song) {
  return (
    lineupSong.key_override ||
    lineupSong.current_key ||
    fullSong?.current_key ||
    lineupSong.original_key ||
    fullSong?.original_key ||
    ''
  );
}

function PrintSongHeading({
  lineupSong,
  fullSong,
}: {
  lineupSong: LineupSongItem;
  fullSong?: Song;
}) {
  const title = fullSong?.title || lineupSong.title || 'Untitled Song';
  const artist = fullSong?.artist || lineupSong.artist;
  const leaderKey = getLeaderKey(lineupSong, fullSong);
  const originalKey = fullSong?.original_key || lineupSong.original_key || leaderKey;

  return (
    <header className="print-song-heading">
      <div className="print-song-heading__title">
        <h3>{title}</h3>
        {artist && <p>{artist}</p>}
      </div>

      <div className="print-song-heading__key">
        <strong>Key: {leaderKey || '—'}</strong>
        {originalKey && leaderKey && originalKey !== leaderKey && (
          <small>Original: {originalKey}</small>
        )}
      </div>
    </header>
  );
}

function PrintSongSection({
  lineupSong,
  fullSong,
  section,
  maxChordLineChars,
}: {
  lineupSong: LineupSongItem;
  fullSong?: Song;
  section: SongSection;
  maxChordLineChars: number;
}) {
  const originalKey = fullSong?.original_key || lineupSong.original_key || getLeaderKey(lineupSong, fullSong);
  const leaderKey = getLeaderKey(lineupSong, fullSong);
  const transposedContent = originalKey && leaderKey
    ? transposeSongContent(section.content, originalKey, leaderKey)
    : section.content;

  return (
    <section className="print-song-section">
      <h4>{section.section_type}</h4>
      <div className="print-song-lines">
        {renderChordLyrics(transposedContent, maxChordLineChars)}
      </div>
    </section>
  );
}

type PrintFlowBlock = {
  key: string;
  content: ReactNode;
  keepWithNext?: boolean;
};

type PrintPageLayout = {
  columns: number[][];
};

function buildPrintFlowBlocks(lineup: ServiceLineup, songsById: Record<string, Song>, maxChordLineChars: number): PrintFlowBlock[] {
  const blocks: PrintFlowBlock[] = [];

  lineup.sections.forEach(category => {
    if (category.songs.length === 0) {
      blocks.push({
        key: `category-${category.id || category.section_name}`,
        content: <div className="print-flow-category"><h3>{category.section_name}</h3><p>No songs listed</p></div>,
      });
      return;
    }

    blocks.push({
      key: `category-${category.id || category.section_name}`,
      keepWithNext: true,
      content: <div className="print-flow-category"><h3>{category.section_name}</h3></div>,
    });

    category.songs.forEach((lineupSong, songIndex) => {
      const fullSong = songsById[lineupSong.song_id];
      const sections = fullSong?.sections || [];
      const songKey = lineupSong.id || lineupSong.song_id || `${category.section_name}-${songIndex}`;
      const songNotes = (
        <>
          {lineupSong.notes && <p className="print-song-notes">Notes: {lineupSong.notes}</p>}
          {lineupSong.song_link && <p className="print-song-link">Song reference: {lineupSong.song_link}</p>}
        </>
      );

      blocks.push({
        key: `song-${songKey}-lead`,
        content: (
          <article className="print-song print-song--fragment">
            <PrintSongHeading lineupSong={lineupSong} fullSong={fullSong} />
            {songNotes}
            {sections[0] ? (
              <PrintSongSection lineupSong={lineupSong} fullSong={fullSong} section={sections[0]} maxChordLineChars={maxChordLineChars} />
            ) : (
              <p className="print-no-lyrics">Lyrics not found for this song.</p>
            )}
          </article>
        ),
      });

      sections.slice(1).forEach((section, sectionIndex) => {
        blocks.push({
          key: `song-${songKey}-section-${section.id || section.section_type || sectionIndex}`,
          content: (
            <article className={`print-song print-song--fragment${sectionIndex === sections.length - 2 ? ' is-song-end' : ''}`}>
              <PrintSongSection lineupSong={lineupSong} fullSong={fullSong} section={section} maxChordLineChars={maxChordLineChars} />
            </article>
          ),
        });
      });
    });
  });

  return blocks;
}

function paginatePrintBlocks(
  blocks: PrintFlowBlock[],
  heights: number[],
  columnCount: number,
  firstPageCapacity: number,
  pageCapacity: number,
): PrintPageLayout[] {
  const makePage = (): PrintPageLayout => ({ columns: Array.from({ length: columnCount }, () => []) });
  const pages: PrintPageLayout[] = [makePage()];
  const usedHeights: number[][] = [Array.from({ length: columnCount }, () => 0)];
  const gap = 0.07 * 96;
  let pageIndex = 0;
  let columnIndex = 0;

  const advanceColumn = () => {
    if (columnIndex < columnCount - 1) {
      columnIndex += 1;
    } else {
      pageIndex += 1;
      pages.push(makePage());
      usedHeights.push(Array.from({ length: columnCount }, () => 0));
      columnIndex = 0;
    }
  };

  for (let blockIndex = 0; blockIndex < blocks.length;) {
    const group = [blockIndex];
    if (blocks[blockIndex].keepWithNext && blockIndex + 1 < blocks.length) group.push(blockIndex + 1);
    const groupHeight = group.reduce((height, index) => height + (heights[index] || 0), 0) + gap * (group.length - 1);
    const capacity = pageIndex === 0 ? firstPageCapacity : pageCapacity;
    const used = usedHeights[pageIndex][columnIndex];
    const needed = groupHeight + (used > 0 ? gap : 0);

    if (used > 0 && used + needed > capacity) {
      advanceColumn();
      continue;
    }

    pages[pageIndex].columns[columnIndex].push(...group);
    usedHeights[pageIndex][columnIndex] += needed;
    blockIndex += group.length;
  }

  return pages.filter(page => page.columns.some(column => column.length > 0));
}

export default function PrintLineup() {
  const { id } = useParams<{ id: string }>();
  const [lineup, setLineup] = useState<ServiceLineup | null>(null);
  const [songsById, setSongsById] = useState<Record<string, Song>>({});
  const [loading, setLoading] = useState(true);
  const [lyricsSize, setLyricsSize] = useState(10);
  const [chordColorId, setChordColorId] = useState<ChordColor>('original');
  const [columnCount, setColumnCount] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 680px)').matches ? 1 : 2);
  const [pageLayouts, setPageLayouts] = useState<PrintPageLayout[]>([]);
  const [rootWidth, setRootWidth] = useState(0);
  const rootRef = useRef<HTMLElement>(null);
  const measureColumnRef = useRef<HTMLDivElement>(null);
  const previewPageWidth = rootWidth || Math.min(typeof window === 'undefined' ? 794 : window.innerWidth, 793.7);
  const previewPadding = Math.min(29, Math.max(14, previewPageWidth * 0.036));
  const previewColumnGap = columnCount > 1 ? 0.28 * 96 : 0;
  const previewColumnWidth = (previewPageWidth - previewPadding * 2 - 2 - previewColumnGap) / columnCount;
  const chordCharacterWidth = lyricsSize * (96 / 72) * 0.6;
  const maxChordLineChars = Math.max(12, Math.floor(previewColumnWidth / chordCharacterWidth) - 1);
  const flowBlocks = useMemo(
    () => lineup ? buildPrintFlowBlocks(lineup, songsById, maxChordLineChars) : [],
    [lineup, songsById, maxChordLineChars]
  );

  useEffect(() => {
    if (!id) return;

    async function loadLineupAndSongs() {
      try {
        const lineupData = await fetchLineup(id!);
        setLineup(lineupData);

        const songIds = Array.from(
          new Set(
            lineupData.sections.flatMap(section =>
              section.songs
                .map(song => song.song_id)
                .filter(Boolean)
            )
          )
        );

        const songResults = await Promise.all(
          songIds.map(async songId => {
            try {
              return await fetchSong(songId);
            } catch {
              return null;
            }
          })
        );

        const nextSongsById: Record<string, Song> = {};

        songResults.forEach(song => {
          if (song) {
            nextSongsById[song.id] = song;
          }
        });

        setSongsById(nextSongsById);
      } finally {
        setLoading(false);
      }
    }

    loadLineupAndSongs();
  }, [id]);

  useEffect(() => {
    const updateColumns = () => setColumnCount(window.matchMedia('(max-width: 680px)').matches ? 1 : 2);
    window.addEventListener('resize', updateColumns);
    return () => window.removeEventListener('resize', updateColumns);
  }, []);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const updateWidth = () => setRootWidth(Math.round(root.getBoundingClientRect().width));
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(root);
    return () => observer.disconnect();
  }, [lineup]);

  useEffect(() => {
    if (!lineup) return;
    const originalTitle = document.title;
    document.title = ' ';
    return () => { document.title = originalTitle; };
  }, [lineup]);

  useLayoutEffect(() => {
    const measureColumn = measureColumnRef.current;
    const root = rootRef.current;
    if (!measureColumn || !root || flowBlocks.length === 0) {
      setPageLayouts([]);
      return;
    }

    const pageWidth = rootWidth || root.getBoundingClientRect().width;
    const padding = Math.min(29, Math.max(14, pageWidth * 0.036));
    const border = 2;
    const columnGap = columnCount > 1 ? 0.28 * 96 : 0;
    const contentWidth = pageWidth - padding * 2 - border - columnGap;
    measureColumn.style.width = `${contentWidth / columnCount}px`;

    const measuredBlocks = Array.from(measureColumn.querySelectorAll<HTMLElement>('[data-flow-index]'));
    const heights = flowBlocks.map((_, index) => measuredBlocks[index]?.getBoundingClientRect().height || 0);
    const pageHeight = pageWidth * 1.414;
    const printableHeight = pageHeight - padding * 2 - border;
    setPageLayouts(paginatePrintBlocks(flowBlocks, heights, columnCount, printableHeight - 44, printableHeight));
  }, [flowBlocks, lyricsSize, columnCount, rootWidth]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <p>Preparing lineup with lyrics and chords...</p>
      </div>
    );
  }

  if (!lineup) {
    return <p className="text-center py-12">Lineup not found.</p>;
  }

  const selectedChordColor = PRINT_CHORD_COLORS.find(color => color.id === chordColorId) || PRINT_CHORD_COLORS[0];
  const previewStyle = {
    '--print-lyrics-size': `${lyricsSize}pt`,
    '--print-chord-color': selectedChordColor.value,
    '--print-chord-outline': selectedChordColor.outline,
  } as CSSProperties;
  const renderFlowBlock = (index: number) => (
    <div key={flowBlocks[index].key} className="print-flow-block" data-flow-index={index}>
      {flowBlocks[index].content}
    </div>
  );

  return (
    <main ref={rootRef} className="print-lineup-root" style={{ ...previewStyle, '--print-column-count': columnCount } as CSSProperties}>
      <LyricsScrollDock
        mode="print"
        size={lyricsSize}
        setSize={setLyricsSize}
        chordColor={chordColorId}
        setChordColor={setChordColorId}
      />
      <section className="print-lineup-cover">
        <header className="print-lineup-cover__header">
          <img src="/logo.jpg" alt="Full Gospel Faith Temple logo" />
          <div className="print-lineup-cover__identity">
            <p className="print-lineup-cover__eyebrow">Full Gospel Faith Temple Inc.</p>
            <h1>FGFT Song Lineup</h1>
            <h2>{lineup.title || 'Sunday Worship Service'}</h2>
            <p>{formatDatePH(lineup.service_date)}</p>
            <p>Song Leader: {lineup.song_leader || '—'}</p>
          </div>
        </header>

        {lineup.notes && <p className="print-lineup-cover__notes">{lineup.notes}</p>}

        <h2 className="print-lineup-cover__summary-heading">Song Summary</h2>
        <div className="print-lineup-summary-grid">
          {lineup.sections.map(section => (
            <section key={section.id || section.section_name} className="print-lineup-summary-section">
              <h3>{section.section_name}</h3>
              {section.songs.length === 0 ? (
                <p className="print-lineup-summary-empty">No songs listed</p>
              ) : (
                <ol>
                  {section.songs.map(song => {
                    const fullSong = songsById[song.song_id];
                    const leaderKey = getLeaderKey(song, fullSong);

                    return (
                      <li key={song.id || song.song_id || song.title}>
                        <span className="print-lineup-summary-song">
                          {fullSong?.title || song.title || 'Untitled Song'}
                        </span>
                        <span className="print-lineup-summary-key">Key {leaderKey || '—'}</span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          ))}
        </div>
      </section>

      <section className="print-lineup-lyrics">
        {pageLayouts.map((page, pageIndex) => (
          <section
            key={`lyrics-page-${pageIndex}`}
            className={`print-lyrics-page${pageIndex < pageLayouts.length - 1 ? ' has-following-page' : ''}`}
          >
            {pageIndex === 0 && <h2 className="print-lineup-lyrics__title">Songs and Chords</h2>}
            <div className={`print-page-columns${page.columns.length < 2 || page.columns[1].length === 0 ? ' has-one-column' : ''}`}>
              {page.columns.map((column, columnIndex) => column.length > 0 ? (
                <div key={`page-${pageIndex}-column-${columnIndex}`} className="print-page-column">
                  {column.map(renderFlowBlock)}
                </div>
              ) : null)}
            </div>
            <div className="no-print print-preview-page-caption">Page {pageIndex + 2}</div>
          </section>
        ))}
      </section>

      <div className="no-print print-page-measure" aria-hidden="true">
        <div ref={measureColumnRef} className="print-page-column print-page-measure__column">
          {flowBlocks.map((_, index) => renderFlowBlock(index))}
        </div>
      </div>

      <div className="no-print print-lineup-actions">
        <button onClick={() => window.print()} className="btn-primary">
          Print / Save as PDF
        </button>

        <button onClick={() => window.history.back()} className="btn-secondary">
          Back
        </button>
      </div>
    </main>
  );
}
