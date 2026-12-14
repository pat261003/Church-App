import { useEffect, useState } from 'react';

export default function PaletteToggle() {
  const [isDark, setIsDark] = useState(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem('site-theme'); } catch { /* storage may be blocked */ }
    if (saved === 'dark') return true;
    if (saved === 'light' || saved === 'rose' || saved === 'default') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    const theme = isDark ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('site-theme', theme); } catch { /* storage may be blocked */ }
    document.documentElement.style.colorScheme = theme;
  }, [isDark]);

  return (
    <button
      type="button"
      onClick={() => setIsDark(prev => !prev)}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to night mode'}
      aria-pressed={isDark}
      title={isDark ? 'Switch to light mode' : 'Switch to night mode'}
      className="theme-toggle"
    >
      {isDark ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path strokeLinecap="round" d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M20.8 15.2A8.5 8.5 0 0 1 8.8 3.2 8.5 8.5 0 1 0 20.8 15.2Z" /></svg>
      )}
    </button>
  );
}
