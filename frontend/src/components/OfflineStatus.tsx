import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { downloadLibrary, getDownloadState, subscribeDownloads } from '../utils/offlineLibrary';

function showOfflineNotice(title = 'Internet unavailable') {
  toast.custom(t => (
    <div className="offline-toast" role="status" aria-live="polite">
      <div className="min-w-0">
        <strong>{title}</strong>
        <p>Saved songs and lineups are still available on this device.</p>
      </div>
      <div className="offline-toast__actions">
        <Link to="/songs" onClick={() => toast.dismiss(t.id)}>Songs</Link>
        <Link to="/lineups" onClick={() => toast.dismiss(t.id)}>Lineups</Link>
        <button type="button" aria-label="Dismiss offline notice" onClick={() => toast.dismiss(t.id)}>×</button>
      </div>
    </div>
  ), { id: 'offline-status', duration: 8000, position: 'top-center' });
}

export default function OfflineStatus() {
  const status = useSyncExternalStore(subscribeDownloads, getDownloadState);
  const [online, setOnline] = useState(navigator.onLine);
  const [savedView, setSavedView] = useState(false);
  const [shellError, setShellError] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    let disposed = false;
    if ('serviceWorker' in navigator && import.meta.env.PROD) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        if (!disposed) setShellError(true);
      });
    }
    void downloadLibrary();
    if (!navigator.onLine) showOfflineNotice();
    const connected = () => {
      setOnline(true);
      setSavedView(false);
      toast.dismiss('offline-status');
      void downloadLibrary();
      toast.success('Internet connection restored.', { id: 'offline-restored', duration: 3500 });
    };
    const disconnected = () => {
      setOnline(false);
      showOfflineNotice();
    };
    const saved = () => {
      setSavedView(true);
      showOfflineNotice('Showing saved songs and lineups');
    };
    window.addEventListener('online', connected);
    window.addEventListener('offline', disconnected);
    window.addEventListener('fgft-using-saved-library', saved);
    return () => {
      disposed = true;
      window.removeEventListener('online', connected);
      window.removeEventListener('offline', disconnected);
      window.removeEventListener('fgft-using-saved-library', saved);
    };
  }, []);

  useEffect(() => {
    document.body.classList.toggle('offline-library', !online || savedView);
    return () => document.body.classList.remove('offline-library');
  }, [online, savedView]);

  useEffect(() => {
    if (isLibraryPath(pathname) && !/\/(add|edit)$/.test(pathname)) {
      try { localStorage.setItem('fgft-offline-destination', pathname.startsWith('/lineups') ? '/lineups' : '/songs'); } catch { /* storage may be blocked */ }
    }
    if (!online && (!isLibraryPath(pathname) || /\/(add|edit)$/.test(pathname))) {
      let destination = '/songs';
      try { if (localStorage.getItem('fgft-offline-destination') === '/lineups') destination = '/lineups'; } catch { /* safe default */ }
      navigate(destination, { replace: true });
    }
  }, [online, pathname, navigate]);

  useEffect(() => {
    if (status.phase === 'saving' && online) {
      toast.loading(`Saving songs and lineups for offline use… ${status.completed} of ${status.total || '…'}`, { id: 'library-download', duration: Infinity });
    } else if (status.phase === 'ready') {
      toast.dismiss('library-download');
    } else if (status.phase === 'error') {
      toast.dismiss('library-download');
      toast.error(status.message || 'Could not update the offline library.', { id: 'library-download-error', duration: 6000 });
    }
  }, [status.phase, status.completed, status.total, status.message, online]);

  useEffect(() => {
    if (shellError) toast.error('The app could not be saved for offline use. Allow site storage and reload to retry.', { id: 'offline-shell-error', duration: 8000 });
  }, [shellError]);

  return null;
}

function isLibraryPath(pathname: string) {
  return /^\/(songs|lineups)(\/|$)/.test(pathname);
}
