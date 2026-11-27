import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction, type TouchEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { fetchLineup } from '../api/lineups';
import { fetchSong } from '../api/songs';
import { ServiceLineup, Song, SongSection } from '../types';
import LyricsPlayer from '../components/LyricsPlayer';
import LoadingSpinner from '../components/LoadingSpinner';
import { formatDatePH } from '../utils/csv';
import { transposeLyrics, transposeKey, ALL_KEYS, isChordLine } from '../utils/transpose';

const SWIPE_DISTANCE = 70;
const SWIPE_VERTICAL_LIMIT = 90;

function getSongLink(songId: string, key?: string | null, lineupId?: string | null) {
  const params = new URLSearchParams();

  if (key) {
    params.set('key', key);
  }

  if (lineupId) {
    params.set('fromLineup', lineupId);
  }

  const query = params.toString();

  return `/songs/${songId}${query ? `?${query}` : ''}`;
}

function normalizeExternalLink(link?: string | null) {
  if (!link) return '';

  const trimmed = link.trim();

  if (!trimmed) return '';

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }

  return `https://${trimmed}`;
}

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

export default function LineupDetail() {
  const [fullscreen, setFullscreen] = useState(false);
  const { id } = useParams<{ id: string }>();

  const [lineup, setLineup] = useState<ServiceLineup | null>(null);
  const [loading, setLoading] = useState(true);

  const [singingMode, setSingingMode] = useState(false);
  const [activeSongIndex, setActiveSongIndex] = useState(0);
  const [activeSongDetail, setActiveSongDetail] = useState<Song | null>(null);
  const [loadingSong, setLoadingSong] = useState(false);
  const [currentKey, setCurrentKey] = useState('');
  const [lyricsDisplayMode, setLyricsDisplayMode] = useState<LyricsDisplayMode>('chords');

  const [autoScroll, setAutoScroll] = useState(false);
  const [scrollSpeed, setScrollSpeed] = useState(35);

  const lyricsRef = useRef<HTMLDivElement | null>(null);
  const shouldJumpToLyricsRef = useRef(false);
  const touchStartX = useRef(0);
  const touchStartY = useRef(0);

  useEffect(() => {
    if (!id) return;

    fetchLineup(id)
      .then(data => {
        setLineup(data);
        setActiveSongIndex(0);
      })
      .catch(() => toast.error('Failed to load lineup'))
      .finally(() => setLoading(false));
  }, [id]);

  const lineupSongs = useMemo(() => {
    if (!lineup) return [];

    return lineup.sections.flatMap(section =>
      section.songs.map((song, index) => ({
        sectionName: section.section_name,
        song,
        indexInSection: index,
      }))
    );
  }, [lineup]);

  const activeLineupSong = lineupSongs[activeSongIndex] || null;

  useEffect(() => {
    if (!activeLineupSong) {
      setActiveSongDetail(null);
      return;
    }

    setLoadingSong(true);
    setAutoScroll(false);

    fetchSong(activeLineupSong.song.song_id)
      .then(data => {
        setActiveSongDetail(data);

        const leaderKey =
          activeLineupSong.song.key_override ||
          data.current_key ||
          data.original_key;

        setCurrentKey(leaderKey);
        setLoadingSong(false);

        window.setTimeout(() => {
          if (shouldJumpToLyricsRef.current && lyricsRef.current) {
            const top = lyricsRef.current.getBoundingClientRect().top + window.scrollY - 12;
            window.scrollTo({ top, behavior: 'smooth' });
            shouldJumpToLyricsRef.current = false;
          }
        }, 80);
      })
      .catch(() => {
        toast.error('Failed to load lineup song lyrics');
        setLoadingSong(false);
      });
  }, [activeLineupSong?.song.song_id, activeLineupSong?.song.key_override]);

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

  if (loading) return <LoadingSpinner label="Loading lineup..." />;
  if (!lineup) return <p className="text-center text-gray-400 py-12">Lineup not found.</p>;

  function goToLineupSong(direction: -1 | 1) {
    if (lineupSongs.length === 0) return;

    setAutoScroll(false);
    shouldJumpToLyricsRef.current = true;

    setActiveSongIndex(prev => {
      const next = prev + direction;

      if (next < 0) return lineupSongs.length - 1;
      if (next >= lineupSongs.length) return 0;

      return next;
    });
  }

  function handleTouchStart(e: TouchEvent<HTMLDivElement>) {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  }

  function handleTouchEnd(e: TouchEvent<HTMLDivElement>) {
    if (!singingMode) return;

    const endX = e.changedTouches[0].clientX;
    const endY = e.changedTouches[0].clientY;

    const diffX = endX - touchStartX.current;
    const diffY = endY - touchStartY.current;

    if (Math.abs(diffY) > SWIPE_VERTICAL_LIMIT) return;
    if (Math.abs(diffX) < SWIPE_DISTANCE) return;

    if (diffX < 0) {
      goToLineupSong(1);
      return;
    }

    goToLineupSong(-1);
  }

  function handleTransposeUp() {
    setCurrentKey(k => transposeKey(k, 1));
  }

  function handleTransposeDown() {
    setCurrentKey(k => transposeKey(k, -1));
  }

  function handleReset() {
    if (!activeSongDetail) return;

    const leaderKey =
      activeLineupSong?.song.key_override ||
      activeSongDetail.current_key ||
      activeSongDetail.original_key;

    setCurrentKey(leaderKey);
  }

  return (
    <>
      {fullscreen && activeSongDetail && <LyricsPlayer initialSong={activeSongDetail} initialKey={currentKey} entries={lineupSongs.map(item => ({ id: item.song.song_id, key: item.song.key_override }))} initialIndex={activeSongIndex} onClose={() => setFullscreen(false)} />}
      <div className="max-w-3xl mx-auto flex flex-col gap-5">
        {singingMode && activeSongDetail && !loadingSong && <button className="btn-primary no-print" onClick={() => { setAutoScroll(false); setFullscreen(true); }}>Fullscreen lyrics / Musician preview</button>}
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-church-navy break-words">
              {lineup.title}
            </h1>

            <p className="text-gray-500 text-sm mt-1">
              {formatDatePH(lineup.service_date)} · Song Leader: {lineup.song_leader}
            </p>

            {lineup.notes && (
              <p className="text-sm text-gray-500 mt-1">
                {lineup.notes}
              </p>
            )}

            <div className="flex gap-2 flex-wrap mt-3">
              <Link to="/lineups" className="btn-secondary text-xs">
                ← Back
              </Link>

              <Link to={`/lineups/${lineup.id}/edit`} className="library-online-action btn-secondary text-xs">
                Edit
              </Link>

              <Link to={`/print/lineup/${lineup.id}`} className="btn-secondary text-xs">
                Print
              </Link>

              {lineupSongs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSingingMode(prev => !prev)}
                  className={singingMode ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
                >
                  {singingMode ? 'Show Lineup List' : 'Singing Mode'}
                </button>
              )}
            </div>
          </div>
        </div>

        {lineupSongs.length === 0 ? (
          <div className="card">
            <p className="text-center text-gray-400 py-6">No songs in this lineup.</p>
          </div>
        ) : singingMode ? (
          <>
            <div className="card no-print">
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => goToLineupSong(-1)}
                  className="btn-secondary text-xs"
                >
                  ← Previous
                </button>

                <div className="text-center min-w-0">
                  <p className="text-xs font-bold text-primary uppercase tracking-wide">
                    Song {activeSongIndex + 1} of {lineupSongs.length}
                  </p>
                  <p className="text-[11px] text-gray-400">
                    Swipe inside lyrics
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => goToLineupSong(1)}
                  className="btn-secondary text-xs"
                >
                  Next →
                </button>
              </div>
            </div>

            {activeSongDetail && (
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
                    Reset
                  </button>

                  <span className="text-xs text-gray-400">
                    Original: <strong>{activeSongDetail.original_key}</strong>
                  </span>
                </div>
              </div>
            )}

            <div
              ref={lyricsRef}
              className="card"
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
            >
              {activeLineupSong && (
                <div className="mb-5 border-b border-church-border pb-3">
                  <span className="section-label mb-2 inline-block">
                    {activeLineupSong.sectionName}
                  </span>

                  <p className="text-xs font-bold text-primary uppercase tracking-wide">
                    Now Singing · Song {activeSongIndex + 1} of {lineupSongs.length}
                  </p>

                  <h2 className="text-xl font-bold text-church-navy break-words mt-1">
                    {activeLineupSong.song.title}
                  </h2>

                  <p className="text-xs text-gray-500 mt-1">
                    Leader Key: {currentKey || '—'}
                    {activeLineupSong.song.artist ? ` · ${activeLineupSong.song.artist}` : ''}
                  </p>

                  {activeLineupSong.song.notes && (
                    <p className="text-xs text-gray-400 mt-1">
                      {activeLineupSong.song.notes}
                    </p>
                  )}

                  <div className="flex gap-2 flex-wrap mt-3 no-print">
                    <Link
                      to={getSongLink(activeLineupSong.song.song_id, currentKey, lineup.id)}
                      className="btn-secondary text-xs"
                    >
                      Open Full Song
                    </Link>

                    {normalizeExternalLink(activeLineupSong.song.song_link) && (
                      <a
                        href={normalizeExternalLink(activeLineupSong.song.song_link)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-primary text-xs"
                      >
                        Attached Link
                      </a>
                    )}
                  </div>

                  <p className="text-[11px] text-gray-400 mt-3 no-print">
                    Swipe left for next lineup song, right for previous song.
                  </p>
                </div>
              )}

              <LyricsViewTabs
                mode={lyricsDisplayMode}
                onChange={setLyricsDisplayMode}
              />

              {loadingSong ? (
                <LoadingSpinner label="Loading song lyrics..." />
              ) : activeSongDetail ? (
                activeSongDetail.sections.map(section => (
                  <LyricsSection
                    key={section.id}
                    section={section}
                    currentKey={currentKey}
                    originalKey={activeSongDetail.original_key}
                    displayMode={lyricsDisplayMode}
                  />
                ))
              ) : (
                <p className="text-center text-gray-400 py-6">
                  Lyrics not available for this song.
                </p>
              )}
            </div>
          </>
        ) : (
          <div className="card flex flex-col gap-5">
            {lineup.sections.map(section => (
              <div key={section.id}>
                <span className="section-label mb-2 inline-block">
                  {section.section_name}
                </span>

                <div className="flex flex-col gap-2">
                  {section.songs.map((song, index) => {
                    const leaderKey = song.key_override || song.current_key || song.original_key || '';
                    const attachedLink = normalizeExternalLink(song.song_link);

                    return (
                      <div
                        key={song.id}
                        className="bg-church-lightblue rounded-lg p-3 flex flex-col gap-3"
                      >
                        <div>
                          <Link
                            to={getSongLink(song.song_id, leaderKey, lineup.id)}
                            className="font-bold text-primary hover:underline text-base"
                          >
                            {index + 1}. {song.title}
                          </Link>

                          <p className="text-xs text-gray-500">
                            Leader Key: {leaderKey || '—'}
                            {song.artist ? ` · ${song.artist}` : ''}
                          </p>

                          {song.notes && (
                            <p className="text-xs text-gray-400 mt-1">{song.notes}</p>
                          )}
                        </div>

                        <div className="flex gap-2 flex-col sm:flex-row">
                          <Link
                            to={getSongLink(song.song_id, leaderKey, lineup.id)}
                            className="btn-secondary text-xs text-center"
                          >
                            Open Lyrics
                          </Link>

                          {attachedLink && (
                            <a
                              href={attachedLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-primary text-xs text-center"
                            >
                              Open Attached Link
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {singingMode && lineupSongs.length > 0 && (
        <FloatingAutoScrollControls
          autoScroll={autoScroll}
          scrollSpeed={scrollSpeed}
          setAutoScroll={setAutoScroll}
          setScrollSpeed={setScrollSpeed}
        />
      )}
    </>
  );
}
