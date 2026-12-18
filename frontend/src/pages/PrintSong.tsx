import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { fetchSong } from '../api/songs';
import type { Song } from '../types';
import LyricsScrollDock from '../components/LyricsScrollDock';
import { renderChordLyrics, transposeSongContent } from '../utils/printLyrics';
import { paginatePrintBlocks, type PrintPageLayout } from '../utils/printPagination';
import type { ChordColor } from '../utils/useChordColor';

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

type PrintSongBlock = {
  key: string;
  content: ReactNode;
};

function PrintSongHeading({ song, displayKey }: { song: Song; displayKey: string }) {
  return (
    <header className="print-song-heading">
      <div className="print-song-heading__title">
        <h3>{song.title}</h3>
        {song.artist && <p>{song.artist}</p>}
      </div>
      <div className="print-song-heading__key">
        <strong>Key: {displayKey || '—'}</strong>
        {song.original_key && displayKey && song.original_key !== displayKey && (
          <small>Original: {song.original_key}</small>
        )}
      </div>
    </header>
  );
}

export default function PrintSong() {
  const { id } = useParams<{ id: string }>();
  const [song, setSong] = useState<Song | null>(null);
  const [loading, setLoading] = useState(true);
  const [lyricsSize, setLyricsSize] = useState(10);
  const [chordColorId, setChordColorId] = useState<ChordColor>('original');
  const [pageLayouts, setPageLayouts] = useState<PrintPageLayout[]>([]);
  const [rootWidth, setRootWidth] = useState(0);
  const printed = useRef(false);
  const rootRef = useRef<HTMLElement>(null);
  const measureColumnRef = useRef<HTMLDivElement>(null);
  const displayKey = song?.current_key || song?.original_key || '';
  const previewColumnWidth = (PRINT_PAGE_WIDTH_PX - PRINT_PAGE_PADDING_PX * 2 - PRINT_COLUMN_GAP_PX) / PRINT_COLUMN_COUNT;
  const chordCharacterWidth = lyricsSize * (96 / 72) * 0.6;
  const maxChordLineChars = Math.max(12, Math.floor(previewColumnWidth / chordCharacterWidth) - 1);
  const blocks = useMemo<PrintSongBlock[]>(() => {
    if (!song) return [];

    if (song.sections.length === 0) {
      return [{ key: 'no-lyrics', content: <p className="print-no-lyrics">Lyrics not found for this song.</p> }];
    }

    return song.sections.map((section, index) => {
      const transposedContent = song.original_key && displayKey
        ? transposeSongContent(section.content, song.original_key, displayKey)
        : section.content;

      return {
        key: section.id || `${section.section_type}-${index}`,
        content: (
          <section className="print-song-section">
            <h4>{section.section_type}</h4>
            <div className="print-song-lines">
              {renderChordLyrics(transposedContent, maxChordLineChars)}
            </div>
          </section>
        ),
      };
    });
  }, [song, displayKey, maxChordLineChars]);

  useEffect(() => {
    if (!id) return;
    fetchSong(id)
      .then(data => {
        setSong(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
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
  }, [song, loading]);

  useLayoutEffect(() => {
    const measureColumn = measureColumnRef.current;
    if (!measureColumn || blocks.length === 0) {
      setPageLayouts([]);
      return;
    }

    measureColumn.style.width = `${previewColumnWidth}px`;
    const measuredBlocks = Array.from(measureColumn.querySelectorAll<HTMLElement>('[data-flow-index]'));
    const heights = blocks.map((_, index) => measuredBlocks[index]?.getBoundingClientRect().height || 0);
    const printableHeight = PRINT_PAGE_HEIGHT_PX - PRINT_PAGE_PADDING_PX * 2;
    setPageLayouts(paginatePrintBlocks(blocks, heights, PRINT_COLUMN_COUNT, printableHeight - 44, printableHeight));
  }, [blocks, previewColumnWidth, rootWidth]);

  useEffect(() => {
    if (loading || !song || pageLayouts.length === 0 || printed.current) return;
    printed.current = true;
    const timer = window.setTimeout(() => window.print(), 400);
    return () => window.clearTimeout(timer);
  }, [loading, song, pageLayouts.length]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <p className="text-gray-500">Preparing song for print...</p>
      </div>
    );
  }

  if (!song) return <p className="text-center text-gray-400 py-12">Song not found.</p>;

  const selectedChordColor = PRINT_CHORD_COLORS.find(color => color.id === chordColorId) || PRINT_CHORD_COLORS[0];
  const widthFitScale = Math.min(1, (rootWidth || PRINT_PAGE_WIDTH_PX) / PRINT_PAGE_WIDTH_PX);
  const previewScale = widthFitScale < 1 ? widthFitScale * 0.9 : 1;
  const previewStyle = {
    '--print-lyrics-size': `${lyricsSize}pt`,
    '--print-chord-color': selectedChordColor.value,
    '--print-chord-outline': selectedChordColor.outline,
    '--print-column-count': PRINT_COLUMN_COUNT,
    '--print-preview-scale': previewScale,
    '--print-preview-sheet-width': `${PRINT_PAGE_WIDTH_PX * previewScale}px`,
    '--print-preview-sheet-height': `${PRINT_PAGE_HEIGHT_PX * previewScale}px`,
  } as CSSProperties;
  const renderBlock = (index: number) => (
    <div key={blocks[index].key} className="print-flow-block" data-flow-index={index}>
      {blocks[index].content}
    </div>
  );

  return (
    <main ref={rootRef} className="print-lineup-root print-song-root" style={previewStyle}>
      <LyricsScrollDock
        mode="print"
        size={lyricsSize}
        setSize={setLyricsSize}
        chordColor={chordColorId}
        setChordColor={setChordColorId}
      />
      <section className="print-lineup-lyrics">
        {pageLayouts.map((page, pageIndex) => (
          <div
            key={`song-page-${pageIndex}`}
            className={`print-page-viewport${pageIndex < pageLayouts.length - 1 ? ' has-following-page' : ''}`}
          >
            <section className="print-lyrics-page print-page-sheet">
              {pageIndex === 0 && <PrintSongHeading song={song} displayKey={displayKey} />}
              <div className={`print-page-columns${page.columns[1]?.length ? '' : ' has-one-column'}`}>
                {page.columns.map((column, columnIndex) => column.length > 0 ? (
                  <div key={`song-page-${pageIndex}-column-${columnIndex}`} className="print-page-column">
                    {column.map(renderBlock)}
                  </div>
                ) : null)}
              </div>
              <div className="print-page-number">Page {pageIndex + 1}</div>
            </section>
          </div>
        ))}
      </section>
      <div className="no-print print-page-measure" aria-hidden="true">
        <div ref={measureColumnRef} className="print-page-column print-page-measure__column">
          {blocks.map((_, index) => renderBlock(index))}
        </div>
      </div>
      <div className="no-print print-lineup-actions">
        <button onClick={() => window.print()} className="btn-primary">Print / Save as PDF</button>
        <button onClick={() => window.history.back()} className="btn-secondary">Back</button>
      </div>
    </main>
  );
}
