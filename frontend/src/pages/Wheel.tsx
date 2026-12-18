import { useEffect, useRef, useState, type CSSProperties } from 'react';
import toast from 'react-hot-toast';
import { fetchAttendance } from '../api/attendance';

type WheelResult = {
  id: string;
  value: string;
  source: string;
  created_at: string;
};

type WheelData = {
  id: string;
  title: string;
  entryText: string;
  attendanceDate: string;
  sourceLabel: string;
  removeWinner: boolean;
  raceDurationSeconds: number;
  spinning: boolean;
  rotation: number;
  winner: string;
  previewWinner: string;
  results: WheelResult[];
  mode: 'wheel' | 'race';
};

type FullscreenTarget = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => void;
};

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  msFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
  msExitFullscreen?: () => void;
};

function getFullscreenElement() {
  const doc = document as FullscreenDocument;

  return (
    document.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.msFullscreenElement ||
    null
  );
}

async function requestPageFullscreen(element: HTMLElement) {
  const target = element as FullscreenTarget;

  if (target.requestFullscreen) {
    await target.requestFullscreen();
    return;
  }

  if (target.webkitRequestFullscreen) {
    await target.webkitRequestFullscreen();
    return;
  }

  if (target.msRequestFullscreen) {
    target.msRequestFullscreen();
    return;
  }

  throw new Error('Fullscreen is not supported');
}

async function exitPageFullscreen() {
  const doc = document as FullscreenDocument;

  if (document.exitFullscreen) {
    await document.exitFullscreen();
    return;
  }

  if (doc.webkitExitFullscreen) {
    await doc.webkitExitFullscreen();
    return;
  }

  if (doc.msExitFullscreen) {
    doc.msExitFullscreen();
    return;
  }

  throw new Error('Fullscreen is not supported');
}

const WHEEL_COLORS = [
  '#0B1957',
  '#FA9EBC',
  '#FFDBD1',
  '#5B7FA6',
  '#F8F3EA',
  '#7C3AED',
  '#F59E0B',
  '#10B981',
  '#EF4444',
  '#3B82F6',
];

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function getTodayDate() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function parseEntries(text: string) {
  return text
    .split(/[\n,]+/)
    .map(item => item.trim())
    .filter(Boolean);
}

function removeOneEntryFromText(text: string, value: string) {
  const current = parseEntries(text);
  let removed = false;

  const next = current.filter(item => {
    if (!removed && item === value) {
      removed = true;
      return false;
    }

    return true;
  });

  return next.join('\n');
}

function formatDateTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getResultTimestamp(result: WheelResult) {
  const date = new Date(result.created_at);
  const time = date.getTime();

  if (Number.isNaN(time)) return 0;

  return time;
}

function getRankedResults(results: WheelResult[]) {
  return [...results].sort(
    (a, b) => getResultTimestamp(a) - getResultTimestamp(b)
  );
}

function polarToCartesian(centerX: number, centerY: number, radius: number, angleInDegrees: number) {
  const angleInRadians = (angleInDegrees - 90) * Math.PI / 180;

  return {
    x: centerX + radius * Math.cos(angleInRadians),
    y: centerY + radius * Math.sin(angleInRadians),
  };
}

function describeSlice(startAngle: number, endAngle: number) {
  const centerX = 160;
  const centerY = 160;
  const radius = 150;

  const start = polarToCartesian(centerX, centerY, radius, endAngle);
  const end = polarToCartesian(centerX, centerY, radius, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';

  return [
    `M ${centerX} ${centerY}`,
    `L ${start.x} ${start.y}`,
    `A ${radius} ${radius} 0 ${largeArcFlag} 0 ${end.x} ${end.y}`,
    'Z',
  ].join(' ');
}

function getShortLabel(value: string) {
  if (value.length <= 14) return value;
  return `${value.slice(0, 13)}…`;
}

function getTextColor(color: string) {
  const lightColors = ['#FFDBD1', '#F8F3EA'];
  return lightColors.includes(color) ? '#0B1957' : '#FFFFFF';
}

function getWheelFontSize(count: number) {
  if (count <= 6) return '12';
  if (count <= 10) return '10';
  if (count <= 16) return '8.5';
  if (count <= 24) return '7';
  if (count <= 40) return '5.8';
  return '5';
}

function getWheelLabelRadius(count: number) {
  if (count <= 6) return 86;
  if (count <= 12) return 96;
  if (count <= 24) return 106;
  return 114;
}

function getWheelTextRotation(angle: number) {
  let rotation = angle - 90;

  if (angle > 180) {
    rotation += 180;
  }

  return rotation;
}

function getPreviewCandidates(entries: string[], chosenIndex: number, chosenValue: string) {
  const maxPossible = Math.max(entries.length - 1, 0);

  if (maxPossible === 0) return [];

  const desiredCount = Math.min(
    maxPossible,
    3 + Math.floor(Math.random() * 3)
  );

  const candidates: string[] = [];

  for (let offset = desiredCount; offset >= 1; offset--) {
    const index = (chosenIndex - offset + entries.length) % entries.length;
    const value = entries[index];

    if (value !== chosenValue && !candidates.includes(value)) {
      candidates.push(value);
    }
  }

  if (candidates.length < desiredCount) {
    entries.forEach(value => {
      if (
        value !== chosenValue &&
        !candidates.includes(value) &&
        candidates.length < desiredCount
      ) {
        candidates.push(value);
      }
    });
  }

  return candidates;
}

function createWheel(index: number, overrides?: Partial<WheelData>): WheelData {
  return {
    id: createId('wheel'),
    title: `Wheel ${index}`,
    entryText: '',
    attendanceDate: getTodayDate(),
    sourceLabel: 'Manual',
    removeWinner: false,
    raceDurationSeconds: 10,
    spinning: false,
    rotation: 0,
    winner: '',
    previewWinner: '',
    results: [],
    mode: 'wheel',
    ...overrides,
  };
}

function getInitialWheels(): WheelData[] {
  try {
    const saved = localStorage.getItem('wheel-list');

    if (saved) {
      const parsed = JSON.parse(saved);

      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((wheel, index) => ({
          ...createWheel(index + 1),
          ...wheel,
          title: wheel.title || `Wheel ${index + 1}`,
          attendanceDate: wheel.attendanceDate || getTodayDate(),
          sourceLabel: wheel.sourceLabel || 'Manual',
          removeWinner: Boolean(wheel.removeWinner),
          raceDurationSeconds: [5, 10, 15, 30, 60].includes(Number(wheel.raceDurationSeconds)) ? Number(wheel.raceDurationSeconds) : 10,
          spinning: false,
          previewWinner: '',
          results: Array.isArray(wheel.results) ? wheel.results : [],
          mode: wheel.mode === 'race' ? 'race' : 'wheel',
        }));
      }
    }
  } catch {
    // Ignore bad saved data and use fallback below.
  }

  let oldResults: WheelResult[] = [];

  try {
    oldResults = JSON.parse(localStorage.getItem('wheel-results') || '[]');
  } catch {
    oldResults = [];
  }

  return [
    createWheel(1, {
      title: 'Wheel 1',
      entryText: localStorage.getItem('wheel-entry-text') || '',
      attendanceDate: localStorage.getItem('wheel-attendance-date') || getTodayDate(),
      sourceLabel: localStorage.getItem('wheel-source-label') || 'Manual',
      removeWinner: localStorage.getItem('wheel-remove-winner') === 'true',
      results: oldResults,
    }),
  ];
}

function SledIllustration() {
  return (
    <svg className="sled-racer__art" viewBox="0 0 72 54" aria-hidden="true" focusable="false">
      <path d="M5 40h60l-7 7H20c-8 0-13-2-15-7Z" fill="#b42336" />
      <path d="M10 48h47c-3 3-7 4-13 4H22c-6 0-10-1-12-4Z" fill="none" stroke="#7c1d2b" strokeWidth="2.5" strokeLinecap="round" />
      <path d="m45 28 10-8 10 5-4 14H46Z" fill="#b08a48" stroke="#72552e" strokeWidth="1.5" />
      <path d="m49 27 10 11m3-11L51 38" stroke="#d7c08d" strokeWidth="2" />
      <path d="M17 34 12 27h37l10 14H21Z" fill="#e54c4c" stroke="#b42336" strokeWidth="1.5" />
      <path d="M21 30h27" stroke="#ffcf3e" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M27 28c1-8 6-11 13-10l7 12-4 8H29Z" fill="#c3263d" />
      <path d="M30 31h13v5H30Z" fill="#f0c54e" />
      <circle cx="35" cy="16" r="10" fill="#f5c6a5" />
      <path d="M25 13c1-8 15-12 21-3-5-1-9 0-13 3h-8Z" fill="#c3263d" />
      <path d="M24 13h24" stroke="#fff4df" strokeWidth="4" strokeLinecap="round" />
      <circle cx="45.5" cy="5" r="3" fill="#fff4df" />
      <circle cx="31.5" cy="16" r="1" fill="#28344d" />
      <circle cx="38.5" cy="16" r="1" fill="#28344d" />
      <path d="M29 20c2 4 10 4 13 0" fill="none" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" />
      <path d="m26 28-5 4m21-4 5 4" stroke="#f5c6a5" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

type RacerPace = 'slow' | 'middle' | 'fast';
type RacerStunt = 'normal' | 'slowpoke' | 'comeback' | 'slip';

type RaceState = {
  id: number;
  racers: string[];
  order: number[];
  winnerIndex: number;
  paces: RacerPace[];
  stunts: RacerStunt[];
  finishProgress: number[];
  durationMs: number;
  startedAt: number | null;
  phase: 'racing' | 'finished';
};

const RACE_DURATIONS = [5, 10, 15, 30, 60];

function SledRace({
  entries,
  durationSeconds,
  onDurationChange,
  onWinner,
  onRaceRunningChange,
}: {
  entries: string[];
  durationSeconds: number;
  onDurationChange: (duration: number) => void;
  onWinner: (winner: string) => void;
  onRaceRunningChange: (isRunning: boolean) => void;
}) {
  const [race, setRace] = useState<RaceState | null>(null);
  const [winner, setWinner] = useState('');
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [isRaceFullView, setIsRaceFullView] = useState(false);
  const [isCompactViewport, setIsCompactViewport] = useState(() => window.innerWidth < 640);
  const [viewportHeight, setViewportHeight] = useState(() => window.innerHeight);
  const [raceSceneWidth, setRaceSceneWidth] = useState(0);
  const raceSceneRef = useRef<HTMLDivElement | null>(null);
  const raceIdRef = useRef(0);
  const finishedRaceIdRef = useRef<number | null>(null);
  const onWinnerRef = useRef(onWinner);
  onWinnerRef.current = onWinner;
  const onRaceRunningChangeRef = useRef(onRaceRunningChange);
  onRaceRunningChangeRef.current = onRaceRunningChange;

  const finishRaceRef = useRef<(finishedRace: RaceState, winnerIndex: number) => void>(() => undefined);
  finishRaceRef.current = (finishedRace, winnerIndex) => {
    if (finishedRaceIdRef.current === finishedRace.id) return;
    finishedRaceIdRef.current = finishedRace.id;
    const winnerName = finishedRace.racers[winnerIndex];
    setWinner(winnerName);
    setRace(current => current?.id === finishedRace.id
      ? { ...current, winnerIndex, phase: 'finished' }
      : current);
    setRemainingSeconds(0);
    onRaceRunningChangeRef.current(false);
    onWinnerRef.current(winnerName);
  };

  useEffect(() => {
    const handleResize = () => {
      setIsCompactViewport(window.innerWidth < 640);
      setViewportHeight(window.innerHeight);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const scene = raceSceneRef.current;
    if (!scene) return;
    const measureScene = () => setRaceSceneWidth(scene.getBoundingClientRect().width);
    measureScene();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(measureScene);
      observer.observe(scene);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', measureScene);
    return () => window.removeEventListener('resize', measureScene);
  }, [entries.length]);

  useEffect(() => {
    if (!isRaceFullView) return;
    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsRaceFullView(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [isRaceFullView]);

  useEffect(() => () => onRaceRunningChangeRef.current(false), []);

  useEffect(() => {
    if (!race || race.phase !== 'racing') return;
    if (race.startedAt === null) {
      const startFallback = window.setTimeout(() => {
        setRace(current => current?.id === race.id && current.phase === 'racing' && current.startedAt === null
          ? { ...current, startedAt: Date.now() }
          : current);
      }, 120);
      return () => window.clearTimeout(startFallback);
    }

    const finishAt = race.startedAt + race.durationMs;
    const isReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const updateCountdown = () => {
      const timeLeft = Math.max(0, finishAt - Date.now());
      setRemainingSeconds(Math.max(1, Math.ceil(timeLeft / 1000)));
    };
    updateCountdown();
    const countdownInterval = window.setInterval(updateCountdown, 150);
    const finishFallback = window.setTimeout(() => finishRaceRef.current(race, race.winnerIndex),
      Math.max(0, finishAt - Date.now()) + (isReducedMotion ? 0 : 100));
    return () => {
      window.clearInterval(countdownInterval);
      window.clearTimeout(finishFallback);
    };
  }, [race]);

  function startRace() {
    if (entries.length < 2 || race?.phase === 'racing') return;
    const durationMs = durationSeconds * 1000;
    const raceId = ++raceIdRef.current;
    onRaceRunningChangeRef.current(true);
    setWinner('');
    finishedRaceIdRef.current = null;
    const shuffledRacers = entries.map((_, index) => index);
    for (let index = shuffledRacers.length - 1; index > 0; index -= 1) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [shuffledRacers[index], shuffledRacers[randomIndex]] = [shuffledRacers[randomIndex], shuffledRacers[index]];
    }
    const fastCount = Math.min(5, Math.floor(entries.length / 2));
    const slowCount = fastCount;
    const paces: RacerPace[] = entries.map(() => 'middle');
    const stunts: RacerStunt[] = entries.map(() => 'normal');
    shuffledRacers.slice(0, fastCount).forEach(index => { paces[index] = 'fast'; });
    const fastRacers = shuffledRacers.slice(0, fastCount);
    const slowRacers = shuffledRacers.slice(fastCount, fastCount + slowCount);
    slowRacers.forEach(index => { paces[index] = 'slow'; });
    let winnerIndex = fastRacers[0];
    const longRace = durationSeconds >= 15 && entries.length >= 2;

    const comebackWins = longRace && Math.random() < 0.34;
    if (comebackWins) {
      winnerIndex = slowRacers[Math.floor(Math.random() * slowRacers.length)];
      stunts[winnerIndex] = 'comeback';
    }

    const slipCanHappen = longRace && fastRacers.some(index => index !== winnerIndex) && Math.random() < 0.58;
    let slipIndex = -1;
    if (slipCanHappen) {
      const slipCandidates = fastRacers.filter(index => index !== winnerIndex);
      slipIndex = slipCandidates[Math.floor(Math.random() * slipCandidates.length)];
      stunts[slipIndex] = 'slip';
    }

    if (longRace) {
      const verySlowCount = Math.min(
        slowRacers.filter(index => index !== winnerIndex).length,
        Math.max(1, Math.floor(entries.length * 0.08)),
      );
      const slowpokeCandidates = slowRacers.filter(index => index !== winnerIndex);
      slowpokeCandidates.slice(0, verySlowCount).forEach(index => {
        stunts[index] = 'slowpoke';
      });
    }

    const finishProgress = paces.map((pace, index) => {
      if (stunts[index] === 'comeback') return 1;
      if (stunts[index] === 'slip') return 0.84 + Math.random() * 0.12;
      if (stunts[index] === 'slowpoke') return 0.24 + Math.random() * 0.03;
      if (pace === 'fast') return 0.96 + Math.random() * 0.015;
      if (pace === 'middle') return 0.55 + Math.random() * 0.2;
      return 0.3 + Math.random() * 0.04;
    });
    if (!comebackWins) {
      const eligibleFastRacers = fastRacers.filter(index => stunts[index] !== 'slip' && stunts[index] !== 'slowpoke');
      winnerIndex = eligibleFastRacers[Math.floor(Math.random() * eligibleFastRacers.length)];
    }
    setRemainingSeconds(durationSeconds);
    setRace({
      id: raceId,
      racers: [...entries],
      order: shuffledRacers,
      winnerIndex,
      paces,
      stunts,
      finishProgress,
      durationMs,
      startedAt: null,
      phase: 'racing',
    });
  }

  const raceEntries = race?.racers || entries;
  const racerBaseOrder = race?.order || entries.map((_, index) => index);
  const raceFinishPercent = isCompactViewport ? 78 : 88;
  const raceFinishPosition = `${raceFinishPercent}%`;
  const raceSpriteWidth = isCompactViewport ? 90 : 140;
  const measuredSceneWidth = raceSceneWidth || window.innerWidth;
  const racerSafeFinishPercent = Math.max(0, raceFinishPercent - ((raceSpriteWidth + 12) / measuredSceneWidth) * 100);
  const middleOrder = race
    ? race.order.filter(racerIndex => race.paces[racerIndex] === 'middle')
    : racerBaseOrder;
  const slowOrder = race ? race.order.filter(racerIndex => race.paces[racerIndex] === 'slow') : [];
  const fastOrder = race ? race.order.filter(racerIndex => race.paces[racerIndex] === 'fast') : [];
  const racerColumns = isCompactViewport ? 5 : Math.min(6, Math.max(5, Math.ceil(racerBaseOrder.length / 10)));
  const racerUnitHeight = isCompactViewport ? 112 : 140;
  const middleFirstTop = isCompactViewport ? 56 : 62;
  const middleRowPitch = isCompactViewport ? 42 : 66;
  const middleColumnStagger = isCompactViewport ? 4 : 6;
  const middleRows = Math.ceil(middleOrder.length / racerColumns);
  const specialLaneCount = isCompactViewport ? slowOrder.length + fastOrder.length : Math.max(slowOrder.length, fastOrder.length);
  const specialRowPitch = isCompactViewport ? 42 : 18;
  const packedFieldHeight = Math.max(330, middleFirstTop + Math.max(0, middleRows - 1) * middleRowPitch + (racerColumns - 1) * middleColumnStagger + racerUnitHeight + 16);
  const compactSpecialHeight = race && specialLaneCount > 0
    ? 45 + (specialLaneCount - 1) * specialRowPitch + racerUnitHeight + 12
    : 0;
  const desktopRaceSceneHeight = isRaceFullView
    ? viewportHeight
    : race
      ? Math.min(700, Math.max(560, viewportHeight * 0.72))
      : Math.min(620, Math.max(430, viewportHeight * 0.62));
  const raceSceneHeight = isCompactViewport
    ? Math.max(packedFieldHeight, compactSpecialHeight)
    : Math.max(packedFieldHeight, desktopRaceSceneHeight);
  const specialtyLanes = Math.max(slowOrder.length, fastOrder.length);
  const specialtyRowPitch = isCompactViewport
    ? specialRowPitch
    : specialtyLanes > 1
      ? (raceSceneHeight - 58 - racerUnitHeight - 16) / (specialtyLanes - 1)
      : 18;
  const specialtyFirstTop = !isCompactViewport && specialtyLanes <= 1
    ? Math.max(45, (raceSceneHeight - racerUnitHeight) / 2)
    : isCompactViewport ? 50 : 58;
  const nameTagWidth = isCompactViewport
    ? Math.min(160, Math.max(130, window.innerWidth * 0.42))
    : Math.min(250, Math.max(160, window.innerWidth * 0.19));
  const minimumNameStartLeft = Math.max(0, ((nameTagWidth - raceSpriteWidth + 8) / measuredSceneWidth) * 100);
  const fastStartOffset = (nameTagWidth + 24) / measuredSceneWidth * 100;
  const racerPlacements: Array<{ racerIndex: number; top: number; startLeft: number; pace: RacerPace; zIndex: number }> = [];

  middleOrder.forEach((racerIndex, displayIndex) => {
    const column = displayIndex % racerColumns;
    const row = Math.floor(displayIndex / racerColumns);
    racerPlacements.push({
      racerIndex,
      top: middleFirstTop + row * middleRowPitch + column * middleColumnStagger,
      startLeft: Math.min(minimumNameStartLeft + column * (isCompactViewport ? 4 : 6), Math.max(2, racerSafeFinishPercent - 1)),
      pace: 'middle',
      zIndex: 2,
    });
  });

  const laneCount = Math.max(slowOrder.length, fastOrder.length);
  for (let lane = 0; lane < laneCount; lane += 1) {
    const slowRacer = slowOrder[lane];
    const fastRacer = fastOrder[lane];
    const mobileLaneIndex = lane * 2;
    const top = specialtyFirstTop + lane * specialtyRowPitch;

    if (slowRacer !== undefined) {
      racerPlacements.push({
        racerIndex: slowRacer,
        top: isCompactViewport ? 50 + mobileLaneIndex * specialRowPitch : top,
        startLeft: Math.min(minimumNameStartLeft + (isCompactViewport ? (mobileLaneIndex % 3) * 1.2 : 0), Math.max(2, racerSafeFinishPercent - 1)),
        pace: 'slow',
        zIndex: 8,
      });
    }

    if (fastRacer !== undefined) {
      racerPlacements.push({
        racerIndex: fastRacer,
        top: isCompactViewport ? 50 + (mobileLaneIndex + 1) * specialRowPitch : top,
        startLeft: Math.min(minimumNameStartLeft + (isCompactViewport ? ((mobileLaneIndex + 1) % 3) * 1.2 : fastStartOffset), Math.max(2, racerSafeFinishPercent - 1)),
        pace: 'fast',
        zIndex: 8,
      });
    }
  }

  return (
    <div className={`sled-race-card min-w-0 w-full flex flex-col gap-4${isRaceFullView ? ' is-full-view' : ''}`}>
      <div className="sled-race-heading">
        <div className="min-w-0">
          <h2 className="font-bold text-primary">Sled race</h2>
          <p className="text-sm text-gray-500 mt-1">Pick a race length and watch the whole field race to the finish. Longer races can have slips and comebacks.</p>
        </div>
        <label className="sled-race-duration">
          <span>Race length</span>
          <select
            value={durationSeconds}
            onChange={event => onDurationChange(Number(event.target.value))}
            disabled={race?.phase === 'racing'}
            className="input-field"
            aria-label="Race duration"
          >
            {RACE_DURATIONS.map(seconds => <option key={seconds} value={seconds}>{seconds} seconds</option>)}
          </select>
        </label>
      </div>

      <div className="sled-race-toolbar">
        <div className="sled-race-toolbar__actions">
          <button type="button" className="btn-secondary" onClick={() => setIsRaceFullView(value => !value)}>
            {isRaceFullView ? 'Exit full screen' : 'View race full screen'}
          </button>
          <button type="button" className="btn-primary" onClick={startRace} disabled={entries.length < 2 || race?.phase === 'racing'}>
            {race?.phase === 'racing' ? 'Race in progress…' : race?.phase === 'finished' ? 'Race again' : 'Start race'}
          </button>
        </div>
      </div>

      {entries.length < 2 ? (
        <p className="sled-race-empty">Load attendees from the attendance tab or add at least two names in Entries to start.</p>
      ) : (
        <div
          ref={raceSceneRef}
          className="sled-race-scene"
          role="group"
          aria-label="Race field"
          style={{
            height: `${raceSceneHeight}px`,
            '--race-finish-x': raceFinishPosition,
            '--race-finish-overrun': isCompactViewport ? '20px' : '24px',
            '--race-sled-width': `${raceSpriteWidth}px`,
          } as CSSProperties}
        >
          <span className="sled-race-sun" aria-hidden="true" />
          <span className="sled-race-cloud sled-race-cloud--one" aria-hidden="true" />
          <span className="sled-race-cloud sled-race-cloud--two" aria-hidden="true" />
          <span className="sled-race-snowfall" aria-hidden="true" />
          <span className="sled-race-hill sled-race-hill--back" aria-hidden="true" />
          <span className="sled-race-hill sled-race-hill--front" aria-hidden="true" />
          <span className="sled-race-tree sled-race-tree--one" aria-hidden="true"><svg viewBox="0 0 36 52"><path d="M18 2 5 21h7L3 34h11l-5 9h18l-5-9h11l-9-13h7L18 2Z" fill="#23814d" stroke="#145b38" strokeWidth="2"/><path d="M15 43h6v7h-6z" fill="#79502f"/></svg></span>
          <span className="sled-race-tree sled-race-tree--two" aria-hidden="true"><svg viewBox="0 0 36 52"><path d="M18 2 5 21h7L3 34h11l-5 9h18l-5-9h11l-9-13h7L18 2Z" fill="#23814d" stroke="#145b38" strokeWidth="2"/><path d="M15 43h6v7h-6z" fill="#79502f"/></svg></span>
          <div className="sled-race-scene__hud">
            <div className="sled-race-scene__heading">
              <span>{race?.phase === 'racing' ? 'The race is on' : race?.phase === 'finished' ? 'Race complete' : 'Racers at the starting line'}</span>
              <small>{(race?.racers || entries).length} sleds</small>
            </div>
            <p className="sled-race-scene__countdown" aria-live="polite">
              {race?.phase === 'racing' ? `${remainingSeconds}s left` : race?.phase === 'finished' ? 'Race finished' : `${durationSeconds}s race`}
            </p>
          </div>
          <div className="sled-race-finish" role="img" aria-label="Finish line"><span>FINISH</span></div>
          <div className="sled-race-runners">
            {racerPlacements.map(({ racerIndex, pace, top, startLeft, zIndex }) => {
              const entry = raceEntries[racerIndex];
              const isWinner = Boolean(winner && race?.winnerIndex === racerIndex);
              const isFinishRunner = race?.winnerIndex === racerIndex;
              const targetLeft = startLeft + (racerSafeFinishPercent - startLeft) * (race?.finishProgress[racerIndex] ?? 0.92);
              const stunt = race?.stunts[racerIndex] || 'normal';
              const comebackHoldLeft = startLeft + (racerSafeFinishPercent - startLeft) * 0.12;
              const comebackSprintLeft = startLeft + (racerSafeFinishPercent - startLeft) * 0.84;

              return (
                <div
                  key={`runner-${race?.id ?? 'ready'}-${racerIndex}`}
                  className={`sled-racer-runner pace-${pace} race-stunt-${stunt}${race ? ' is-racing' : ''}${race?.phase === 'finished' ? ' is-finished' : ''}${isFinishRunner ? ' is-finish-runner' : ''}${isWinner ? ' is-winner' : ''}`}
                  aria-label={`${entry}${stunt !== 'normal' ? `, ${stunt} racer` : ''}${isWinner ? ', race winner' : ''}`}
                  onAnimationStart={event => {
                    const isRaceAnimation = event.animationName === 'sled-race-run' || event.animationName === 'sled-race-winner-run' || event.animationName === 'sled-race-comeback';
                    if (event.target !== event.currentTarget || !isRaceAnimation || !race || race.phase !== 'racing' || race.winnerIndex !== racerIndex || race.startedAt !== null) return;
                    setRace(current => current?.id === race.id && current.startedAt === null
                      ? { ...current, startedAt: Date.now() }
                      : current);
                  }}
                  onAnimationEnd={event => {
                    const isFinishAnimation = event.animationName === 'sled-race-run' || event.animationName === 'sled-race-winner-run' || event.animationName === 'sled-race-comeback';
                    if (event.target !== event.currentTarget || !isFinishAnimation || !race || race.phase !== 'racing' || race.winnerIndex !== racerIndex) return;
                    finishRaceRef.current(race, racerIndex);
                  }}
                  style={{
                    left: `${startLeft}%`,
                    zIndex,
                    '--race-runner-start': `${startLeft}%`,
                    '--race-runner-before-finish': 'calc(var(--race-finish-x) - var(--race-sled-width) - 1px)',
                    '--race-comeback-hold': `${comebackHoldLeft}%`,
                    '--race-comeback-sprint': `${comebackSprintLeft}%`,
                    '--race-runner-end': race?.winnerIndex === racerIndex
                      ? 'calc(var(--race-finish-x) + var(--race-finish-overrun))'
                      : `${targetLeft}%`,
                    top: `${top}px`,
                    ...(race ? {
                      animationDuration: `${race.durationMs}ms`,
                      '--race-duration': `${race.durationMs}ms`,
                      animationPlayState: race.phase === 'finished' ? 'paused' as const : 'running' as const,
                    } : {}),
                  } as CSSProperties}
                >
                  <span className="sled-race-name-tag" title={entry}>{entry}</span>
                  <SledIllustration />
                </div>
              );
            })}
          </div>
          {winner && (
            <div className="sled-race-winner-overlay">
              <div className="sled-race-winner" role="dialog" aria-modal="true" aria-label={`Race winner: ${winner}`}>
                <button type="button" className="sled-race-winner__close" onClick={() => setWinner('')} aria-label="Close winner popup">×</button>
                <span className="sled-race-winner__flag" aria-hidden="true">🏁</span>
                <span className="sled-race-winner__copy"><small>THE WINNER IS</small><strong>{winner}</strong></span>
                <span className="sled-race-winner__trophy" aria-hidden="true">🏆</span>
              </div>
            </div>
          )}
          <span className="sled-race-reindeer" aria-hidden="true">
            <svg viewBox="0 0 100 70">
              <path d="M18 39c8-9 23-11 38-7l15 8-3 12H36L20 47Z" fill="#8a4b23" />
              <path d="m62 35 8-15 11 2 5 12-8 8Z" fill="#9b5b2c" />
              <circle cx="82" cy="26" r="8" fill="#9b5b2c" />
              <circle cx="86" cy="27" r="1.5" fill="#182238" />
              <circle cx="90" cy="31" r="2.5" fill="#c82435" />
              <path d="m77 18-3-10m3 5-7-5m9 4 5-7m-3 7 8-3" fill="none" stroke="#70401f" strokeWidth="3" strokeLinecap="round" />
              <path d="m32 48-3 15m15-12 2 12m19-12 5 12m-16-13-1 13" stroke="#70401f" strokeWidth="4" strokeLinecap="round" />
              <path d="M18 42h51" stroke="#d6aa39" strokeWidth="3" />
            </svg>
          </span>
          <span className="sled-race-snowbank" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}

export default function Wheel() {
  const [wheels, setWheels] = useState<WheelData[]>(() => getInitialWheels());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activePanels, setActivePanels] = useState<Record<string, 'entries' | 'results'>>({});
  const [attendanceLoading, setAttendanceLoading] = useState<Record<string, 'replace' | 'append' | null>>({});
  const [racingWheels, setRacingWheels] = useState<Record<string, boolean>>({});
  const [wheelSize, setWheelSize] = useState(() => {
    const savedSize = Number(localStorage.getItem('wheel-size') || 520);

    if (Number.isNaN(savedSize)) return 520;

    return Math.min(Math.max(savedSize, 320), 680);
  });

  const wheelPageRef = useRef<HTMLDivElement | null>(null);
  const timeoutRefs = useRef<Record<string, number>>({});
  const previewTimeoutRefs = useRef<Record<string, number>>({});
  const previewIntervalRefs = useRef<Record<string, number>>({});

  useEffect(() => {
    const safeWheels = wheels.map(wheel => ({
      ...wheel,
      spinning: false,
      previewWinner: '',
    }));

    localStorage.setItem('wheel-list', JSON.stringify(safeWheels));
  }, [wheels]);

  useEffect(() => {
    localStorage.setItem('wheel-size', String(wheelSize));
  }, [wheelSize]);

  useEffect(() => {
    return () => {
      Object.values(timeoutRefs.current).forEach(timeoutId => {
        window.clearTimeout(timeoutId);
      });

      Object.values(previewTimeoutRefs.current).forEach(timeoutId => {
        window.clearTimeout(timeoutId);
      });

      Object.values(previewIntervalRefs.current).forEach(intervalId => {
        window.clearInterval(intervalId);
      });
    };
  }, []);

  useEffect(() => {
    function handleFullscreenChange() {
      setIsFullscreen(Boolean(getFullscreenElement()));
    }

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
    };
  }, []);

  async function toggleFullscreen() {
    try {
      if (getFullscreenElement()) {
        await exitPageFullscreen();
        return;
      }

      if (!wheelPageRef.current) return;

      await requestPageFullscreen(wheelPageRef.current);
    } catch {
      toast.error('Fullscreen is not supported on this browser');
    }
  }

  function setWheelPanel(wheelId: string, panel: 'entries' | 'results') {
    setActivePanels(prev => ({
      ...prev,
      [wheelId]: panel,
    }));
  }

  function updateWheel(wheelId: string, updater: Partial<WheelData> | ((wheel: WheelData) => WheelData)) {
    setWheels(prev =>
      prev.map(wheel => {
        if (wheel.id !== wheelId) return wheel;

        if (typeof updater === 'function') {
          return updater(wheel);
        }

        return {
          ...wheel,
          ...updater,
        };
      })
    );
  }

  function addWheel() {
    setWheels(prev => [
      ...prev,
      createWheel(prev.length + 1, {
        title: `Wheel ${prev.length + 1}`,
      }),
    ]);

    toast.success('New wheel added');
  }

  function removeWheel(wheelId: string) {
    const target = wheels.find(wheel => wheel.id === wheelId);

    if (!target) return;

    if (!confirm(`Remove "${target.title}"? Its names and results will be deleted.`)) return;

    if (timeoutRefs.current[wheelId]) {
      window.clearTimeout(timeoutRefs.current[wheelId]);
      delete timeoutRefs.current[wheelId];
    }

    if (previewTimeoutRefs.current[wheelId]) {
      window.clearTimeout(previewTimeoutRefs.current[wheelId]);
      delete previewTimeoutRefs.current[wheelId];
    }

    if (previewIntervalRefs.current[wheelId]) {
      window.clearInterval(previewIntervalRefs.current[wheelId]);
      delete previewIntervalRefs.current[wheelId];
    }

    setWheels(prev => prev.filter(wheel => wheel.id !== wheelId));
    toast.success('Wheel removed');
  }

  async function loadAttendanceNames(wheelId: string, mode: 'replace' | 'append') {
    const wheel = wheels.find(item => item.id === wheelId);

    if (!wheel) return;

    setAttendanceLoading(current => ({ ...current, [wheelId]: mode }));
    try {
      const records = await fetchAttendance(wheel.attendanceDate);
      const names = Array.from(new Map(
        records
          .map(record => record.full_name?.trim())
          .filter(Boolean)
          .map(name => [name.toLocaleLowerCase(), name] as const)
      ).values());

      if (names.length === 0) {
        toast.error('No attendees found for this date');
        return;
      }

      updateWheel(wheelId, currentWheel => {
        const current = parseEntries(currentWheel.entryText);
        const currentNames = new Set(current.map(name => name.toLocaleLowerCase()));
        const additions = names.filter(name => !currentNames.has(name.toLocaleLowerCase()));

        return {
          ...currentWheel,
          entryText: mode === 'replace'
            ? names.join('\n')
            : [...current, ...additions].join('\n'),
          sourceLabel: `Attendance ${currentWheel.attendanceDate}`,
        };
      });

      toast.success(mode === 'replace'
        ? `${names.length} attendee name(s) loaded`
        : `${names.length} attendee name(s) checked; existing entries kept once`);
    } catch {
      toast.error('Could not load attendance. Check the date and connection, then retry.');
    } finally {
      setAttendanceLoading(current => ({ ...current, [wheelId]: null }));
    }
  }

  function spinWheel(wheelId: string) {
    const wheel = wheels.find(item => item.id === wheelId);

    if (!wheel || wheel.spinning) return;

    const entries = parseEntries(wheel.entryText);
    const sliceAngle = entries.length > 0 ? 360 / entries.length : 360;

    if (entries.length < 2) {
      toast.error('Add at least 2 names or numbers');
      return;
    }

    const chosenIndex = Math.floor(Math.random() * entries.length);
    const chosenValue = entries[chosenIndex];

    const segmentCenterAngle = chosenIndex * sliceAngle + sliceAngle / 2;
    const currentRotation = ((wheel.rotation % 360) + 360) % 360;
    const targetBaseRotation = (360 - segmentCenterAngle) % 360;
    const extraRotation = (targetBaseRotation - currentRotation + 360) % 360;
    const fullSpins = 6 * 360;
    const nextRotation = wheel.rotation + fullSpins + extraRotation;
    const previewCandidates = getPreviewCandidates(entries, chosenIndex, chosenValue);

    updateWheel(wheelId, {
      spinning: true,
      winner: '',
      previewWinner: '',
      rotation: nextRotation,
    });

    if (timeoutRefs.current[wheelId]) {
      window.clearTimeout(timeoutRefs.current[wheelId]);
    }

    if (previewTimeoutRefs.current[wheelId]) {
      window.clearTimeout(previewTimeoutRefs.current[wheelId]);
    }

    if (previewIntervalRefs.current[wheelId]) {
      window.clearInterval(previewIntervalRefs.current[wheelId]);
    }

    let previewIndex = 0;

    previewTimeoutRefs.current[wheelId] = window.setTimeout(() => {
      if (previewCandidates.length === 0) return;

      updateWheel(wheelId, {
        previewWinner: previewCandidates[previewIndex],
      });

      previewIntervalRefs.current[wheelId] = window.setInterval(() => {
        previewIndex = (previewIndex + 1) % previewCandidates.length;

        updateWheel(wheelId, {
          previewWinner: previewCandidates[previewIndex],
        });
      }, 430);

      delete previewTimeoutRefs.current[wheelId];
    }, 3000);

    timeoutRefs.current[wheelId] = window.setTimeout(() => {
      const result: WheelResult = {
        id: createId('result'),
        value: chosenValue,
        source: wheel.sourceLabel,
        created_at: new Date().toISOString(),
      };

      if (previewIntervalRefs.current[wheelId]) {
        window.clearInterval(previewIntervalRefs.current[wheelId]);
        delete previewIntervalRefs.current[wheelId];
      }

      if (previewTimeoutRefs.current[wheelId]) {
        window.clearTimeout(previewTimeoutRefs.current[wheelId]);
        delete previewTimeoutRefs.current[wheelId];
      }

      setWheels(prev =>
        prev.map(currentWheel => {
          if (currentWheel.id !== wheelId) return currentWheel;

          return {
            ...currentWheel,
            winner: chosenValue,
            previewWinner: '',
            results: [...currentWheel.results, result],
            spinning: false,
            entryText: currentWheel.removeWinner
              ? removeOneEntryFromText(currentWheel.entryText, chosenValue)
              : currentWheel.entryText,
          };
        })
      );

      delete timeoutRefs.current[wheelId];
      toast.success(`Winner: ${chosenValue}`);
    }, 5200);
  }

  function clearWheel(wheelId: string) {
    const wheel = wheels.find(item => item.id === wheelId);

    if (!wheel) return;

    if (!confirm(`Clear all names/numbers from "${wheel.title}"?`)) return;

    updateWheel(wheelId, {
      entryText: '',
      winner: '',
      previewWinner: '',
      sourceLabel: 'Manual',
    });
  }

  function clearResults(wheelId: string) {
    const wheel = wheels.find(item => item.id === wheelId);

    if (!wheel) return;

    if (!confirm(`Clear all results from "${wheel.title}"?`)) return;

    updateWheel(wheelId, {
      results: [],
      winner: '',
      previewWinner: '',
    });
  }

  function removeResult(wheelId: string, resultId: string) {
    updateWheel(wheelId, currentWheel => ({
      ...currentWheel,
      results: currentWheel.results.filter(result => result.id !== resultId),
    }));
  }

  return (
    <div
      ref={wheelPageRef}
      className={`w-full flex flex-col gap-5 px-3 sm:px-5 lg:px-8 py-4 sm:py-5 overflow-x-hidden bg-church-lightblue ${
        isFullscreen
          ? 'min-h-screen h-screen overflow-y-auto'
          : 'min-h-[calc(100vh-5rem)]'
      }`}
    >
      <div className="wheel-page-header flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-church-navy">
            Wheel of Names
          </h1>

          <p className="text-sm text-gray-500 mt-1">
            Use this for Christmas, games, raffles, special numbers, or random picking.
          </p>
        </div>

        <div className="wheel-page-controls flex flex-col sm:flex-row sm:items-center gap-3 flex-wrap">
          <div className="wheel-size-control rounded-xl bg-[rgb(var(--color-surface))] px-3 py-2 shadow-sm">
            <div className="flex items-center justify-between gap-3 mb-1">
              <label className="text-xs font-bold text-primary uppercase tracking-wide">
                Wheel Size
              </label>

              <span className="text-xs font-bold text-church-navy">
                {wheelSize}px
              </span>
            </div>

            <input
              type="range"
              min="320"
              max="680"
              step="20"
              value={wheelSize}
              onChange={e => setWheelSize(Number(e.target.value))}
              className="w-48 max-w-full accent-primary"
            />

            <div className="grid grid-cols-3 gap-1 mt-2">
              <button
                type="button"
                onClick={() => setWheelSize(400)}
                className="btn-secondary text-[11px] px-2 py-1"
              >
                Small
              </button>

              <button
                type="button"
                onClick={() => setWheelSize(520)}
                className="btn-secondary text-[11px] px-2 py-1"
              >
                Medium
              </button>

              <button
                type="button"
                onClick={() => setWheelSize(640)}
                className="btn-secondary text-[11px] px-2 py-1"
              >
                Large
              </button>
            </div>
          </div>

          <div className="wheel-page-actions flex gap-2 flex-wrap">
            <button
              type="button"
              onClick={toggleFullscreen}
              className="btn-secondary text-sm"
            >
              {isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
            </button>

            <button
              type="button"
              onClick={addWheel}
              className="btn-primary text-sm"
            >
              + Add Wheel
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-5">
        {wheels.map((wheel, wheelIndex) => {
          const entries = parseEntries(wheel.entryText);
          const sliceAngle = entries.length > 0 ? 360 / entries.length : 360;
          const activePanel = activePanels[wheel.id] || 'entries';
          const rankedResults = getRankedResults(wheel.results);

          return (
            <section key={wheel.id} className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <input
                    value={wheel.title}
                    onChange={e =>
                      updateWheel(wheel.id, {
                        title: e.target.value,
                      })
                    }
                    onBlur={() => {
                      if (!wheel.title.trim()) {
                        updateWheel(wheel.id, {
                          title: `Wheel ${wheelIndex + 1}`,
                        });
                      }
                    }}
                    placeholder={`Wheel ${wheelIndex + 1}`}
                    className="bg-transparent text-xl font-bold text-church-navy focus:outline-none focus:ring-2 focus:ring-primary rounded-lg px-2 py-1 -ml-2 max-w-full"
                    aria-label="Wheel title"
                  />

                  <p className="text-xs text-gray-500">
                    {entries.length} item(s) · {wheel.results.length} result(s)
                  </p>
                </div>

                {wheels.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeWheel(wheel.id)}
                    className="btn-secondary text-xs text-red-500"
                  >
                    Remove Wheel
                  </button>
                )}
              </div>

              <div className="inline-flex w-full sm:w-fit rounded-xl border border-church-border bg-[rgb(var(--color-surface))] p-1" role="group" aria-label="Choose a random activity">
                <button type="button" onClick={() => updateWheel(wheel.id, { mode: 'wheel' })} aria-pressed={wheel.mode === 'wheel'} disabled={racingWheels[wheel.id]} className={`flex-1 sm:flex-none rounded-lg px-4 py-2 text-sm font-bold min-h-11 disabled:opacity-50 ${wheel.mode === 'wheel' ? 'bg-primary text-white' : 'text-primary hover:bg-primary-light'}`}>Wheel</button>
                <button type="button" onClick={() => updateWheel(wheel.id, { mode: 'race' })} aria-pressed={wheel.mode === 'race'} disabled={racingWheels[wheel.id]} className={`flex-1 sm:flex-none rounded-lg px-4 py-2 text-sm font-bold min-h-11 disabled:opacity-50 ${wheel.mode === 'race' ? 'bg-primary text-white' : 'text-primary hover:bg-primary-light'}`}>Sled race</button>
              </div>

              <div className="wheel-stage-grid grid grid-cols-1 xl:grid-cols-[minmax(0,1.7fr)_minmax(280px,0.55fr)] gap-4 items-start">
                {/* Wheel - left side */}
                {wheel.mode === 'wheel' ? <div className="wheel-play-area order-1 xl:order-1 flex flex-col items-center gap-3 overflow-hidden min-w-0">
                  <div className="text-center">
                    <h2 className="font-bold text-primary">
                      Random Wheel
                    </h2>

                    <p className="text-xs text-gray-500 mt-1">
                      Source: {wheel.sourceLabel}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => spinWheel(wheel.id)}
                    disabled={wheel.spinning || entries.length < 2}
                    aria-label="Spin the wheel"
                    title="Click to spin the wheel"
                    className="wheel-spin-button relative max-w-full flex items-center justify-center bg-transparent border-0 p-0 rounded-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-70 transition-transform hover:scale-[1.02] active:scale-[0.98]"
                    style={{
                      width: wheelSize,
                      height: wheelSize,
                      maxWidth: 'calc(100vw - 2rem)',
                      maxHeight: 'calc(100vw - 2rem)',
                    }}
                  >
                    {/* Pointer */}
                    <div className={`wheel-pointer absolute -top-1 left-1/2 -translate-x-1/2 z-20 pointer-events-none${wheel.spinning ? ' is-spinning' : ''}`}>
                      <div className="wheel-pointer__tip w-0 h-0 border-l-[16px] border-r-[16px] border-t-[30px] border-l-transparent border-r-transparent border-t-primary drop-shadow" />
                    </div>

                    {wheel.spinning && (
                      <div className="absolute top-5 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
                        <div className="wheel-winner-preview rounded-2xl bg-white/95 border-2 border-primary px-4 py-2 shadow-xl text-center min-w-[170px]">
                          <p className="text-[10px] font-bold text-primary uppercase tracking-wide whitespace-nowrap">
                            {wheel.previewWinner ? 'Near the arrow...' : 'Selecting...'}
                          </p>

                          <p className="text-sm font-extrabold text-church-navy break-words leading-tight mt-0.5">
                            {wheel.previewWinner || 'Slowing down'}
                          </p>
                        </div>
                      </div>
                    )}

                    <div
                      className={`wheel-disc max-w-full rounded-full pointer-events-none${wheel.spinning ? ' is-spinning' : ''}`}
                      style={{
                        width: Math.max(wheelSize - 30, 280),
                        height: Math.max(wheelSize - 30, 280),
                        maxWidth: 'calc(100vw - 3rem)',
                        maxHeight: 'calc(100vw - 3rem)',
                        transform: `rotate(${wheel.rotation}deg)`,
                        transitionDuration: wheel.spinning ? '5.2s' : '0ms',
                      }}
                    >
                      <svg viewBox="0 0 320 320" className="w-full h-full drop-shadow-lg">
                        <circle cx="160" cy="160" r="154" fill="rgb(var(--color-surface))" />

                        {entries.length === 0 ? (
                          <>
                            <circle cx="160" cy="160" r="150" fill="rgb(var(--color-primary-light))" />
                            <text
                              x="160"
                              y="150"
                              textAnchor="middle"
                              className="fill-primary text-sm font-bold"
                            >
                              Add names
                            </text>
                            <text
                              x="160"
                              y="172"
                              textAnchor="middle"
                              className="fill-primary text-xs"
                            >
                              or load attendees
                            </text>
                          </>
                        ) : entries.length === 1 ? (
                          <>
                            <circle cx="160" cy="160" r="150" fill={WHEEL_COLORS[0]} />
                            <text
                              x="160"
                              y="165"
                              textAnchor="middle"
                              fill="#FFFFFF"
                              fontSize="16"
                              fontWeight="700"
                            >
                              {getShortLabel(entries[0])}
                            </text>
                          </>
                        ) : (
                          entries.map((entry, index) => {
                            const startAngle = index * sliceAngle;
                            const endAngle = startAngle + sliceAngle;
                            const middleAngle = startAngle + sliceAngle / 2;
                            const labelRadius = getWheelLabelRadius(entries.length);
                            const labelPosition = polarToCartesian(160, 160, labelRadius, middleAngle);
                            const color = WHEEL_COLORS[index % WHEEL_COLORS.length];
                            const fontSize = getWheelFontSize(entries.length);
                            const textRotation = getWheelTextRotation(middleAngle);
                            const isPreviewWinner = wheel.previewWinner === entry;

                            return (
                              <g key={`${entry}-${index}`}>
                                <path
                                  d={describeSlice(startAngle, endAngle)}
                                  fill={color}
                                  stroke={isPreviewWinner ? '#FFFFFF' : 'white'}
                                  strokeWidth={isPreviewWinner ? '6' : '2'}
                                  opacity={wheel.previewWinner && !isPreviewWinner ? 0.72 : 1}
                                />

                                <text
                                  x={labelPosition.x}
                                  y={labelPosition.y}
                                  textAnchor="middle"
                                  dominantBaseline="middle"
                                  fill={getTextColor(color)}
                                  fontSize={fontSize}
                                  fontWeight="800"
                                  letterSpacing="0.2"
                                  transform={`rotate(${textRotation}, ${labelPosition.x}, ${labelPosition.y})`}
                                >
                                  {getShortLabel(entry)}
                                </text>
                              </g>
                            );
                          })
                        )}

                        <circle cx="160" cy="160" r="35" fill="white" stroke="rgb(var(--color-primary))" strokeWidth="4" />
                        <text
                          x="160"
                          y="165"
                          textAnchor="middle"
                          fill="rgb(var(--color-primary))"
                          fontSize="13"
                          fontWeight="800"
                        >
                          SPIN
                        </text>
                      </svg>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => spinWheel(wheel.id)}
                    disabled={wheel.spinning || entries.length < 2}
                    className="btn-primary w-full sm:w-auto text-base px-8 py-3"
                  >
                    {wheel.spinning ? 'Spinning...' : 'Spin the Wheel'}
                  </button>

                  {wheel.winner && (
                    <div className="w-full max-w-xl rounded-2xl bg-primary-light border border-church-border p-4 text-center">
                      <p className="text-xs font-bold text-primary uppercase tracking-wide">
                        Selected
                      </p>

                      <p className="text-2xl font-bold text-church-navy break-words mt-1">
                        {wheel.winner}
                      </p>
                    </div>
                  )}

                  <p className="text-xs text-gray-400 text-center">
                    Tap the wheel itself or press the button to spin.
                  </p>
                </div> : <div className="wheel-play-area order-2 xl:order-1 min-w-0"><SledRace
                  entries={entries}
                  durationSeconds={wheel.raceDurationSeconds}
                  onDurationChange={duration => updateWheel(wheel.id, { raceDurationSeconds: duration })}
                  onRaceRunningChange={isRunning => setRacingWheels(current => current[wheel.id] === isRunning ? current : { ...current, [wheel.id]: isRunning })}
                  onWinner={value => {
                    const result: WheelResult = { id: createId('result'), value, source: `${wheel.sourceLabel} · Sled race`, created_at: new Date().toISOString() };
                    updateWheel(wheel.id, current => ({
                      ...current,
                      winner: value,
                      results: [...current.results, result],
                      entryText: current.removeWinner ? removeOneEntryFromText(current.entryText, value) : current.entryText,
                    }));
                    toast.success(`Race winner: ${value}`);
                  }}
                /></div>}

                {/* Entries / Results - right side */}
                <div className={`wheel-entries-area card !p-0 overflow-hidden min-w-0 ${wheel.mode === 'race' ? 'order-1 xl:order-2' : 'order-2 xl:order-2'}`}>
                  <div className="grid grid-cols-2 border-b border-church-border">
                    <button
                      type="button"
                      onClick={() => setWheelPanel(wheel.id, 'entries')}
                      className={`px-4 py-3 text-sm font-bold transition-colors border-b-2 ${
                        activePanel === 'entries'
                          ? 'text-primary border-primary bg-[rgb(var(--color-surface))]'
                          : 'text-gray-500 border-transparent hover:text-primary'
                      }`}
                    >
                      Entries
                      <span className="ml-2 inline-flex items-center justify-center rounded-full bg-gray-200 px-2 py-0.5 text-xs text-gray-700">
                        {entries.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setWheelPanel(wheel.id, 'results')}
                      className={`px-4 py-3 text-sm font-bold transition-colors border-b-2 ${
                        activePanel === 'results'
                          ? 'text-primary border-primary bg-[rgb(var(--color-surface))]'
                          : 'text-gray-500 border-transparent hover:text-primary'
                      }`}
                    >
                      Results
                      <span className="ml-2 inline-flex items-center justify-center rounded-full bg-gray-200 px-2 py-0.5 text-xs text-gray-700">
                        {wheel.results.length}
                      </span>
                    </button>
                  </div>

                  <div className="p-3">
                    {activePanel === 'entries' ? (
                      <div className="flex flex-col gap-3">
                        <div>
                          <h2 className="font-bold text-primary">
                            Names / Numbers
                          </h2>

                          <p className="text-xs text-gray-500 mt-1">
                            Type one per line. You can also separate using commas.
                          </p>
                        </div>

                        <textarea
                          value={wheel.entryText}
                          onChange={e => {
                            updateWheel(wheel.id, {
                              entryText: e.target.value,
                              sourceLabel: 'Manual',
                            });
                          }}
                          placeholder={`Juan Dela Cruz\nMaria Santos\n1\n2\n3`}
                          className="resize-none input-field min-h-[180px] xl:min-h-[260px] text-sm"
                        />

                        <div className="wheel-attendance-import rounded-xl bg-primary-light p-3">
                          <div className="wheel-attendance-import__heading">
                            <div>
                              <p className="text-xs font-bold text-primary uppercase tracking-wide">Attendance import</p>
                              <p className="text-xs text-gray-500 mt-1">Use the names registered for a date.</p>
                            </div>
                            {wheel.sourceLabel.startsWith('Attendance') && <span className="wheel-source-badge">Loaded</span>}
                          </div>

                          <label htmlFor={`wheel-attendance-date-${wheel.id}`} className="text-xs text-gray-500 mt-2 block">
                            Attendance date
                          </label>

                          <input
                            id={`wheel-attendance-date-${wheel.id}`}
                            type="date"
                            value={wheel.attendanceDate}
                            onChange={e => updateWheel(wheel.id, { attendanceDate: e.target.value })}
                            className="input-field mt-1 text-sm"
                          />

                          <div className="wheel-attendance-import__actions">
                            <button
                              type="button"
                              onClick={() => loadAttendanceNames(wheel.id, 'replace')}
                              className="btn-primary text-sm"
                              disabled={Boolean(attendanceLoading[wheel.id]) || !wheel.attendanceDate}
                            >
                              {attendanceLoading[wheel.id] === 'replace' ? 'Loading…' : 'Replace entries'}
                            </button>

                            <button
                              type="button"
                              onClick={() => loadAttendanceNames(wheel.id, 'append')}
                              className="btn-secondary text-sm"
                              disabled={Boolean(attendanceLoading[wheel.id]) || !wheel.attendanceDate}
                            >
                              {attendanceLoading[wheel.id] === 'append' ? 'Loading…' : 'Add new names'}
                            </button>
                          </div>
                        </div>

                        <label className="flex items-start gap-2 text-sm text-church-navy">
                          <input
                            type="checkbox"
                            checked={wheel.removeWinner}
                            onChange={e => updateWheel(wheel.id, { removeWinner: e.target.checked })}
                            className="mt-1"
                          />

                          <span>
                            Remove winner after every spin
                            <span className="block text-xs text-gray-500">
                              Turn this on if the same name should not win again.
                            </span>
                          </span>
                        </label>

                        <div className="flex gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => clearWheel(wheel.id)}
                            className="btn-secondary text-xs"
                          >
                            Clear Wheel
                          </button>

                          <span className="text-xs text-gray-400 self-center">
                            {entries.length} item(s) in wheel
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <h2 className="font-bold text-primary">
                              Results
                            </h2>

                            <p className="text-xs text-gray-500">
                              Rank #1 is always the first picked winner.
                            </p>
                          </div>

                          {wheel.results.length > 0 && (
                            <button
                              type="button"
                              onClick={() => clearResults(wheel.id)}
                              className="btn-secondary text-xs"
                            >
                              Clear
                            </button>
                          )}
                        </div>

                        {rankedResults.length === 0 ? (
                          <div className="text-center py-12 text-gray-400">
                            <div className="wheel-empty-mark" aria-hidden="true">0</div>
                            <p className="text-sm">No results yet.</p>
                          </div>
                        ) : (
                          <div className="flex flex-col gap-1.5 max-h-[520px] xl:max-h-[680px] overflow-y-auto pr-1">
                            {rankedResults.map((result, index) => (
                              <div
                                key={result.id}
                                className="rounded-lg border border-church-border bg-[rgb(var(--color-surface))] px-2.5 py-2"
                              >
                                <div className="flex items-start justify-between gap-1.5">
                                  <div className="min-w-0">
                                    <p className="text-[10px] font-bold text-primary uppercase tracking-wide leading-tight">
                                      Rank #{index + 1}
                                    </p>

                                    <p className="text-sm font-bold text-church-navy break-words leading-tight">
                                      {result.value}
                                    </p>

                                    <p className="text-[10px] text-gray-400 mt-0.5 leading-tight">
                                      {result.source} · {formatDateTime(result.created_at)}
                                    </p>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => removeResult(wheel.id, result.id)}
                                    className="text-[10px] text-red-500 hover:underline shrink-0"
                                  >
                                    Remove
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
