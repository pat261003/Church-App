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
  mode = 'lyrics',
  autoScroll,
  scrollSpeed,
  setAutoScroll,
  setScrollSpeed,
  size,
  setSize,
  chordColor,
  setChordColor,
}: {
  mode?: 'lyrics' | 'print';
  autoScroll?: boolean;
  scrollSpeed?: number;
  setAutoScroll?: Dispatch<SetStateAction<boolean>>;
  setScrollSpeed?: Dispatch<SetStateAction<number>>;
  size: number;
  setSize: (size: number) => void;
  chordColor: ChordColor;
  setChordColor: (color: ChordColor) => void;
}) {
  const printMode = mode === 'print';
  const [open, setOpen] = useState(false);
  const [activity, setActivity] = useState(0);
  const [position, setPosition] = useState(readPosition);
  const [dragging, setDragging] = useState(false);
  const dockRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; startY: number; startPosition: number; moved: boolean } | null>(null);
  const speedSliderRef = useRef<{ pointerId: number; left: number; width: number } | null>(null);
  const suppressClickRef = useRef(false);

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

  useEffect(() => {
    try { localStorage.setItem(POSITION_STORAGE_KEY, String(position)); } catch { /* Keep the position for this page. */ }
  }, [position]);

  useEffect(() => {
    const clampPosition = () => {
      const height = dockRef.current?.getBoundingClientRect().height || 76;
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

  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePointer = (event: globalThis.PointerEvent) => {
      if (!dockRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer, true);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer, true);
  }, [open]);

  useEffect(() => {
    const moveDrag = (event: globalThis.PointerEvent) => {
      const slider = speedSliderRef.current;
      if (slider?.pointerId === event.pointerId) {
        if (!setScrollSpeed) return;
        event.preventDefault();
        const fraction = Math.max(0, Math.min(1, (event.clientX - slider.left) / slider.width));
        setScrollSpeed(Math.max(1, Math.min(75, Math.round(1 + fraction * 74))));
        return;
      }
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const delta = event.clientY - drag.startY;
      if (!drag.moved && Math.abs(delta) < 6) return;
      drag.moved = true;
      event.preventDefault();
      setDragging(true);
      const height = dockRef.current?.getBoundingClientRect().height || 160;
      const { min, max } = getVerticalBounds(height);
      const next = drag.startPosition + (delta / window.innerHeight) * 100;
      setPosition(Math.max(min, Math.min(max, next)));
    };
    const stopDrag = (event: globalThis.PointerEvent) => {
      if (speedSliderRef.current?.pointerId === event.pointerId) {
        speedSliderRef.current = null;
        return;
      }
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      if (drag.moved) {
        suppressClickRef.current = true;
        window.setTimeout(() => { suppressClickRef.current = false; }, 0);
      }
      dragRef.current = null;
      setDragging(false);
    };
    window.addEventListener('pointermove', moveDrag, { passive: false });
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
    return () => {
      window.removeEventListener('pointermove', moveDrag);
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
    };
  }, []);

  function markActive() {
    setActivity(value => value + 1);
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (target.closest('input[type="range"]')) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startPosition: position,
      moved: false,
    };
  }

  function startSpeedSlider(event: PointerEvent<HTMLInputElement>) {
    if (!setScrollSpeed) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    speedSliderRef.current = { pointerId: event.pointerId, left: bounds.left, width: bounds.width };
    event.currentTarget.setPointerCapture(event.pointerId);
    const fraction = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    setScrollSpeed(Math.max(1, Math.min(75, Math.round(1 + fraction * 74))));
  }

  function decreaseSpeed() {
    setScrollSpeed?.(previous => Math.max(1, previous > 10 ? previous - 5 : previous - 1));
  }

  function increaseSpeed() {
    setScrollSpeed?.(previous => Math.min(75, previous + 5));
  }

  const style = { '--scroll-dock-y': `${position}%` } as CSSProperties;

  return (
    <div
      ref={dockRef}
      className={`no-print floating-scroll-dock${open ? ' is-open' : ''}${dragging ? ' is-dragging' : ''}`}
      style={style}
      role="group"
      aria-label={printMode ? 'Print preview controls' : 'Lyrics and auto-scroll controls'}
      onPointerDown={startDrag}
      onPointerUp={markActive}
      onClickCapture={event => {
        if (!suppressClickRef.current) return;
        event.preventDefault();
        event.stopPropagation();
        suppressClickRef.current = false;
      }}
    >
      {open ? (
        <>
          <div className="floating-scroll-dock__top">
            <span className="floating-scroll-dock__title">{printMode ? 'Print' : 'Lyrics'}</span>
            <button type="button" className="floating-scroll-hide" onClick={() => setOpen(false)} aria-label={printMode ? 'Hide print controls' : 'Hide lyrics controls'} title={printMode ? 'Hide print controls' : 'Hide lyrics controls'}>×</button>
          </div>
          <ChordColorControl color={chordColor} onChange={setChordColor} />
          {printMode ? (
            <div className="lyrics-text-size-control" role="group" aria-label="Printed lyrics text size">
              <div className="lyrics-text-size-label"><span>Text size</span><output aria-live="polite">{size} pt</output></div>
              <div className="lyrics-text-size-stepper">
                <button type="button" aria-label="Make printed text smaller" title="Make printed text smaller" disabled={size <= 7} onClick={() => setSize(Math.max(7, size - 1))}>A−</button>
                <button type="button" aria-label="Make printed text larger" title="Make printed text larger" disabled={size >= 14} onClick={() => setSize(Math.min(14, size + 1))}>A+</button>
              </div>
            </div>
          ) : (
            <>
              <LyricsTextSizeControl size={size} onChange={setSize} />
              <div className="floating-scroll-playback" role="group" aria-label="Auto-scroll">
                <div className="floating-scroll-actions">
                  <button type="button" onClick={decreaseSpeed} aria-label="Decrease scroll speed" title="Slower">−</button>
                  <button type="button" className="floating-scroll-play" onClick={() => setAutoScroll?.(value => !value)} aria-label={autoScroll ? 'Pause auto scroll' : 'Start auto scroll'} title={autoScroll ? 'Pause auto scroll' : 'Start auto scroll'}>
                    {autoScroll ? 'Ⅱ' : '▶'}
                  </button>
                  <button type="button" onClick={increaseSpeed} aria-label="Increase scroll speed" title="Faster">+</button>
                </div>
                <label className="floating-scroll-speed" aria-live="polite"><strong>{scrollSpeed} px/s</strong><input type="range" min="1" max="75" step="1" value={scrollSpeed} onPointerDown={startSpeedSlider} onChange={event => setScrollSpeed?.(Number(event.target.value))} aria-label="Auto-scroll speed" /></label>
              </div>
            </>
          )}
        </>
      ) : (
        <button type="button" className="floating-scroll-reveal" onClick={() => { setOpen(true); markActive(); }} aria-expanded="false" aria-label={printMode ? 'Show print controls' : 'Show lyrics and scroll controls'} title={printMode ? 'Show print controls' : 'Show lyrics and scroll controls'}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m7 7 5-5 5 5M12 2v20m-5-5 5 5 5-5" /></svg><span>{printMode ? 'Print' : 'Controls'}</span>
        </button>
      )}
    </div>
  );
}
