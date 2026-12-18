import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { useParams } from 'react-router-dom';
import { fetchLineup } from '../api/lineups';
import { fetchSong } from '../api/songs';
import {
  LineupSongItem,
  ServiceLineup,
  Song,
  SongSection,
} from '../types';
import { formatDatePH } from '../utils/csv';

const SHARP_KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const PRINT_CHORD_COLORS = [
  { id: 'navy', label: 'Navy', value: '#164a9c', outline: '#b8c7df' },
  { id: 'red', label: 'Red', value: '#b42318', outline: '#e7aaa6' },
  { id: 'teal', label: 'Teal', value: '#0f766e', outline: '#9accc6' },
] as const;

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

function transposeSongContent(content: string, fromKey: string, toKey: string) {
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

function renderChordLyrics(content: string) {
  const lines = content.split('\n');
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
        rows.push({
          key: index,
          lyric: lyricLine.lyric,
          chords: [...chordLine, ...lyricLine.chords],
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

  return rows.map(row => {
    if (row.spacer) return <div key={row.key} className="print-lyric-spacer" aria-hidden="true" />;

    let nextOpenColumn = 0;
    const chordAnchors = row.chords.map(anchor => {
      const column = Math.max(anchor.column, nextOpenColumn);
      nextOpenColumn = column + anchor.chord.length + 1;
      return { ...anchor, column };
    });

    return (
      <div key={row.key} className="print-chord-lyric-pair">
        {chordAnchors.length > 0 && (
          <div className="print-chord-row" aria-label={`Chords: ${chordAnchors.map(anchor => anchor.chord).join(', ')}`}>
            {chordAnchors.map((anchor, chordIndex) => (
              <span key={`${anchor.chord}-${chordIndex}`} style={{ left: `${anchor.column * 0.6}em` }}>
                {anchor.chord}
              </span>
            ))}
          </div>
        )}
        {row.lyric ? <div className="print-lyric-row">{row.lyric}</div> : null}
      </div>
    );
  });
}

function getLeaderKey(lineupSong: LineupSongItem, fullSong?: Song) {
  return (
    lineupSong.key_override ||
    lineupSong.current_key ||
    fullSong?.current_key ||
    lineupSong.original_key ||
    fullSong?.original_key ||
    ''
  );
}

function PrintSongLyrics({
  lineupSong,
  fullSong,
}: {
  lineupSong: LineupSongItem;
  fullSong?: Song;
}) {
  const title = fullSong?.title || lineupSong.title || 'Untitled Song';
  const artist = fullSong?.artist || lineupSong.artist;
  const originalKey = fullSong?.original_key || lineupSong.original_key || getLeaderKey(lineupSong, fullSong);
  const leaderKey = getLeaderKey(lineupSong, fullSong);
  const sections = fullSong?.sections || [];

  return (
    <article className="print-song">
      <header className="print-song-heading">
        <div className="print-song-heading__title">
          <h3>{title}</h3>
          {artist && <p>{artist}</p>}
        </div>

        <div className="print-song-heading__key">
          <strong>Key: {leaderKey || '—'}</strong>
          {originalKey && leaderKey && originalKey !== leaderKey && (
            <small>Original: {originalKey}</small>
          )}
        </div>
      </header>

      {lineupSong.notes && <p className="print-song-notes">Notes: {lineupSong.notes}</p>}

      {lineupSong.song_link && (
        <p className="print-song-link">Song reference: {lineupSong.song_link}</p>
      )}

      {sections.length === 0 ? (
        <p className="print-no-lyrics">Lyrics not found for this song.</p>
      ) : (
        sections.map((section: SongSection) => {
          const transposedContent = originalKey && leaderKey
            ? transposeSongContent(section.content, originalKey, leaderKey)
            : section.content;

          return (
            <section key={section.id || section.section_type} className="print-song-section">
              <h4>{section.section_type}</h4>
              <div className="print-song-lines">
                {renderChordLyrics(transposedContent)}
              </div>
            </section>
          );
        })
      )}
    </article>
  );
}

export default function PrintLineup() {
  const { id } = useParams<{ id: string }>();
  const [lineup, setLineup] = useState<ServiceLineup | null>(null);
  const [songsById, setSongsById] = useState<Record<string, Song>>({});
  const [loading, setLoading] = useState(true);
  const [lyricsSize, setLyricsSize] = useState(9);
  const [chordColorId, setChordColorId] = useState<(typeof PRINT_CHORD_COLORS)[number]['id']>('navy');

  useEffect(() => {
    if (!id) return;

    async function loadLineupAndSongs() {
      try {
        const lineupData = await fetchLineup(id!);
        setLineup(lineupData);

        const songIds = Array.from(
          new Set(
            lineupData.sections.flatMap(section =>
              section.songs
                .map(song => song.song_id)
                .filter(Boolean)
            )
          )
        );

        const songResults = await Promise.all(
          songIds.map(async songId => {
            try {
              return await fetchSong(songId);
            } catch {
              return null;
            }
          })
        );

        const nextSongsById: Record<string, Song> = {};

        songResults.forEach(song => {
          if (song) {
            nextSongsById[song.id] = song;
          }
        });

        setSongsById(nextSongsById);
      } finally {
        setLoading(false);
      }
    }

    loadLineupAndSongs();
  }, [id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <p>Preparing lineup with lyrics and chords...</p>
      </div>
    );
  }

  if (!lineup) {
    return <p className="text-center py-12">Lineup not found.</p>;
  }

  const selectedChordColor = PRINT_CHORD_COLORS.find(color => color.id === chordColorId) || PRINT_CHORD_COLORS[0];
  const previewStyle = {
    '--print-lyrics-size': `${lyricsSize}pt`,
    '--print-chord-color': selectedChordColor.value,
    '--print-chord-outline': selectedChordColor.outline,
  } as CSSProperties;

  return (
    <main className="print-lineup-root" style={previewStyle}>
      <div className="no-print print-preview-controls" aria-label="Print preview controls">
        <div className="print-preview-size" role="group" aria-label="Lyrics and chord text size">
          <span className="print-preview-control-label">Text size</span>
          <button
            type="button"
            className="print-preview-size__button"
            aria-label="Decrease printed lyrics size"
            disabled={lyricsSize <= 7}
            onClick={() => setLyricsSize(size => Math.max(7, size - 1))}
          >A−</button>
          <output className="print-preview-size__value" aria-live="polite">{lyricsSize} pt</output>
          <button
            type="button"
            className="print-preview-size__button"
            aria-label="Increase printed lyrics size"
            disabled={lyricsSize >= 14}
            onClick={() => setLyricsSize(size => Math.min(14, size + 1))}
          >A+</button>
        </div>
        <div className="print-preview-colors" role="group" aria-label="Chord color">
          <span className="print-preview-control-label">Chord color</span>
          {PRINT_CHORD_COLORS.map(color => (
            <button
              key={color.id}
              type="button"
              className={`print-preview-color${chordColorId === color.id ? ' is-selected' : ''}`}
              aria-pressed={chordColorId === color.id}
              onClick={() => setChordColorId(color.id)}
            >
              <span aria-hidden="true" style={{ backgroundColor: color.value }} />
              {color.label}
            </button>
          ))}
        </div>
      </div>
      <section className="print-lineup-cover">
        <header className="print-lineup-cover__header">
          <img src="/logo.jpg" alt="Full Gospel Faith Temple logo" />
          <div className="print-lineup-cover__identity">
            <p className="print-lineup-cover__eyebrow">Full Gospel Faith Temple Inc.</p>
            <h1>FGFT Song Lineup</h1>
            <h2>{lineup.title || 'Sunday Worship Service'}</h2>
            <p>{formatDatePH(lineup.service_date)}</p>
            <p>Song Leader: {lineup.song_leader || '—'}</p>
          </div>
        </header>

        {lineup.notes && <p className="print-lineup-cover__notes">{lineup.notes}</p>}

        <h2 className="print-lineup-cover__summary-heading">Song Summary</h2>
        <div className="print-lineup-summary-grid">
          {lineup.sections.map(section => (
            <section key={section.id || section.section_name} className="print-lineup-summary-section">
              <h3>{section.section_name}</h3>
              {section.songs.length === 0 ? (
                <p className="print-lineup-summary-empty">No songs listed</p>
              ) : (
                <ol>
                  {section.songs.map(song => {
                    const fullSong = songsById[song.song_id];
                    const leaderKey = getLeaderKey(song, fullSong);

                    return (
                      <li key={song.id || song.song_id || song.title}>
                        <span className="print-lineup-summary-song">
                          {fullSong?.title || song.title || 'Untitled Song'}
                        </span>
                        <span className="print-lineup-summary-key">Key {leaderKey || '—'}</span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          ))}
        </div>
      </section>

      <section className="print-lineup-lyrics">
        <h2 className="print-lineup-lyrics__title">Songs and Chords</h2>
        <div className="print-lineup-lyrics__columns">
          {lineup.sections.map(section => (
            <section key={section.id || section.section_name} className="print-lineup-category">
              <h3>{section.section_name}</h3>
              {section.songs.map(song => (
                <PrintSongLyrics
                  key={song.id || song.song_id}
                  lineupSong={song}
                  fullSong={songsById[song.song_id]}
                />
              ))}
            </section>
          ))}
        </div>
      </section>

      <div className="no-print print-lineup-actions">
        <button onClick={() => window.print()} className="btn-primary">
          Print / Save as PDF
        </button>

        <button onClick={() => window.history.back()} className="btn-secondary">
          Back
        </button>
      </div>
    </main>
  );
}
