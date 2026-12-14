import type { ChordColor } from '../utils/useChordColor';

const choices: Array<{ value: ChordColor; label: string }> = [
  { value: 'original', label: 'Original color' },
  { value: 'sky', label: 'Sky blue' },
  { value: 'rose', label: 'Rose' },
];

export default function ChordColorControl({
  color,
  onChange,
}: {
  color: ChordColor;
  onChange: (color: ChordColor) => void;
}) {
  return (
    <div className="chord-color-control" role="group" aria-label="Chord color">
      <span className="chord-color-control__label">Chord color</span>
      <div className="chord-color-control__choices">
        {choices.map(choice => (
          <button
            key={choice.value}
            type="button"
            className={`chord-color-choice chord-color-choice--${choice.value}`}
            aria-label={choice.label}
            title={choice.label}
            aria-pressed={color === choice.value}
            onClick={() => onChange(choice.value)}
          />
        ))}
      </div>
    </div>
  );
}
