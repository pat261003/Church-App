import { useState } from 'react';

export type ChordColor = 'original' | 'sky' | 'rose';

const STORAGE_KEY = 'fgft-lyrics-chord-color';
const CHORD_COLORS: ChordColor[] = ['original', 'sky', 'rose'];

function readSavedColor(): ChordColor {
  try {
    const saved = localStorage.getItem(STORAGE_KEY) as ChordColor | null;
    return saved && CHORD_COLORS.includes(saved) ? saved : 'original';
  } catch {
    return 'original';
  }
}

export default function useChordColor() {
  const [color, setColor] = useState<ChordColor>(readSavedColor);

  function changeColor(nextColor: ChordColor) {
    if (!CHORD_COLORS.includes(nextColor)) return;
    setColor(nextColor);
    try {
      localStorage.setItem(STORAGE_KEY, nextColor);
    } catch {
      // Keep the current choice for this page if storage is unavailable.
    }
  }

  return [color, changeColor] as const;
}
