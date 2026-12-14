import { transposeKey } from '../utils/transpose';

export default function KeyTransposeControl({
  currentKey,
  originalKey,
  resetKey,
  onChange,
  onReset,
  compact = false,
}: {
  currentKey: string;
  originalKey: string;
  resetKey: string;
  onChange: (key: string) => void;
  onReset: () => void;
  compact?: boolean;
}) {
  return (
    <section className={`key-transpose-control${compact ? ' is-compact' : ''}`} aria-label="Song key controls">
      <div className="key-transpose-heading">
        <span>Playing key</span>
        <small>Original: {originalKey || '—'}</small>
      </div>
      <div className="key-transpose-row">
        <button type="button" className="key-step-button" onClick={() => onChange(transposeKey(currentKey, -1))} aria-label="Transpose down one semitone" title="Down one semitone">−</button>
        <output className="key-step-value" aria-live="polite" aria-atomic="true">{currentKey || '—'}</output>
        <button type="button" className="key-step-button" onClick={() => onChange(transposeKey(currentKey, 1))} aria-label="Transpose up one semitone" title="Up one semitone">+</button>
      </div>
      {currentKey !== resetKey && <button type="button" className="key-reset-button" onClick={onReset}>Reset to {resetKey}</button>}
    </section>
  );
}
