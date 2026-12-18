import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { parseChordSheet, splitAnchoredLyric, stackChordAnchors, transposeChordName } from '../utils/chordSheet';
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
  const sheetRef = useRef<HTMLDivElement>(null);
  const [lineWidth, setLineWidth] = useState(64);
  const rows = useMemo(() => parseChordSheet(content), [content]);

  useLayoutEffect(() => {
    if (!showChords) return;
    const element = sheetRef.current;
    if (!element) return;

    const measure = () => {
      const style = window.getComputedStyle(element);
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      if (context) context.font = `${style.fontSize} ${style.fontFamily}`;
      const characterWidth = context?.measureText('0').width || parseFloat(style.fontSize) * 0.6;
      const nextWidth = Math.max(12, Math.floor(element.clientWidth / characterWidth));
      setLineWidth(current => current === nextWidth ? current : nextWidth);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [showChords, className]);

  return (
    <div
      ref={sheetRef}
      className={`chord-sheet${showChords ? ' has-chords' : ''} ${className}`}
      data-chord-color={chordColor}
    >
      {rows.map((row, rowIndex) => {
        if (row.blank) return <div key={rowIndex} className="chord-sheet__blank" aria-hidden="true">&nbsp;</div>;

        const lyric = row.pieces.map(piece => piece.lyric).join('');
        if (!showChords) {
          return <div key={rowIndex} className="chord-sheet__plain-line">{lyric || '\u00a0'}</div>;
        }

        const anchors: Array<{ chord: string; column: number }> = [];
        let column = 0;
        row.pieces.forEach(piece => {
          if (piece.chord) {
            anchors.push({
              chord: fromKey && toKey ? transposeChordName(piece.chord, fromKey, toKey) : piece.chord,
              column,
            });
          }
          column += piece.lyric.length;
        });

        const chordOnly = !lyric.trim() && anchors.length > 0;
        if (chordOnly) {
          const uniqueChords = stackChordAnchors(anchors).flat();
          return (
            <div key={rowIndex} className="chord-sheet__chord-only" aria-label={`Chords: ${uniqueChords.map(anchor => anchor.chord).join(', ')}`}>
              {uniqueChords.map((anchor, index) => <span key={`${anchor.chord}-${index}`} className="chord-sheet__chord">{anchor.chord}</span>)}
            </div>
          );
        }

        return splitAnchoredLyric(lyric, anchors, lineWidth).map((chunk, chunkIndex) => {
          const chordRows = stackChordAnchors(chunk.chords);
          return (
            <div key={`${rowIndex}-${chunkIndex}`} className="chord-sheet__anchored-line">
              {chordRows.map((chords, chordRowIndex) => (
                <div key={chordRowIndex} className="chord-sheet__chord-track" aria-label={`Chords: ${chords.map(anchor => anchor.chord).join(', ')}`}>
                  {chords.map((anchor, index) => (
                    <span key={`${anchor.chord}-${index}`} className="chord-sheet__anchor" style={{ left: `${anchor.displayColumn}ch` }}>
                      <span className="chord-sheet__chord">{anchor.chord}</span>
                    </span>
                  ))}
                </div>
              ))}
              {chunk.lyric ? <div className="chord-sheet__lyric-row">{chunk.lyric}</div> : null}
            </div>
          );
        });
      })}
    </div>
  );
}
