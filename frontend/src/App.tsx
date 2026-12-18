import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { useEffect } from 'react';
import Navbar from './components/Navbar';
import OfflineStatus from './components/OfflineStatus';
import Home from './pages/Home';
import Attendance from './pages/Attendance';
import AttendanceDashboard from './pages/AttendanceDashboard';
import SongList from './pages/SongList';
import AddSong from './pages/AddSong';
import SongDetail from './pages/SongDetail';
import EditSong from './pages/EditSong';
import PrintAttendance from './pages/PrintAttendance';
import PrintSong from './pages/PrintSong';
import { pingServer } from './api/attendance';
import LineupList from './pages/LineupList';
import AddLineup from './pages/AddLineup';
import EditLineup from './pages/EditLineup';
import LineupDetail from './pages/LineupDetail';
import PrintLineup from './pages/PrintLineup';
import ScheduleList from './pages/ScheduleList';
import AddSchedule from './pages/AddSchedule';
import EditSchedule from './pages/EditSchedule';
import ScheduleDetail from './pages/ScheduleDetail';
import PrintSchedule from './pages/PrintSchedule';
import Wheel from './pages/Wheel';

function getFormBackground(pathname: string) {
  if (pathname === '/songs/add') return '/songs';
  const songEdit = pathname.match(/^\/songs\/([^/]+)\/edit$/);
  if (songEdit) return `/songs/${songEdit[1]}`;
  if (pathname === '/lineups/add') return '/lineups';
  const lineupEdit = pathname.match(/^\/lineups\/([^/]+)\/edit$/);
  if (lineupEdit) return `/lineups/${lineupEdit[1]}`;
  if (pathname === '/schedules/add') return '/schedules';
  const scheduleEdit = pathname.match(/^\/schedules\/([^/]+)\/edit$/);
  if (scheduleEdit) return `/schedules/${scheduleEdit[1]}`;
  return null;
}

function AppContent() {
  const location = useLocation();
  const formBackground = getFormBackground(location.pathname);
  const pageLocation = formBackground
    ? { ...location, pathname: formBackground, key: `${location.key}-background` }
    : location;
  const isFullWidthPage = location.pathname === '/' || location.pathname === '/wheel';
  const isPrintPage = location.pathname.startsWith('/print/');

  return (
    <div className={`min-h-screen flex flex-col${isPrintPage ? ' app-shell--print' : ''}`}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <Navbar />

      <main id="main-content" tabIndex={-1}
        className={
          isPrintPage
            ? 'app-main app-main--print'
            : isFullWidthPage
            ? 'app-main app-main--wide'
            : 'app-main'
        }
      >
        <OfflineStatus />
        <Routes location={pageLocation}>
          <Route path="/" element={<Home />} />
          <Route path="/attendance" element={<Attendance />} />
          <Route path="/dashboard" element={<AttendanceDashboard />} />
          <Route path="/songs" element={<SongList />} />
          <Route path="/songs/:id" element={<SongDetail />} />
          <Route path="/print/attendance" element={<PrintAttendance />} />
          <Route path="/print/song/:id" element={<PrintSong />} />
          <Route path="/lineups" element={<LineupList />} />
          <Route path="/lineups/:id" element={<LineupDetail />} />
          <Route path="/print/lineup/:id" element={<PrintLineup />} />
          <Route path="/schedules" element={<ScheduleList />} />
          <Route path="/schedules/:id" element={<ScheduleDetail />} />
          <Route path="/print/schedule/:id" element={<PrintSchedule />} />
          <Route path="/wheel" element={<Wheel />} />
        </Routes>
        {formBackground && (
          <Routes location={location}>
            <Route path="/songs/add" element={<AddSong />} />
            <Route path="/songs/:id/edit" element={<EditSong />} />
            <Route path="/lineups/add" element={<AddLineup />} />
            <Route path="/lineups/:id/edit" element={<EditLineup />} />
            <Route path="/schedules/add" element={<AddSchedule />} />
            <Route path="/schedules/:id/edit" element={<EditSchedule />} />
          </Routes>
        )}
      </main>

      <Toaster
        position="bottom-center"
        containerStyle={{ top: 'auto', bottom: 'calc(96px + env(safe-area-inset-bottom))', maxWidth: 'calc(100vw - 24px)' }}
        toastOptions={{
          duration: 3500,
          style: { fontFamily: 'Inter, sans-serif', fontSize: '14px' },
          success: {
            style: {
              background: '#EAF0F7',
              color: '#1A1A1A',
              border: '1px solid #5B7FA6',
            },
          },
          error: { style: { background: '#FEF2F2', color: '#991B1B' } },
        }}
      />
    </div>
  );
}

export default function App() {
  useEffect(() => {
    pingServer();
  }, []);

  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}
