import { parseChordSheet, splitAnchoredLyric, stackChordAnchors, transposeChordName } from './chordSheet';

export function renderChordLyrics(content: string, maxChars: number, fromKey?: string, toKey?: string) {
  return parseChordSheet(content).flatMap((row, rowIndex) => {
    if (row.blank) return [<div key={rowIndex} className="print-lyric-spacer" aria-hidden="true" />];

    let column = 0;
    let lyric = '';
    const anchors: Array<{ chord: string; column: number }> = [];
    row.pieces.forEach(piece => {
      if (piece.chord) {
        anchors.push({
          chord: fromKey && toKey ? transposeChordName(piece.chord, fromKey, toKey) : piece.chord,
          column,
        });
      }
      lyric += piece.lyric;
      column += piece.lyric.length;
    });

    const orderedChords = anchors.slice().sort((left, right) => left.column - right.column);
    const visualRows = splitAnchoredLyric(lyric, orderedChords, maxChars);

    return visualRows.map((visualRow, visualIndex) => {
      const chordOnlyRow = visualRow.chords.length > 0 && !visualRow.lyric.trim();
      const chordRows = chordOnlyRow
        ? [stackChordAnchors(visualRow.chords).flat()]
        : stackChordAnchors(visualRow.chords);

      return (
        <div key={`${rowIndex}-${visualIndex}`} className={`print-chord-lyric-pair${chordOnlyRow ? ' is-chord-only' : ''}`}>
          {chordRows.map((chords, chordRowIndex) => (
            <div
              key={`${rowIndex}-${visualIndex}-chords-${chordRowIndex}`}
              className={`print-chord-row${chordOnlyRow ? ' print-chord-row--standalone' : ''}`}
              aria-label={`Chords: ${chords.map(anchor => anchor.chord).join(', ')}`}
            >
              {chords.map((anchor, chordIndex) => (
                <span key={`${anchor.chord}-${chordIndex}`} style={chordOnlyRow ? undefined : { left: `${anchor.displayColumn}ch` }}>
                  <span className="print-chord-label">{anchor.chord}</span>
                </span>
              ))}
            </div>
          ))}
          {visualRow.lyric ? <div className="print-lyric-row">{visualRow.lyric}</div> : null}
        </div>
      );
    });
  });
}
