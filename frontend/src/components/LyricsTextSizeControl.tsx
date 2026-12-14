import { LYRICS_TEXT_SIZES } from '../utils/useLyricsTextSize';

export default function LyricsTextSizeControl({
  size,
  onChange,
}: {
  size: number;
  onChange: (size: number) => void;
}) {
  return (
    <label className="lyrics-text-size-control">
      <span>Text size</span>
      <select aria-label="Lyrics text size" value={size} onChange={event => onChange(Number(event.target.value))}>
        {LYRICS_TEXT_SIZES.map(value => <option key={value} value={value}>{value} px</option>)}
      </select>
    </label>
  );
}
