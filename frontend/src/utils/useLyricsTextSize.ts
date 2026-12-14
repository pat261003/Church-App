import { useState } from 'react';

export const LYRICS_TEXT_SIZES = [12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40];
const STORAGE_KEY = 'fgft-lyrics-text-size';

function readSavedSize() {
  try {
    const saved = Number(localStorage.getItem(STORAGE_KEY));
    return LYRICS_TEXT_SIZES.includes(saved) ? saved : 18;
  } catch {
    return 18;
  }
}

export default function useLyricsTextSize() {
  const [size, setSize] = useState(readSavedSize);

  function changeSize(nextSize: number) {
    if (!LYRICS_TEXT_SIZES.includes(nextSize)) return;
    setSize(nextSize);
    try {
      localStorage.setItem(STORAGE_KEY, String(nextSize));
    } catch {
      // Keep the current setting for this page if storage is unavailable.
    }
  }

  return [size, changeSize] as const;
}
