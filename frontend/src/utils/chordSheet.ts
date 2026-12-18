import { isChordLine, transposeLyrics } from './transpose';

export interface ChordPiece {
  chord: string;
  lyric: string;
}

export interface ChordSheetRow {
  pieces: ChordPiece[];
  blank: boolean;
}

export type ChordAnchor = { chord: string; column: number };
export type PositionedChordAnchor = ChordAnchor & { displayColumn: number };
export type AnchoredLyricChunk = { lyric: string; chords: ChordAnchor[] };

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
    // Keep an empty-lyric piece too when chords share an anchor, so no chord
    // disappears from pasted or converted legacy notation.
    pieces.push({ chord, lyric: before });
    chord = match[1];
    cursor = position + match[0].length;
  }
  pieces.push({ chord, lyric: line.slice(cursor) });
  return pieces;
}

function getLegacyAnchors(chordLine: string, lyricLine: string) {
  const matches = [...chordLine.matchAll(/\S+/g)];
  const anchors: Array<{ chord: string; position: number }> = [];

  for (const match of matches) {
    // The chord line's character column is the source of truth. Snapping to
    // the start of a word shifts chords that intentionally land mid-word.
    const position = Math.max(0, Math.min(match.index ?? 0, lyricLine.length));
    const previous = anchors[anchors.length - 1];
    if (previous?.position === position && previous.chord === match[0]) continue;
    // Keep multiple chords at one lyric anchor. The renderer can stack them
    // without silently dropping a chord from the saved chart.
    anchors.push({ chord: match[0], position });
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
  const lines = content.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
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

export function stackChordAnchors(anchors: ChordAnchor[]) {
  const rows: PositionedChordAnchor[][] = [];
  const rowEnds: number[] = [];
  const lastAnchors: PositionedChordAnchor[] = [];
  const seen = new Set<string>();

  anchors.forEach(anchor => {
    const duplicateKey = `${anchor.column}\u0000${anchor.chord}`;
    if (seen.has(duplicateKey)) return;
    seen.add(duplicateKey);

    // Reserve the visible outline width plus a small gap. If two short labels
    // nearly touch, move the later chip by a fraction of a lyric column;
    // larger collisions go on a separate row.
    const labelWidth = Math.max(1.35, anchor.chord.length * 0.62 + 0.73);
    const labelGap = 0.18;
    let displayColumn = anchor.column;
    let rowIndex = rowEnds.findIndex((end, index) => {
      const previousAnchor = lastAnchors[index];
      const requiredNudge = end + labelGap - anchor.column;
      return Boolean(previousAnchor && anchor.column > previousAnchor.column && requiredNudge > 0 && requiredNudge <= 0.65);
    });
    if (rowIndex >= 0) displayColumn = rowEnds[rowIndex] + labelGap;
    else {
      rowIndex = rowEnds.findIndex(end => end + labelGap <= anchor.column);
      if (rowIndex < 0) rowIndex = rows.length;
    }
    if (!rows[rowIndex]) rows.push([]);
    const positionedAnchor = { ...anchor, displayColumn };
    rows[rowIndex].push(positionedAnchor);
    rowEnds[rowIndex] = displayColumn + labelWidth;
    lastAnchors[rowIndex] = positionedAnchor;
  });

  return rows;
}

export function splitAnchoredLyric(lyric: string, anchors: ChordAnchor[], maxChars: number): AnchoredLyricChunk[] {
  if (!lyric.length) return [{ lyric, chords: anchors }];

  const width = Math.max(12, maxChars);
  const finalChordEnd = anchors.reduce((end, anchor) => Math.max(end, anchor.column + anchor.chord.length), lyric.length);
  const alignedLyric = lyric.padEnd(finalChordEnd, ' ');
  const pieces: AnchoredLyricChunk[] = [];
  let start = 0;

  while (start < alignedLyric.length) {
    let end = Math.min(alignedLyric.length, start + width);
    if (end < alignedLyric.length) {
      const wordBreak = lyric.lastIndexOf(' ', end - 1);
      if (wordBreak > start + Math.floor(width * 0.6)) end = wordBreak + 1;
    }

    // Keep a complete chord label above its anchor when a line is wrapped.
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
