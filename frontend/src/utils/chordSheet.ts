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

function snapToWordStart(line: string, rawPosition: number) {
  const position = Math.max(0, Math.min(rawPosition, line.length));
  if (position === line.length) return position;

  if (/\s/.test(line[position])) {
    const nextWord = line.slice(position).search(/\S/);
    return nextWord < 0 ? line.length : position + nextWord;
  }

  let wordStart = position;
  while (wordStart > 0 && !/\s/.test(line[wordStart - 1])) wordStart--;
  return wordStart;
}

function getLegacyAnchors(chordLine: string, lyricLine: string) {
  const matches = [...chordLine.matchAll(/\S+/g)];
  const anchors: Array<{ chord: string; position: number }> = [];

  for (const match of matches) {
    const position = snapToWordStart(lyricLine, match.index ?? 0);
    const previous = anchors[anchors.length - 1];
    if (previous?.position === position) previous.chord = match[0];
    else anchors.push({ chord: match[0], position });
  }

  return anchors;
}

function parseLegacyPair(chordLine: string, lyricLine: string): ChordPiece[] {
  const anchors = getLegacyAnchors(chordLine, lyricLine);
  if (anchors.length === 0) return [{ chord: '', lyric: lyricLine }];

  const pieces: ChordPiece[] = [];
  const firstPosition = anchors[0].position;
  if (firstPosition > 0) pieces.push({ chord: '', lyric: lyricLine.slice(0, firstPosition) });

  anchors.forEach((anchor, index) => {
    const end = anchors[index + 1]?.position ?? lyricLine.length;
    pieces.push({ chord: anchor.chord, lyric: lyricLine.slice(anchor.position, Math.max(anchor.position, end)) });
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
      const anchors = getLegacyAnchors(chordLine, lyricLine).reverse();
      for (const anchor of anchors) {
        converted = `${converted.slice(0, anchor.position)}[${anchor.chord}]${converted.slice(anchor.position)}`;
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
