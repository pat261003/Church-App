import { isChordLine, transposeLyrics } from './transpose';

export interface ChordPiece {
  chord: string;
  lyric: string;
}

export interface ChordSheetRow {
  pieces: ChordPiece[];
  blank: boolean;
}

function isChordName(value: string) {
  return /^[A-G](?:#|b)?(?:maj|min|m|dim|aug|sus|add|M)?[0-9]*(?:sus[0-9]*)?(?:add[0-9]*)?(?:[#b][0-9]+)*(?:\/[A-G](?:#|b)?)?$/.test(value);
}

function parseInlineLine(line: string): ChordPiece[] {
  const matches = [...line.matchAll(/\[([^\]]+)\]/g)];
  if (matches.length === 0 || matches.some(match => !isChordName(match[1]))) {
    return [{ chord: '', lyric: line }];
  }

  const pieces: ChordPiece[] = [];
  let cursor = 0;
  let chord = '';
  for (const match of matches) {
    const position = match.index ?? 0;
    const before = line.slice(cursor, position);
    if (before || !chord) pieces.push({ chord, lyric: before });
    chord = match[1];
    cursor = position + match[0].length;
  }
  pieces.push({ chord, lyric: line.slice(cursor) });
  return pieces;
}

function parseLegacyPair(chordLine: string, lyricLine: string): ChordPiece[] {
  const matches = [...chordLine.matchAll(/\S+/g)];
  if (matches.length === 0) return [{ chord: '', lyric: lyricLine }];

  const pieces: ChordPiece[] = [];
  const firstPosition = matches[0].index ?? 0;
  if (firstPosition > 0) pieces.push({ chord: '', lyric: lyricLine.slice(0, firstPosition) });

  matches.forEach((match, index) => {
    const start = Math.min(match.index ?? 0, lyricLine.length);
    const nextPosition = matches[index + 1]?.index;
    const end = nextPosition === undefined ? lyricLine.length : Math.min(nextPosition, lyricLine.length);
    pieces.push({ chord: match[0], lyric: lyricLine.slice(start, Math.max(start, end)) });
  });
  return pieces;
}

export function parseChordSheet(content: string): ChordSheetRow[] {
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const rows: ChordSheetRow[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const next = lines[index + 1];
    if (isChordLine(line) && next !== undefined && !isChordLine(next) && next.trim()) {
      rows.push({ pieces: parseLegacyPair(line, next), blank: false });
      index++;
      continue;
    }
    if (!line.trim()) {
      rows.push({ pieces: [], blank: true });
      continue;
    }
    if (isChordLine(line)) {
      rows.push({ pieces: line.match(/\S+/g)?.map(chord => ({ chord, lyric: '' })) || [], blank: false });
      continue;
    }
    rows.push({ pieces: parseInlineLine(line), blank: false });
  }
  return rows;
}

export function extractChordNames(content: string) {
  return parseChordSheet(content).flatMap(row => row.pieces.map(piece => piece.chord).filter(Boolean));
}

export function transposeChordName(chord: string, fromKey: string, toKey: string) {
  if (!chord || fromKey === toKey) return chord;
  return transposeLyrics(`[${chord}]`, fromKey, toKey).slice(1, -1);
}

export function convertLegacyChordLines(content: string) {
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const result: string[] = [];
  for (let index = 0; index < lines.length; index++) {
    const chordLine = lines[index];
    const lyricLine = lines[index + 1];
    if (isChordLine(chordLine) && lyricLine !== undefined && !isChordLine(lyricLine) && lyricLine.trim()) {
      let converted = lyricLine;
      const tokens = [...chordLine.matchAll(/\S+/g)].reverse();
      for (const token of tokens) {
        const position = Math.min(token.index ?? 0, converted.length);
        converted = `${converted.slice(0, position)}[${token[0]}]${converted.slice(position)}`;
      }
      result.push(converted);
      index++;
    } else {
      result.push(chordLine);
    }
  }
  return result.join('\n');
}

export function getLyricsWithoutChords(content: string) {
  return parseChordSheet(content)
    .map(row => row.pieces.map(piece => piece.lyric).join('').replace(/\s+$/g, ''))
    .join('\n')
    .trim();
}
