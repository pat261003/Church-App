import { parseChordSheet, transposeChordName } from '../utils/chordSheet';
import type { ChordColor } from '../utils/useChordColor';

export default function ChordSheet({
  content,
  fromKey,
  toKey,
  showChords = true,
  chordColor = 'original',
  className = '',
}: {
  content: string;
  fromKey?: string;
  toKey?: string;
  showChords?: boolean;
  chordColor?: ChordColor;
  className?: string;
}) {
  const rows = parseChordSheet(content);
  return (
    <div className={`chord-sheet ${className}`} data-chord-color={chordColor}>
      {rows.map((row, rowIndex) => row.blank ? (
        <div key={rowIndex} className="chord-sheet__blank" aria-hidden="true">&nbsp;</div>
      ) : (
        <div key={rowIndex} className={`chord-sheet__line${row.pieces.length > 0 && row.pieces.every(piece => !piece.lyric.trim()) ? ' is-chord-only' : ''}`}>
          {row.pieces.map((piece, pieceIndex) => (
            <span key={pieceIndex} className="chord-sheet__piece">
              {showChords && (
                <span className={`chord-sheet__chord${piece.chord ? '' : ' is-empty'}`}>
                  {piece.chord && fromKey && toKey ? transposeChordName(piece.chord, fromKey, toKey) : piece.chord || '\u00a0'}
                </span>
              )}
              <span className="chord-sheet__lyric">{piece.lyric || '\u00a0'}</span>
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}
