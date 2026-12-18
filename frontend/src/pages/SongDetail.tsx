import { useState, useEffect, useMemo, useRef, type TouchEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { fetchSong, fetchSongs, getSongDocxExportUrl } from '../api/songs';
import { Song, SongSection } from '../types';
import LyricsPlayer from '../components/LyricsPlayer';
import ChordSheet from '../components/ChordSheet';
import LyricsScrollDock from '../components/LyricsScrollDock';
import KeyTransposeControl from '../components/KeyTransposeControl';
import type { ChordColor } from '../utils/useChordColor';
import useChordColor from '../utils/useChordColor';
import { fetchLineup } from '../api/lineups';
import LoadingSpinner from '../components/LoadingSpinner';
import PrintChoiceDialog from '../components/PrintChoiceDialog';
import useLyricsTextSize from '../utils/useLyricsTextSize';

const SWIPE_DISTANCE = 70;
const SWIPE_VERTICAL_LIMIT = 90;

type LyricsDisplayMode = 'chords' | 'lyrics';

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
  textSize,
  chordColor,
}: {
  section: SongSection;
  currentKey: string;
  originalKey: string;
  displayMode: LyricsDisplayMode;
  textSize: number;
  chordColor: ChordColor;
}) {
  return (
    <div className="mb-6">
      <span className="section-label mb-2 inline-block">
        {section.section_type}
      </span>

      <div
        className={`chord-lyrics-box ${displayMode === 'chords' ? 'font-mono' : ''} bg-church-lightblue rounded-lg p-3 sm:p-4 max-w-full`}
        style={{ fontSize: `${textSize}px` }}
      >
        <ChordSheet
          content={section.content}
          fromKey={originalKey}
          toKey={currentKey}
          showChords={displayMode === 'chords'}
          chordColor={chordColor}
          className={`${displayMode === 'chords' ? 'font-mono' : ''} leading-relaxed`}
        />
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
  const [lyricsTextSize, setLyricsTextSize] = useLyricsTextSize();
  const [chordColor, setChordColor] = useChordColor();
  const [pendingSwipeTitle, setPendingSwipeTitle] = useState('');
  const [showPrintChoice, setShowPrintChoice] = useState(false);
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

  function handlePrint() {
    if (fromLineup) {
      setShowPrintChoice(true);
      return;
    }
    window.print();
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

        <LyricsScrollDock
          autoScroll={autoScroll}
          scrollSpeed={scrollSpeed}
          setAutoScroll={setAutoScroll}
          setScrollSpeed={setScrollSpeed}
          size={lyricsTextSize}
          setSize={setLyricsTextSize}
          chordColor={chordColor}
          setChordColor={setChordColor}
        />
      </>
    );
  }

  if (loading) return <LoadingSpinner label="Loading song..." />;
  if (!song) return <p className="text-center text-gray-400 py-12">Song not found.</p>;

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
      {showPrintChoice && fromLineup && id && (
        <PrintChoiceDialog
          songTitle={song.title}
          onClose={() => setShowPrintChoice(false)}
          onPrintSong={() => {
            setShowPrintChoice(false);
            navigate(`/print/song/${id}?key=${encodeURIComponent(currentKey || song.original_key)}`);
          }}
          onPrintLineup={() => {
            setShowPrintChoice(false);
            navigate(`/print/lineup/${fromLineup}`);
          }}
        />
      )}
      <div className="flex flex-col gap-6 max-w-2xl mx-auto">
        {fullscreen && <LyricsPlayer initialSong={song} initialKey={currentKey} entries={songList.map(item => ({ id: item.id, key: item.current_key }))} initialIndex={currentSongIndex} onClose={() => setFullscreen(false)} onKeyChange={setCurrentKey} textSize={lyricsTextSize} setTextSize={setLyricsTextSize} chordColor={chordColor} setChordColor={setChordColor} scrollSpeed={scrollSpeed} setScrollSpeed={setScrollSpeed} />}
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

            <div className="song-action-bar mt-3">
              <button type="button" onClick={handleBack} className="btn-secondary text-xs" aria-label={fromLineup ? 'Back to lineup' : 'Back to songs'} title={fromLineup ? 'Back to lineup' : 'Back to songs'}>
                ← Back
              </button>

              <Link to={`/songs/${id}/edit`} className="library-online-action btn-secondary text-xs">
                Edit
              </Link>

              <button onClick={handlePrint} className="btn-secondary text-xs">
                Print
              </button>

              <a href={getSongDocxExportUrl(id!)} download className="library-online-action btn-secondary text-xs" aria-label="Export as DOCX" title="Export as DOCX">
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
          <div className="lyrics-settings">
            <KeyTransposeControl currentKey={currentKey} originalKey={song.original_key} resetKey={song.original_key} onChange={setCurrentKey} onReset={handleReset} />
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
              textSize={lyricsTextSize}
              chordColor={chordColor}
            />
          ))}
        </div>
      </div>

      {!fullscreen && <LyricsScrollDock
        autoScroll={autoScroll}
        scrollSpeed={scrollSpeed}
        setAutoScroll={setAutoScroll}
        setScrollSpeed={setScrollSpeed}
        size={lyricsTextSize}
        setSize={setLyricsTextSize}
        chordColor={chordColor}
        setChordColor={setChordColor}
      />}
    </>
  );
}
