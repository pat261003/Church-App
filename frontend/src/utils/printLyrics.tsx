import type { ReactNode } from 'react';

const SHARP_KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

function normalizeToSharp(note: string) {
  const index = FLAT_KEYS.indexOf(note);
  return index !== -1 ? SHARP_KEYS[index] : note;
}

function getSemitones(fromKey: string, toKey: string) {
  const fromSharp = normalizeToSharp(fromKey);
  const toSharp = normalizeToSharp(toKey);

  const fromIndex = SHARP_KEYS.indexOf(fromSharp);
  const toIndex = SHARP_KEYS.indexOf(toSharp);

  if (fromIndex === -1 || toIndex === -1) return 0;

  return ((toIndex - fromIndex) + 12) % 12;
}

function useFlatsForKey(key: string) {
  const flatKeys = ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm'];
  return flatKeys.some(flatKey => key.startsWith(flatKey));
}

function transposeNote(note: string, semitones: number, preferFlat = false): string {
  if (note.includes('/')) {
    const [root, bass] = note.split('/');
    return `${transposeNote(root, semitones, preferFlat)}/${transposeNote(bass, semitones, preferFlat)}`;
  }

  const match = note.match(/^([A-G][b#]?)(.*)$/);
  if (!match) return note;

  const [, root, suffix] = match;
  const sharpRoot = normalizeToSharp(root);
  const index = SHARP_KEYS.indexOf(sharpRoot);

  if (index === -1) return note;

  const newIndex = ((index + semitones) % 12 + 12) % 12;
  const newRoot = preferFlat ? FLAT_KEYS[newIndex] : SHARP_KEYS[newIndex];

  return newRoot + suffix;
}

function isChordToken(token: string) {
  const cleaned = token
    .replace(/[()[\]{}]/g, '')
    .replace(/[|,]/g, '')
    .trim();

  if (!cleaned) return true;
  if (/^N\.?C\.?$/i.test(cleaned)) return true;

  return /^[A-G][b#]?(m|maj|min|dim|aug|sus|add)?[0-9]*(\([^)]+\))?(\/[A-G][b#]?)?$/.test(cleaned);
}

function looksLikeChordLine(line: string) {
  const trimmed = line.trim();

  if (!trimmed) return false;
  if (trimmed.includes('[') && trimmed.includes(']')) return false;

  const tokens = trimmed.split(/\s+/);
  const meaningfulTokens = tokens.filter(token => token.replace(/[|,]/g, '').trim());

  if (meaningfulTokens.length === 0) return false;

  return meaningfulTokens.every(isChordToken);
}

function transposeChordLine(line: string, fromKey: string, toKey: string) {
  if (fromKey === toKey) return line;

  const semitones = getSemitones(fromKey, toKey);
  const preferFlat = useFlatsForKey(toKey);

  return line.replace(
    /([A-G][b#]?(?:m|maj|min|dim|aug|sus|add)?[0-9]*(?:\([^)]+\))?(?:\/[A-G][b#]?)?)/g,
    chord => transposeNote(chord, semitones, preferFlat)
  );
}

function transposeBracketChords(content: string, fromKey: string, toKey: string) {
  if (fromKey === toKey) return content;

  const semitones = getSemitones(fromKey, toKey);
  const preferFlat = useFlatsForKey(toKey);

  return content.replace(/\[([^\]]+)\]/g, (_, chord) => {
    return `[${transposeNote(chord, semitones, preferFlat)}]`;
  });
}

export function transposeSongContent(content: string, fromKey: string, toKey: string) {
  const withBracketChords = transposeBracketChords(content, fromKey, toKey);

  return withBracketChords
    .split('\n')
    .map(line => {
      if (looksLikeChordLine(line)) {
        return transposeChordLine(line, fromKey, toKey);
      }

      return line;
    })
    .join('\n');
}

type PrintChordAnchor = { chord: string; column: number };

function parseBracketChords(line: string) {
  const chords: PrintChordAnchor[] = [];
  let lyric = '';
  let sourcePosition = 0;
  const pattern = /\[([^\]]+)\]/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(line)) !== null) {
    lyric += line.slice(sourcePosition, match.index);
    chords.push({ chord: match[1].trim(), column: lyric.length });
    sourcePosition = pattern.lastIndex;
  }

  lyric += line.slice(sourcePosition);
  return { lyric, chords };
}

function parseChordLine(line: string) {
  const chords: PrintChordAnchor[] = [];
  const pattern = /\S+/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(line)) !== null) {
    const chord = match[0].replace(/[|,]/g, '').trim();
    if (chord && isChordToken(chord)) chords.push({ chord, column: match.index });
  }

  return chords;
}

function stackOverlappingChords(anchors: PrintChordAnchor[]) {
  const rows: PrintChordAnchor[][] = [];
  const rowEnds: number[] = [];

  anchors.forEach(anchor => {
    const freeRow = rowEnds.findIndex(end => end + 1 <= anchor.column);
    const rowIndex = freeRow < 0 ? rows.length : freeRow;
    if (!rows[rowIndex]) rows.push([]);
    rows[rowIndex].push(anchor);
    rowEnds[rowIndex] = anchor.column + anchor.chord.length;
  });

  return rows;
}

function splitAnchoredLyric(lyric: string, anchors: PrintChordAnchor[], maxChars: number) {
  if (!lyric.length) return [{ lyric, chords: anchors }];

  const width = Math.max(12, maxChars);
  const finalChordEnd = anchors.reduce((end, anchor) => Math.max(end, anchor.column + anchor.chord.length), lyric.length);
  const alignedLyric = lyric.padEnd(finalChordEnd, ' ');
  const pieces: Array<{ lyric: string; chords: PrintChordAnchor[] }> = [];
  let start = 0;

  while (start < alignedLyric.length) {
    let end = Math.min(alignedLyric.length, start + width);
    if (end < alignedLyric.length) {
      const wordBreak = lyric.lastIndexOf(' ', end - 1);
      if (wordBreak > start + Math.floor(width * 0.6)) end = wordBreak + 1;
    }

    // Keep each chord label wholly above the lyric characters it belongs to.
    let crossingChord = anchors.find(anchor => anchor.column < end && anchor.column + anchor.chord.length > end);
    while (crossingChord && crossingChord.column > start) {
      end = crossingChord.column;
      crossingChord = anchors.find(anchor => anchor.column < end && anchor.column + anchor.chord.length > end);
    }
    if (end <= start) end = Math.min(alignedLyric.length, start + width);

    pieces.push({
      lyric: alignedLyric.slice(start, end),
      chords: anchors
        .filter(anchor => anchor.column >= start && anchor.column < end)
        .map(anchor => ({ ...anchor, column: anchor.column - start })),
    });
    start = end;
  }

  return pieces;
}

export function renderChordLyrics(content: string, maxChars: number) {
  const lines = content.replace(/\r/g, '').replace(/\t/g, '    ').split('\n');
  const rows: Array<{ key: number; lyric: string; chords: PrintChordAnchor[]; spacer?: boolean }> = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];

    if (!line.trim()) {
      rows.push({ key: index, lyric: '', chords: [], spacer: true });
      continue;
    }

    if (looksLikeChordLine(line)) {
      const nextLine = lines[index + 1];
      const chordLine = parseChordLine(line);

      if (nextLine?.trim() && !looksLikeChordLine(nextLine)) {
        const lyricLine = parseBracketChords(nextLine);
        const mergedChords = [...chordLine, ...lyricLine.chords]
          .sort((left, right) => left.column - right.column)
          .filter((anchor, chordIndex, anchors) => {
            const previous = anchors[chordIndex - 1];
            return !previous || previous.column !== anchor.column || previous.chord !== anchor.chord;
          });
        rows.push({
          key: index,
          lyric: lyricLine.lyric,
          chords: mergedChords,
        });
        index += 1;
      } else {
        rows.push({ key: index, lyric: '', chords: chordLine });
      }
      continue;
    }

    const row = parseBracketChords(line);
    rows.push({ key: index, lyric: row.lyric, chords: row.chords });
  }

  return rows.flatMap(row => {
    if (row.spacer) return [<div key={row.key} className="print-lyric-spacer" aria-hidden="true" />];

    const orderedChords = row.chords.slice().sort((left, right) => left.column - right.column);
    const visualRows = splitAnchoredLyric(row.lyric, orderedChords, maxChars);

    return visualRows.map((visualRow, visualIndex) => {
      const chordOnlyRow = visualRow.chords.length > 0 && !visualRow.lyric;
      const chordRows = chordOnlyRow ? [visualRow.chords] : stackOverlappingChords(visualRow.chords);

      return (
        <div key={`${row.key}-${visualIndex}`} className={`print-chord-lyric-pair${chordOnlyRow ? ' is-chord-only' : ''}`}>
          {chordRows.map((anchors, rowIndex) => (
            <div
              key={`${row.key}-${visualIndex}-chords-${rowIndex}`}
              className={`print-chord-row${chordOnlyRow ? ' print-chord-row--standalone' : ''}`}
              aria-label={`Chords: ${anchors.map(anchor => anchor.chord).join(', ')}`}
            >
              {anchors.map((anchor, chordIndex) => (
                <span key={`${anchor.chord}-${chordIndex}`} style={chordOnlyRow ? undefined : { left: `${anchor.column}ch` }}>
                  {anchor.chord}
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

