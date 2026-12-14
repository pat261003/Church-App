import { useEffect, useRef, useState } from 'react';
import { fetchSong } from '../api/songs';
import { Song } from '../types';
import ChordSheet from './ChordSheet';
import { extractChordNames, transposeChordName } from '../utils/chordSheet';
import { lockDocumentScroll } from '../utils/bodyScrollLock';
import useLyricsTextSize from '../utils/useLyricsTextSize';
import LyricsTextSizeControl from './LyricsTextSizeControl';
import KeyTransposeControl from './KeyTransposeControl';
import './LyricsPlayer.css';

type Entry = { id: string; key?: string | null };
export default function LyricsPlayer({ initialSong, entries, initialIndex, initialKey, onClose }: {
  initialSong: Song; entries: Entry[]; initialIndex: number; initialKey: string; onClose: () => void;
}) {
  const playlist = entries.length ? entries : [{ id: initialSong.id }];
  const [index, setIndex] = useState(Math.max(0, initialIndex));
  const [song, setSong] = useState(initialSong);
  const [key, setKey] = useState(initialKey);
  const [resetKey, setResetKey] = useState(initialKey || initialSong.current_key || initialSong.original_key);
  const [chords, setChords] = useState(true);
  const [preview, setPreview] = useState(false);
  const [menu, setMenu] = useState(false);
  const [size, setSize] = useLyricsTextSize();
  const [menuActivity, setMenuActivity] = useState(0);
  const [speed, setSpeed] = useState(35);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const previousScroll = useRef(0);
  const request = useRef(0);

  useEffect(() => {
    if (!menu) return;
    const timeout = window.setTimeout(() => setMenu(false), 8000);
    return () => window.clearTimeout(timeout);
  }, [menu, menuActivity]);

  function revealControls() {
    setMenu(true);
    setMenuActivity(value => value + 1);
  }

  useEffect(() => {
    const releaseScroll = lockDocumentScroll();
    dialog.current?.showModal();
    return () => { releaseScroll(); request.current++; };
  }, []);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    let position = scroller.current?.scrollTop || 0;
    const tick = (now: number) => {
      const element = scroller.current;
      if (!element) return;
      position += speed * Math.min(now - last, 100) / 1000;
      element.scrollTop = position;
      last = now;
      if (element.scrollTop + element.clientHeight >= element.scrollHeight - 1) {
        setPlaying(false);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed]);

  async function move(direction: number) {
    if (playlist.length < 2 || loading) return;
    const next = (index + direction + playlist.length) % playlist.length;
    const token = ++request.current;
    setPlaying(false);
    setLoading(true);
    setError('');
    try {
      const data = await fetchSong(playlist[next].id);
      if (request.current !== token) return;
      setSong(data);
      const nextKey = playlist[next].key || data.current_key || data.original_key;
      setKey(nextKey);
      setResetKey(nextKey);
      setIndex(next);
      if (scroller.current) scroller.current.scrollTop = 0;
      previousScroll.current = 0;
      setMenu(true);
    } catch {
      if (request.current === token) setError('Could not load the song. Please try Previous or Next again.');
    } finally {
      if (request.current === token) setLoading(false);
    }
  }

  const sections = song.sections.map(section => ({ ...section, chords: extractChordNames(section.content) }));

  return (
    <dialog ref={dialog} className="lyrics-player" aria-label="Fullscreen lyrics" onCancel={onClose}
      onKeyDown={event => {
        if ((event.target as HTMLElement).closest('button, select, input')) return;
        if (event.key === 'ArrowLeft') { event.preventDefault(); void move(-1); }
        if (event.key === 'ArrowRight') { event.preventDefault(); void move(1); }
      }}>
      <div className="player-scroll" ref={scroller} tabIndex={0}
        onWheel={() => setPlaying(false)}
        onScroll={event => {
          const top = event.currentTarget.scrollTop;
          if (Math.abs(top - previousScroll.current) > 8) {
            if (top < previousScroll.current || top < 20) revealControls();
            else setMenu(false);
            previousScroll.current = top;
          }
        }}
        onTouchStart={event => {
          setPlaying(false);
          touch.current = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
        }}
        onTouchCancel={() => { touch.current = null; }}
        onTouchEnd={event => {
          const start = touch.current;
          touch.current = null;
          if (!start) return;
          const dx = event.changedTouches[0].clientX - start.x;
          const dy = event.changedTouches[0].clientY - start.y;
          if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) void move(dx < 0 ? 1 : -1);
        }}>
        <main className="player-content" style={{ fontSize: size }} aria-busy={loading}>
          <p className="player-meta">Song {index + 1} of {playlist.length} · Key {key}</p>
          <h1>{song.title}</h1>
          {song.artist && <p className="player-meta">{song.artist}</p>}
          <p className="player-meta">Swipe left or right to change songs. Use Show controls to change key, chords, or text size.</p>
          {loading && <p role="status">Loading next song…</p>}
          {error && <p role="alert">{error}</p>}
          {preview && <aside className="player-preview" aria-label="Original and playing chord guide">
            <h2>Chord guide · original {song.original_key} → play in {key}</h2>
            {sections.map((section, i) => <div key={i} className="player-chord-guide-section">
              <strong>{section.section_type}</strong>
              <p>{section.chords.map(chord => `${chord} → ${transposeChordName(chord, song.original_key, key)}`).join('   ·   ') || 'No chords entered'}</p>
            </div>)}
          </aside>}
          {sections.length === 0 && <p>No lyrics have been entered for this song.</p>}
          {sections.map((section, i) => <section key={i} className="player-section">
            <h2>{section.section_type}</h2>
            <ChordSheet content={section.content} fromKey={song.original_key} toKey={key} showChords={chords} className="player-song-sheet" />
          </section>)}
        </main>
      </div>
      <div className="player-menu-toggle">
        <button className="player-exit-button" onClick={onClose}>Exit fullscreen</button>
        <button className="player-controls-toggle" onClick={() => menu ? setMenu(false) : revealControls()} aria-expanded={menu} aria-controls="player-controls">{menu ? 'Hide controls' : 'Show controls'}</button>
      </div>
      {menu && <nav id="player-controls" className="player-controls" aria-label="Lyrics controls" onPointerDown={revealControls}>
        <section className="player-control-group player-song-navigation" aria-label="Song navigation">
          <span className="player-control-title">Change song</span>
          <div className="player-song-navigation-row">
            <button disabled={loading || playlist.length < 2} onClick={() => void move(-1)}>← Previous</button>
            <span>Song {index + 1} of {playlist.length}</span>
            <button disabled={loading || playlist.length < 2} onClick={() => void move(1)}>Next →</button>
          </div>
        </section>
        <KeyTransposeControl currentKey={key} originalKey={song.original_key} resetKey={resetKey} onChange={setKey} onReset={() => setKey(resetKey)} compact />
        <section className="player-control-group player-display-controls" aria-label="Lyrics display">
          <span className="player-control-title">Lyrics display</span>
          <label className="player-switch">
            <input type="checkbox" checked={chords} onChange={event => setChords(event.target.checked)} />
            <span>Show chords</span>
          </label>
          <button className="player-preview-toggle" aria-pressed={preview} onClick={() => {
            setPreview(value => !value);
            setPlaying(false);
            scroller.current?.scrollTo({ top: 0 });
          }}>{preview ? 'Hide chord guide' : 'Show chord guide'}</button>
        </section>
        <LyricsTextSizeControl size={size} onChange={setSize} />
        <section className="player-control-group player-autoscroll-controls" aria-label="Auto-scroll settings">
          <span className="player-control-title">Auto-scroll</span>
          <button className="player-autoscroll-toggle" disabled={loading} aria-pressed={playing} onClick={() => setPlaying(value => !value)}>{playing ? 'Pause scrolling' : 'Start auto-scroll'}</button>
          <label className="player-speed"><span>Speed · {speed} px/s</span><input type="range" min="1" max="75" step="1" value={speed} onChange={e => setSpeed(Number(e.target.value))} aria-label="Auto-scroll speed in pixels per second" /></label>
        </section>
      </nav>}
    </dialog>
  );
}
