import { LYRICS_TEXT_SIZES } from '../utils/useLyricsTextSize';

export default function LyricsTextSizeControl({
  size,
  onChange,
}: {
  size: number;
  onChange: (size: number) => void;
}) {
  const currentIndex = LYRICS_TEXT_SIZES.indexOf(size);
  const step = (direction: -1 | 1) => {
    const nextIndex = Math.max(0, Math.min(LYRICS_TEXT_SIZES.length - 1, currentIndex + direction));
    onChange(LYRICS_TEXT_SIZES[nextIndex]);
  };

  return (
    <div className="lyrics-text-size-control" role="group" aria-label="Lyrics text size">
      <div className="lyrics-text-size-label"><span>Text size</span><output aria-live="polite">{size} px</output></div>
      <div className="lyrics-text-size-stepper">
        <button type="button" aria-label="Make lyrics smaller" title="Make lyrics smaller" onClick={() => step(-1)} disabled={currentIndex <= 0}>A−</button>
        <button type="button" aria-label="Make lyrics larger" title="Make lyrics larger" onClick={() => step(1)} disabled={currentIndex >= LYRICS_TEXT_SIZES.length - 1}>A+</button>
      </div>
    </div>
  );
}
