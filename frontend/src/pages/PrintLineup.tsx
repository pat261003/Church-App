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
import { renderChordLyrics, transposeSongContent } from '../utils/printLyrics';
import { paginatePrintBlocks, type PrintPageLayout } from '../utils/printPagination';

const PRINT_PAGE_WIDTH_PX = (210 / 25.4) * 96;
const PRINT_PAGE_HEIGHT_PX = (297 / 25.4) * 96;
const PRINT_PAGE_PADDING_PX = 0.3 * 96;
const PRINT_COLUMN_COUNT = 2;
const PRINT_COLUMN_GAP_PX = 0.28 * 96;
const PRINT_CHORD_COLORS = [
  { id: 'original', value: '#31549c', outline: '#b8c7df' },
  { id: 'sky', value: '#0369a1', outline: '#a9d4eb' },
  { id: 'rose', value: '#be185d', outline: '#e8b1cc' },
] as const;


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


export default function PrintLineup() {
  const { id } = useParams<{ id: string }>();
  const [lineup, setLineup] = useState<ServiceLineup | null>(null);
  const [songsById, setSongsById] = useState<Record<string, Song>>({});
  const [loading, setLoading] = useState(true);
  const [lyricsSize, setLyricsSize] = useState(10);
  const [chordColorId, setChordColorId] = useState<ChordColor>('original');
  const [pageLayouts, setPageLayouts] = useState<PrintPageLayout[]>([]);
  const [rootWidth, setRootWidth] = useState(0);
  const rootRef = useRef<HTMLElement>(null);
  const measureColumnRef = useRef<HTMLDivElement>(null);
  const previewColumnWidth = (PRINT_PAGE_WIDTH_PX - PRINT_PAGE_PADDING_PX * 2 - PRINT_COLUMN_GAP_PX) / PRINT_COLUMN_COUNT;
  const chordCharacterWidth = lyricsSize * (96 / 72) * 0.6;
  const maxChordLineChars = Math.max(12, Math.floor(previewColumnWidth / chordCharacterWidth) - 1);
  const widthFitScale = Math.min(1, (rootWidth || PRINT_PAGE_WIDTH_PX) / PRINT_PAGE_WIDTH_PX);
  const previewScale = widthFitScale < 1 ? widthFitScale * 0.9 : 1;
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

  useLayoutEffect(() => {
    if (loading) return;
    const root = rootRef.current;
    if (!root) return;
    const updateWidth = () => setRootWidth(Math.round(root.getBoundingClientRect().width));
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(root);
    return () => observer.disconnect();
  }, [lineup, loading]);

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

    const contentWidth = PRINT_PAGE_WIDTH_PX - PRINT_PAGE_PADDING_PX * 2 - PRINT_COLUMN_GAP_PX;
    measureColumn.style.width = `${contentWidth / PRINT_COLUMN_COUNT}px`;

    const measuredBlocks = Array.from(measureColumn.querySelectorAll<HTMLElement>('[data-flow-index]'));
    const heights = flowBlocks.map((_, index) => measuredBlocks[index]?.getBoundingClientRect().height || 0);
    const printableHeight = PRINT_PAGE_HEIGHT_PX - PRINT_PAGE_PADDING_PX * 2;
    setPageLayouts(paginatePrintBlocks(flowBlocks, heights, PRINT_COLUMN_COUNT, printableHeight - 44, printableHeight));
  }, [flowBlocks, lyricsSize]);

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
    <main ref={rootRef} className="print-lineup-root" style={{ ...previewStyle, '--print-column-count': PRINT_COLUMN_COUNT, '--print-preview-scale': previewScale, '--print-preview-sheet-width': `${PRINT_PAGE_WIDTH_PX * previewScale}px`, '--print-preview-sheet-height': `${PRINT_PAGE_HEIGHT_PX * previewScale}px` } as CSSProperties}>
      <LyricsScrollDock
        mode="print"
        size={lyricsSize}
        setSize={setLyricsSize}
        chordColor={chordColorId}
        setChordColor={setChordColorId}
      />
      <div className="print-page-viewport print-page-viewport--cover">
      <section className="print-lineup-cover print-page-sheet">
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
        <div className="print-page-number">Page 1</div>
      </section>
      </div>

      <section className="print-lineup-lyrics">
        {pageLayouts.map((page, pageIndex) => (
          <div
            key={`lyrics-page-${pageIndex}`}
            className={`print-page-viewport${pageIndex < pageLayouts.length - 1 ? ' has-following-page' : ''}`}
          >
          <section className="print-lyrics-page print-page-sheet">
            {pageIndex === 0 && <h2 className="print-lineup-lyrics__title">Songs and Chords</h2>}
            <div className={`print-page-columns${page.columns.length < 2 || page.columns[1].length === 0 ? ' has-one-column' : ''}`}>
              {page.columns.map((column, columnIndex) => column.length > 0 ? (
                <div key={`page-${pageIndex}-column-${columnIndex}`} className="print-page-column">
                  {column.map(renderFlowBlock)}
                </div>
              ) : null)}
            </div>
            <div className="print-page-number">Page {pageIndex + 2}</div>
          </section>
          </div>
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
