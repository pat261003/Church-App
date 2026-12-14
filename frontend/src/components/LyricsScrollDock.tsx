import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';

export default function LyricsScrollDock({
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
  const [open, setOpen] = useState(false);
  const [activity, setActivity] = useState(0);

  useEffect(() => {
    if (!open) return;
    const timeout = window.setTimeout(() => setOpen(false), 8000);
    return () => window.clearTimeout(timeout);
  }, [open, activity]);

  function markActive() {
    setActivity(value => value + 1);
  }

  function decreaseSpeed() {
    setScrollSpeed(previous => Math.max(1, previous > 10 ? previous - 5 : previous - 1));
  }

  function increaseSpeed() {
    setScrollSpeed(previous => Math.min(75, previous + 5));
  }

  if (!open) {
    return (
      <button type="button" className="no-print floating-scroll-reveal" onClick={() => { setOpen(true); markActive(); }} aria-expanded="false" aria-label="Show auto-scroll controls" title="Show auto-scroll controls">
        <span aria-hidden="true">↕</span><span>Scroll</span>
      </button>
    );
  }

  return (
    <div className="no-print floating-scroll-controls" onPointerDown={markActive} role="group" aria-label="Auto-scroll controls">
      <button type="button" className="floating-scroll-hide" onClick={() => setOpen(false)} aria-label="Hide scroll controls" title="Hide scroll controls">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path strokeLinecap="round" d="m7 7 10 10M17 7 7 17" /></svg>
      </button>
      <button type="button" onClick={decreaseSpeed} aria-label="Decrease scroll speed" title="Slower">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path strokeLinecap="round" d="M5 12h14" /></svg>
      </button>
      <button type="button" className="floating-scroll-play" onClick={() => setAutoScroll(value => !value)} aria-label={autoScroll ? 'Pause auto scroll' : 'Start auto scroll'} title={autoScroll ? 'Pause auto scroll' : 'Start auto scroll'}>
        {autoScroll ? (
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h4v14H7zm6 0h4v14h-4z" /></svg>
        ) : (
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5a1 1 0 0 1 1.5-.86l10 6.5a1 1 0 0 1 0 1.72l-10 6.5A1 1 0 0 1 8 18.5z" /></svg>
        )}
      </button>
      <button type="button" onClick={increaseSpeed} aria-label="Increase scroll speed" title="Faster">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path strokeLinecap="round" d="M12 5v14M5 12h14" /></svg>
      </button>
      <span className="floating-scroll-speed" aria-live="polite"><strong>{scrollSpeed}</strong><small>px/s</small></span>
    </div>
  );
}
