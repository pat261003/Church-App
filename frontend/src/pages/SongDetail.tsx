import { useState, useEffect, useMemo, useRef, type Dispatch, type SetStateAction, type TouchEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { fetchSong, fetchSongs, getSongDocxExportUrl } from '../api/songs';
import { Song, SongSection } from '../types';
import LyricsPlayer from '../components/LyricsPlayer';
import { fetchLineup } from '../api/lineups';
import LoadingSpinner from '../components/LoadingSpinner';
import { transposeLyrics, transposeKey, ALL_KEYS, isChordLine } from '../utils/transpose';

const SWIPE_DISTANCE = 70;
const SWIPE_VERTICAL_LIMIT = 90;

function getChordWrapColumnLimit() {
  if (typeof window === 'undefined') return 64;

  const width = window.innerWidth;

  if (width <= 340) return 28;
  if (width <= 380) return 32;
  if (width <= 430) return 36;
  if (width <= 640) return 44;
  if (width <= 768) return 56;

  return 72;
}

function isInsideChordToken(chordLine: string, index: number) {
  const currentChar = chordLine[index] || '';
  const previousChar = chordLine[index - 1] || '';

  return /\S/.test(currentChar) && /\S/.test(previousChar);
}

function findSafeChordLineBreak(
  lyricLine: string,
  chordLine: string,
  start: number,
  maxColumns: number,
  maxLength: number
) {
  const hardEnd = Math.min(start + maxColumns, maxLength);

  if (hardEnd >= maxLength) return maxLength;

  for (let i = hardEnd; i > start + 8; i--) {
    if (/\s/.test(lyricLine[i] || '') && !isInsideChordToken(chordLine, i)) {
      return i;
    }
  }

  for (let i = hardEnd; i < maxLength; i++) {
    if (/\s/.test(lyricLine[i] || '') && !isInsideChordToken(chordLine, i)) {
      return i;
    }
  }

  return maxLength;
}

function wrapChordLyricPair(chordLine: string, lyricLine: string) {
  const maxLength = Math.max(chordLine.length, lyricLine.length);
  const maxColumns = getChordWrapColumnLimit();

  const paddedChordLine = chordLine.padEnd(maxLength, ' ');
  const paddedLyricLine = lyricLine.padEnd(maxLength, ' ');

  const chunks: { chord: string; lyric: string }[] = [];
  let start = 0;

  while (start < maxLength) {
    const end = findSafeChordLineBreak(
      paddedLyricLine,
      paddedChordLine,
      start,
      maxColumns,
      maxLength
    );

    const chord = paddedChordLine.slice(start, end).trimEnd();
    const lyric = paddedLyricLine.slice(start, end).trimEnd();

    if (chord || lyric) {
      chunks.push({
        chord,
        lyric,
      });
    }

    start = end;

    while (
      start < maxLength &&
      paddedLyricLine[start] === ' ' &&
      paddedChordLine[start] === ' '
    ) {
      start++;
    }
  }

  return chunks;
}

function renderChordOverLyric(chordLine: string, lyricLine: string, keyPrefix: string) {
  const chunks = wrapChordLyricPair(chordLine, lyricLine);

  return (
    <div key={keyPrefix} className="accurate-wrapped-pair">
      {chunks.map((chunk, index) => (
        <div key={`${keyPrefix}-${index}`} className="accurate-wrapped-chunk">
          <div className="accurate-chord-line">
            {chunk.chord || ' '}
          </div>

          <div className="accurate-lyric-line">
            {chunk.lyric || ' '}
          </div>
        </div>
      ))}
    </div>
  );
}

function renderSongLines(content: string) {
  const lines = content.split('\n');
  const rendered = [];

  for (let i = 0; i < lines.length; i++) {
    const currentLine = lines[i];
    const nextLine = lines[i + 1];

    if (
      isChordLine(currentLine) &&
      nextLine !== undefined &&
      !isChordLine(nextLine)
    ) {
      rendered.push(renderChordOverLyric(currentLine, nextLine, `pair-${i}`));
      i++;
      continue;
    }

    if (isChordLine(currentLine)) {
      rendered.push(
        <div key={`chords-${i}`} className="chord-only-line">
          {currentLine.trim().split(/\s+/).map((chord, chordIndex) => (
            <span key={chordIndex} className="chord-name mr-6">
              {chord}
            </span>
          ))}
        </div>
      );
      continue;
    }

    rendered.push(
      <div key={`line-${i}`} className="lyric-only-line">
        {currentLine || ' '}
      </div>
    );
  }

  return rendered;
}

type LyricsDisplayMode = 'chords' | 'lyrics';

function renderLyricsOnlyLines(content: string) {
  return content
    .split('\n')
    .filter(line => !isChordLine(line))
    .map(line => line.replace(/\[[^\]]+\]/g, '').trim())
    .map((line, index) => (
      <div key={`lyrics-only-${index}`} className="lyric-only-line text-base leading-8">
        {line || ' '}
      </div>
    ));
}

function LyricsViewTabs({
  mode,
  onChange,
}: {
  mode: LyricsDisplayMode;
  onChange: (mode: LyricsDisplayMode) => void;
}) {
  return (
    <div className="no-print grid grid-cols-2 gap-2 bg-church-lightblue rounded-xl p-1 mb-4">
      <button
        type="button"
        onClick={() => onChange('chords')}
        className={`rounded-lg py-2.5 text-xs font-bold ${
          mode === 'chords'
            ? 'bg-primary text-white'
            : 'text-primary hover:bg-primary-light'
        }`}
      >
        With Chords
      </button>

      <button
        type="button"
        onClick={() => onChange('lyrics')}
        className={`rounded-lg py-2.5 text-xs font-bold ${
          mode === 'lyrics'
            ? 'bg-primary text-white'
            : 'text-primary hover:bg-primary-light'
        }`}
      >
        Lyrics Only
      </button>
    </div>
  );
}

function LyricsSection({
  section,
  currentKey,
  originalKey,
  displayMode,
}: {
  section: SongSection;
  currentKey: string;
  originalKey: string;
  displayMode: LyricsDisplayMode;
}) {
  const content = transposeLyrics(section.content, originalKey, currentKey);

  return (
    <div className="mb-6">
      <span className="section-label mb-2 inline-block">
        {section.section_type}
      </span>

      <div
        className={
          displayMode === 'chords'
            ? 'chord-lyrics-box font-mono text-[12px] sm:text-sm bg-church-lightblue rounded-lg p-3 max-w-full'
            : 'chord-lyrics-box text-[15px] sm:text-base bg-church-lightblue rounded-lg p-4 max-w-full'
        }
      >
        {displayMode === 'chords'
          ? renderSongLines(content)
          : renderLyricsOnlyLines(content)}
      </div>
    </div>
  );
}

function FloatingAutoScrollControls({
  autoScroll,
  scrollSpeed,
  setAutoScroll,
  setScrollSpeed,
}: {
  autoScroll: boolean;
  scrollSpeed: number;
  setAutoScroll: Dispatch<SetStateAction<boolean>>;
  setScrollSpeed: Dispatch<SetStateAction<number>>;
}) {
  function decreaseSpeed() {
    setScrollSpeed(prev => Math.max(5, prev - 5));
  }

  function increaseSpeed() {
    setScrollSpeed(prev => Math.min(150, prev + 5));
  }

  return (
    <div
      className="no-print floating-scroll-controls"
      onTouchStart={e => e.stopPropagation()}
      onTouchEnd={e => e.stopPropagation()}
      onClick={e => e.stopPropagation()}
    >
      <div className="flex items-center gap-2 rounded-full bg-primary/85 backdrop-blur-md border border-white/20 shadow-xl px-2.5 py-2 text-white">
        <button
          type="button"
          onClick={decreaseSpeed}
          className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 font-bold active:scale-95"
          aria-label="Decrease scroll speed"
        >
          −
        </button>

        <button
          type="button"
          onClick={() => setAutoScroll(prev => !prev)}
          className="w-11 h-11 rounded-full bg-white text-primary font-extrabold shadow active:scale-95"
          aria-label={autoScroll ? 'Pause auto scroll' : 'Start auto scroll'}
        >
          {autoScroll ? 'Ⅱ' : '▶'}
        </button>

        <button
          type="button"
          onClick={increaseSpeed}
          className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 font-bold active:scale-95"
          aria-label="Increase scroll speed"
        >
          +
        </button>

        <div className="pr-1 min-w-[42px] text-center">
          <p className="text-[10px] font-bold leading-none">{scrollSpeed}</p>
          <p className="text-[9px] text-white/75 leading-none mt-0.5">px/s</p>
        </div>
      </div>
    </div>
  );
}

export default function SongDetail() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const lineupKey = searchParams.get('key');
  const fromLineup = searchParams.get('fromLineup');

  const [fullscreen, setFullscreen] = useState(false);
  const [song, setSong] = useState<Song | null>(null);
  const [songList, setSongList] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentKey, setCurrentKey] = useState('');

  const [autoScroll, setAutoScroll] = useState(false);
  const [scrollSpeed, setScrollSpeed] = useState(35);
  const [pendingSwipeTitle, setPendingSwipeTitle] = useState('');
  const [lyricsDisplayMode, setLyricsDisplayMode] = useState<LyricsDisplayMode>('chords');

  const lyricsRef = useRef<HTMLDivElement | null>(null);
  const shouldJumpToLyricsRef = useRef(false);
  const touchStartX = useRef(0);
  const touchStartY = useRef(0);

  const currentSongIndex = useMemo(() => {
    if (!id) return -1;
    return songList.findIndex(item => item.id === id);
  }, [id, songList]);

  const previousSong = currentSongIndex > -1 && songList.length > 1
    ? songList[(currentSongIndex - 1 + songList.length) % songList.length]
    : null;

  const nextSong = currentSongIndex > -1 && songList.length > 1
    ? songList[(currentSongIndex + 1) % songList.length]
    : null;

  useEffect(() => {
    let cancelled = false;
    setSongList([]);
    Promise.all([fetchSongs(), fromLineup ? fetchLineup(fromLineup) : Promise.resolve(null)])
      .then(([songs, lineup]) => {
        if (cancelled) return;
        setSongList(lineup ? lineup.sections.flatMap(section => section.songs.flatMap(entry => {
          const match = songs.find(item => item.id === entry.song_id);
          return match ? [{ ...match, current_key: entry.key_override || match.current_key }] : [];
        })) : songs);
      })
      .catch(() => {
        // Swipe navigation will simply be unavailable if this fails.
      });
    return () => { cancelled = true; };
  }, [fromLineup]);

  useEffect(() => {
    if (!id) return;

    setLoading(true);
    setAutoScroll(false);

    fetchSong(id)
      .then(data => {
        setSong(data);
        setCurrentKey(lineupKey || data.current_key || data.original_key);
        setPendingSwipeTitle('');
        setLoading(false);

        window.setTimeout(() => {
          if (shouldJumpToLyricsRef.current && lyricsRef.current) {
            const top = lyricsRef.current.getBoundingClientRect().top + window.scrollY - 12;
            window.scrollTo({ top, behavior: 'smooth' });
            shouldJumpToLyricsRef.current = false;
          } else {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }, 80);
      })
      .catch(() => {
        toast.error('Failed to load song');
        setLoading(false);
      });
  }, [id, lineupKey]);

  useEffect(() => {
    if (!autoScroll) return;

    let animationFrame: number;
    let lastTime = performance.now();

    function step(now: number) {
      const elapsed = now - lastTime;
      lastTime = now;

      const reachedBottom =
        window.innerHeight + window.scrollY >= document.body.scrollHeight - 4;

      if (reachedBottom) {
        setAutoScroll(false);
        return;
      }

      window.scrollBy({
        top: (scrollSpeed * elapsed) / 1000,
        behavior: 'auto',
      });

      animationFrame = window.requestAnimationFrame(step);
    }

    animationFrame = window.requestAnimationFrame(step);

    return () => {
      window.cancelAnimationFrame(animationFrame);
    };
  }, [autoScroll, scrollSpeed]);

  function handleBack() {
    if (fromLineup) {
      navigate(`/lineups/${fromLineup}`);
      return;
    }

    navigate('/songs');
  }

  if (loading && pendingSwipeTitle) {
    return (
      <>
        <div className="flex flex-col gap-6 max-w-2xl mx-auto">
          <div className="card">
            <p className="text-xs font-bold text-primary uppercase tracking-wide">
              Loading next song
            </p>
            <h1 className="text-2xl font-bold text-church-navy break-words mt-1">
              {pendingSwipeTitle}
            </h1>
            <div className="mt-4">
              <LoadingSpinner label="Loading lyrics..." />
            </div>
          </div>
        </div>

        <FloatingAutoScrollControls
          autoScroll={autoScroll}
          scrollSpeed={scrollSpeed}
          setAutoScroll={setAutoScroll}
          setScrollSpeed={setScrollSpeed}
        />
      </>
    );
  }

  if (loading) return <LoadingSpinner label="Loading song..." />;
  if (!song) return <p className="text-center text-gray-400 py-12">Song not found.</p>;

  function handleTransposeUp() {
    setCurrentKey(k => transposeKey(k, 1));
  }

  function handleTransposeDown() {
    setCurrentKey(k => transposeKey(k, -1));
  }

  function handleReset() {
    setCurrentKey(song!.original_key);
  }

  function goToSong(targetSong: Song | null) {
    if (!targetSong) return;

    setAutoScroll(false);
    setPendingSwipeTitle(targetSong.title);
    shouldJumpToLyricsRef.current = true;
    const params = new URLSearchParams();
    if (fromLineup) {
      params.set('fromLineup', fromLineup);
      params.set('key', targetSong.current_key || targetSong.original_key);
    }
    navigate(`/songs/${targetSong.id}${params.size ? `?${params}` : ''}`);
  }

  function handleTouchStart(e: TouchEvent<HTMLDivElement>) {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  }

  function handleTouchEnd(e: TouchEvent<HTMLDivElement>) {
    const endX = e.changedTouches[0].clientX;
    const endY = e.changedTouches[0].clientY;

    const diffX = endX - touchStartX.current;
    const diffY = endY - touchStartY.current;

    if (Math.abs(diffY) > SWIPE_VERTICAL_LIMIT) return;
    if (Math.abs(diffX) < SWIPE_DISTANCE) return;

    if (diffX < 0) {
      goToSong(nextSong);
      return;
    }

    goToSong(previousSong);
  }

  return (
    <>
      <div className="flex flex-col gap-6 max-w-2xl mx-auto">
        {fullscreen && <LyricsPlayer initialSong={song} initialKey={currentKey} entries={songList.map(item => ({ id: item.id, key: item.current_key }))} initialIndex={currentSongIndex} onClose={() => setFullscreen(false)} />}
        <button className="btn-primary no-print" onClick={() => { setAutoScroll(false); setFullscreen(true); }}>Fullscreen lyrics</button>
        {/* Header */}
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-church-navy break-words">
              {song.title}
            </h1>

            {song.artist && (
              <p className="text-gray-500 text-sm mt-1">
                {song.artist}
              </p>
            )}

            {song.tags && (
              <div className="flex gap-1 mt-2 flex-wrap">
                {song.tags.split(',').map(t => (
                  <span
                    key={t}
                    className="text-xs bg-gray-100 text-gray-500 px-2 py-0.5 rounded"
                  >
                    {t.trim()}
                  </span>
                ))}
              </div>
            )}

            <div className="flex gap-2 flex-wrap mt-3">
              <button type="button" onClick={handleBack} className="btn-secondary text-xs">
                {fromLineup ? '← Back to lineup' : '← Back to songs'}
              </button>

              <Link to={`/songs/${id}/edit`} className="library-online-action btn-secondary text-xs">
                Edit
              </Link>

              <button onClick={() => window.print()} className="btn-secondary text-xs">
                Print
              </button>

              <a href={getSongDocxExportUrl(id!)} download className="library-online-action btn-secondary text-xs">
                Export DOCX
              </a>
            </div>
          </div>
        </div>

        {/* Swipe navigation */}
        {songList.length > 1 && (
          <div className="card no-print">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => goToSong(previousSong)}
                className="btn-secondary text-xs"
              >
                ← Previous
              </button>

              <div className="text-center min-w-0">
                <p className="text-xs font-bold text-primary uppercase tracking-wide">
                  Swipe Lyrics
                </p>
                <p className="text-[11px] text-gray-400">
                  Swipe left/right inside lyrics
                </p>
              </div>

              <button
                type="button"
                onClick={() => goToSong(nextSong)}
                className="btn-secondary text-xs"
              >
                Next →
              </button>
            </div>
          </div>
        )}

        {/* Transpose controls */}
        <div className="card">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-sm font-medium text-gray-600">Key:</span>
            <div className="flex items-center gap-2">
              <button onClick={handleTransposeDown}
                className="w-8 h-8 rounded-full bg-primary text-white font-bold hover:bg-primary-dark transition-colors">
                −
              </button>
              <span className="w-10 text-center font-bold text-lg text-primary">{currentKey}</span>
              <button onClick={handleTransposeUp}
                className="w-8 h-8 rounded-full bg-primary text-white font-bold hover:bg-primary-dark transition-colors">
                +
              </button>
            </div>

            <select
              value={currentKey}
              onChange={e => setCurrentKey(e.target.value)}
              className="input-field w-auto text-sm"
            >
              {ALL_KEYS.map(k => (
                <option key={k} value={k}>{k}</option>
              ))}
            </select>

            <button onClick={handleReset}
              className="text-xs text-gray-500 hover:text-primary underline">
              Reset ({song.original_key})
            </button>

            <span className="text-xs text-gray-400">
              Original: <strong>{song.original_key}</strong>
            </span>
          </div>
        </div>

        {/* Lyrics */}
        <div
          ref={lyricsRef}
          className="card"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <div className="mb-5 border-b border-church-border pb-3">
            <p className="text-xs font-bold text-primary uppercase tracking-wide">
              Now Singing
            </p>

            <h2 className="text-xl font-bold text-church-navy break-words mt-1">
              {song.title}
            </h2>

            {songList.length > 1 && (
              <p className="text-[11px] text-gray-400 mt-1 no-print">
                Swipe left for next song, right for previous song.
              </p>
            )}
          </div>
          
          <LyricsViewTabs
            mode={lyricsDisplayMode}
            onChange={setLyricsDisplayMode}
          />

          {song.sections.map(s => (
            <LyricsSection
              key={s.id}
              section={s}
              currentKey={currentKey}
              originalKey={song.original_key}
              displayMode={lyricsDisplayMode}
            />
          ))}
        </div>
      </div>

      <FloatingAutoScrollControls
        autoScroll={autoScroll}
        scrollSpeed={scrollSpeed}
        setAutoScroll={setAutoScroll}
        setScrollSpeed={setScrollSpeed}
      />
    </>
  );
}
