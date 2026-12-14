import { parseChordSheet, transposeChordName } from '../utils/chordSheet';

export default function ChordSheet({
  content,
  fromKey,
  toKey,
  showChords = true,
  className = '',
}: {
  content: string;
  fromKey?: string;
  toKey?: string;
  showChords?: boolean;
  className?: string;
}) {
  const rows = parseChordSheet(content);
  return (
    <div className={`chord-sheet ${className}`}>
      {rows.map((row, rowIndex) => row.blank ? (
        <div key={rowIndex} className="chord-sheet__blank" aria-hidden="true">&nbsp;</div>
      ) : (
        <div key={rowIndex} className="chord-sheet__line">
          {row.pieces.map((piece, pieceIndex) => (
            <span key={pieceIndex} className="chord-sheet__piece">
              {showChords && piece.chord && <span className="chord-sheet__chord">{fromKey && toKey ? transposeChordName(piece.chord, fromKey, toKey) : piece.chord}</span>}
              <span className="chord-sheet__lyric">{piece.lyric || (piece.chord ? '\u00a0' : '')}</span>
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
