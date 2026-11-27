import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
/*import PaletteToggle from './PaletteToggle';*/

type IconName = 'home' | 'attendance' | 'dashboard' | 'songs' | 'lineup' | 'schedule' |'wheel';

const links: {
  to: string;
  label: string;
  shortLabel: string;
  icon: IconName;
  quick: boolean;
}[] = [
  { to: '/', label: 'Home', shortLabel: 'Home', icon: 'home', quick: true },
  { to: '/attendance', label: 'Attendance', shortLabel: 'Attend', icon: 'attendance', quick: true },
  { to: '/dashboard', label: 'Dashboard', shortLabel: 'Stats', icon: 'dashboard', quick: false },
  { to: '/songs', label: 'Songs', shortLabel: 'Songs', icon: 'songs', quick: true },
  { to: '/lineups', label: 'Lineup', shortLabel: 'Lineup', icon: 'lineup', quick: true },
  { to: '/schedules', label: 'Schedule', shortLabel: 'Sched', icon: 'schedule', quick: true },
  { to: '/wheel', label: 'Wheel', shortLabel: 'Wheel', icon: 'wheel', quick: false },
];

function NavIcon({ name, active }: { name: IconName; active: boolean }) {
  const className = `w-5 h-5 ${active ? 'text-white' : 'text-gray-500'}`;

  if (name === 'home') {
    return (
      <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M3 12l9-9 9 9M5 10v10h14V10M9 20v-6h6v6"
        />
      </svg>
    );
  }

  if (name === 'attendance') {
    return (
      <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M17 20h5v-2a4 4 0 00-4-4h-1M9 20H4v-2a4 4 0 014-4h1M12 12a4 4 0 100-8 4 4 0 000 8z"
        />
      </svg>
    );
  }

  if (name === 'dashboard') {
    return (
      <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M4 19V5m0 14h16M8 17v-6m4 6V7m4 10v-3"
        />
      </svg>
    );
  }

  if (name === 'songs') {
    return (
      <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2z"
        />
      </svg>
    );
  }

  if (name === 'schedule') {
    return (
      <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M8 7V3m8 4V3M4 11h16M5 5h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2zm3 10h.01M12 15h.01M16 15h.01"
        />
      </svg>
    );
  }

  if (name === 'wheel') {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M12 3v3m0 12v3m9-9h-3M6 12H3m15.364-6.364l-2.121 2.121M7.757 16.243l-2.121 2.121m12.728 0l-2.121-2.121M7.757 7.757L5.636 5.636M12 8a4 4 0 100 8 4 4 0 000-8z"
      />
    </svg>
  );
}

  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d="M9 5h10M9 9h10M9 13h10M5 5h.01M5 9h.01M5 13h.01M4 19h16"
      />
    </svg>
  );
}

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();
  const quickLinks = links.filter(link => link.quick);
  const isActive = (to: string) => to === '/' ? pathname === '/' : pathname.startsWith(to);
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); toggle.current?.focus(); }
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);
  return <>
    <header className="app-header no-print">
      <div className="app-header-inner">
        <Link to="/" className="brand flex items-center gap-3 min-w-0" onClick={() => setOpen(false)}>
          <img src="/logo.jpg" alt="" width={40} height={40} className="h-10 w-10 rounded-full object-cover shrink-0" />
          <div className="min-w-0"><span className="block font-bold text-sm sm:text-base text-white">FGFT Church App</span><span className="block text-xs text-white/80">Attendance · Worship · Service</span></div>
        </Link>
        <nav className="desktop-links" aria-label="Main navigation">
          {links.map(link => <Link key={link.to} to={link.to} className="nav-link" aria-current={isActive(link.to) ? 'page' : undefined}>{link.label}</Link>)}
        </nav>
        <button ref={toggle} type="button" className="mobile-toggle rounded-lg p-2 text-white hover:bg-white/10" onClick={() => setOpen(value => !value)} aria-expanded={open} aria-controls="mobile-menu" aria-label={open ? 'Close menu' : 'Open menu'}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d={open ? 'M6 6l12 12M6 18L18 6' : 'M4 6h16M4 12h16M4 18h16'} /></svg>
        </button>
      </div>
      {open && <nav id="mobile-menu" className="mobile-menu" aria-label="All sections"><div className="grid grid-cols-2 gap-2">
        {links.map(link => <Link key={link.to} to={link.to} onClick={() => setOpen(false)} className="nav-link" aria-current={isActive(link.to) ? 'page' : undefined}>{link.label}</Link>)}
      </div></nav>}
    </header>
    <nav className="mobile-nav no-print" aria-label="Quick navigation"><div className="mobile-nav-grid">
      {quickLinks.map(link => <Link key={link.to} to={link.to} className="mobile-nav-link" onClick={() => setOpen(false)} aria-label={link.label} aria-current={isActive(link.to) ? 'page' : undefined}>
        <NavIcon name={link.icon} active={isActive(link.to)} /><span>{link.shortLabel}</span>
      </Link>)}
    </div></nav>
  </>;
}
