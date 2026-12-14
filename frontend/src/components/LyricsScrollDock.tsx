import { useEffect, useRef, useState, type CSSProperties, type Dispatch, type PointerEvent, type SetStateAction } from 'react';
import ChordColorControl from './ChordColorControl';
import LyricsTextSizeControl from './LyricsTextSizeControl';
import type { ChordColor } from '../utils/useChordColor';

const POSITION_STORAGE_KEY = 'fgft-lyrics-dock-position';

function readPosition() {
  try {
    const value = Number(localStorage.getItem(POSITION_STORAGE_KEY));
    return Number.isFinite(value) && value >= 8 && value <= 92 ? value : 50;
  } catch {
    return 50;
  }
}

export default function LyricsScrollDock({
  autoScroll,
  scrollSpeed,
  setAutoScroll,
  setScrollSpeed,
  size,
  setSize,
  chordColor,
  setChordColor,
}: {
  autoScroll: boolean;
  scrollSpeed: number;
  setAutoScroll: Dispatch<SetStateAction<boolean>>;
  setScrollSpeed: Dispatch<SetStateAction<number>>;
  size: number;
  setSize: (size: number) => void;
  chordColor: ChordColor;
  setChordColor: (color: ChordColor) => void;
}) {
  const [open, setOpen] = useState(false);
  const [activity, setActivity] = useState(0);
  const [position, setPosition] = useState(readPosition);
  const dockRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; startY: number; startPosition: number } | null>(null);

  useEffect(() => {
    try { localStorage.setItem(POSITION_STORAGE_KEY, String(position)); } catch { /* Keep the position for this page. */ }
  }, [position]);

  useEffect(() => {
    if (!open) return;
    const clampPosition = () => {
      const height = dockRef.current?.getBoundingClientRect().height || 160;
      const { min, max } = getVerticalBounds(height);
      setPosition(current => Math.max(min, Math.min(max, current)));
    };
    const frame = window.requestAnimationFrame(clampPosition);
    window.addEventListener('resize', clampPosition);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', clampPosition);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const timeout = window.setTimeout(() => setOpen(false), 10000);
    return () => window.clearTimeout(timeout);
  }, [open, activity]);

  function markActive() {
    setActivity(value => value + 1);
  }

  function startDrag(event: PointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    dragRef.current = { pointerId: event.pointerId, startY: event.clientY, startPosition: position };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function getVerticalBounds(height: number) {
    const viewport = window.innerHeight;
    const dialog = dockRef.current?.closest('.lyrics-player');
    const topBar = dialog?.querySelector<HTMLElement>('.player-top-bar');
    const bottomBar = dialog?.querySelector<HTMLElement>('.player-bottom-nav');
    const quickNav = document.querySelector<HTMLElement>('.mobile-nav');
    const navReveal = document.querySelector<HTMLElement>('.mobile-nav-reveal');
    const topOffset = topBar?.getBoundingClientRect().height || 12;
    let bottomOffset = 12;
    if (bottomBar) {
      bottomOffset = Math.max(96, bottomBar.getBoundingClientRect().height + 8);
    } else if (quickNav && !quickNav.classList.contains('is-hidden') && getComputedStyle(quickNav).display !== 'none') {
      bottomOffset = quickNav.getBoundingClientRect().height + 8;
    } else if (navReveal && getComputedStyle(navReveal).display !== 'none') {
      bottomOffset = navReveal.getBoundingClientRect().height + 8;
    }
    const min = Math.min(48, ((height / 2 + topOffset + 8) / viewport) * 100);
    const max = Math.max(min, 100 - ((height / 2 + bottomOffset) / viewport) * 100);
    return { min, max };
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const viewport = window.innerHeight;
    const height = dockRef.current?.getBoundingClientRect().height || 160;
    const { min, max } = getVerticalBounds(height);
    const next = drag.startPosition + ((event.clientY - drag.startY) / viewport) * 100;
    setPosition(Math.max(min, Math.min(max, next)));
  }

  function stopDrag(event: PointerEvent<HTMLButtonElement>) {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  }

  function decreaseSpeed() {
    setScrollSpeed(previous => Math.max(1, previous > 10 ? previous - 5 : previous - 1));
  }

  function increaseSpeed() {
    setScrollSpeed(previous => Math.min(75, previous + 5));
  }

  const style = { '--scroll-dock-y': `${position}%` } as CSSProperties;
  const dragHandleProps = {
    onPointerDown: startDrag,
    onPointerMove: moveDrag,
    onPointerUp: stopDrag,
    onPointerCancel: stopDrag,
    onLostPointerCapture: stopDrag,
  };

  return (
    <div
      ref={dockRef}
      className={`no-print floating-scroll-dock${open ? ' is-open' : ''}`}
      style={style}
      role="group"
      aria-label="Lyrics and auto-scroll controls"
      onPointerDown={markActive}
    >
      {open ? (
        <>
          <div className="floating-scroll-dock__top">
            <button type="button" className="floating-scroll-drag-handle" aria-label="Drag to move lyrics controls" title="Drag to move" {...dragHandleProps}>⠿</button>
            <button type="button" className="floating-scroll-hide" onClick={() => setOpen(false)} aria-label="Hide lyrics controls" title="Hide lyrics controls">×</button>
          </div>
          <div className="floating-scroll-actions" role="group" aria-label="Auto-scroll">
            <button type="button" onClick={decreaseSpeed} aria-label="Decrease scroll speed" title="Slower">−</button>
            <button type="button" className="floating-scroll-play" onClick={() => setAutoScroll(value => !value)} aria-label={autoScroll ? 'Pause auto scroll' : 'Start auto scroll'} title={autoScroll ? 'Pause auto scroll' : 'Start auto scroll'}>
              {autoScroll ? 'Ⅱ' : '▶'}
            </button>
            <button type="button" onClick={increaseSpeed} aria-label="Increase scroll speed" title="Faster">+</button>
          </div>
          <label className="floating-scroll-speed" aria-live="polite"><span>Speed</span><strong>{scrollSpeed} px/s</strong><input type="range" min="1" max="75" step="1" value={scrollSpeed} onChange={event => setScrollSpeed(Number(event.target.value))} aria-label="Auto-scroll speed" /></label>
          <LyricsTextSizeControl size={size} onChange={setSize} />
          <ChordColorControl color={chordColor} onChange={setChordColor} />
        </>
      ) : (
        <>
          <button type="button" className="floating-scroll-drag-handle" aria-label="Drag to move lyrics controls" title="Drag to move" {...dragHandleProps}>⠿</button>
          <button type="button" className="floating-scroll-reveal" onClick={() => { setOpen(true); markActive(); }} aria-expanded="false" aria-label="Show lyrics and scroll controls" title="Show lyrics and scroll controls">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m7 7 5-5 5 5M12 2v20m-5-5 5 5 5-5" /></svg><span>Controls</span>
          </button>
        </>
      )}
    </div>
  );
}
