import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { downloadLibrary, getDownloadState, subscribeDownloads } from '../utils/offlineLibrary';

type OfflineNotice = {
  kind: 'offline' | 'saved' | 'downloading' | 'error' | 'shell-error';
  title: string;
  message: string;
};

export default function OfflineStatus() {
  const status = useSyncExternalStore(subscribeDownloads, getDownloadState);
  const [online, setOnline] = useState(navigator.onLine);
  const [savedView, setSavedView] = useState(false);
  const [notice, setNotice] = useState<OfflineNotice | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { pathname } = useLocation();
  const navigate = useNavigate();

  function dismissNotice() {
    setNotice(null);
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (notice && !dialog.open) dialog.showModal();
    if (!notice && dialog.open) dialog.close();
  }, [notice]);

  useEffect(() => {
    let disposed = false;
    if ('serviceWorker' in navigator && import.meta.env.PROD) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        if (!disposed) setNotice({
          kind: 'shell-error',
          title: 'Offline setup could not finish',
          message: 'Allow site storage and reload to retry saving the app for offline use.',
        });
      });
    }
    void downloadLibrary();
    if (!navigator.onLine) setNotice({
      kind: 'offline',
      title: 'Internet unavailable',
      message: 'Saved songs and lineups are available on this device.',
    });
    const connected = () => {
      setOnline(true);
      setSavedView(false);
      setNotice(current => current?.kind === 'offline' || current?.kind === 'saved' || current?.kind === 'error' ? null : current);
      void downloadLibrary();
      toast.success('Internet connection restored.', { id: 'offline-restored', duration: 3500 });
    };
    const disconnected = () => {
      setOnline(false);
      setNotice({
        kind: 'offline',
        title: 'Internet unavailable',
        message: 'Saved songs and lineups are available on this device.',
      });
    };
    const saved = () => {
      setSavedView(true);
      setNotice({
        kind: 'saved',
        title: 'Using saved songs and lineups',
        message: 'You are viewing the copy saved on this device. You can continue to Songs or Lineups.',
      });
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
      const timer = window.setTimeout(() => {
        setNotice(current => current || {
          kind: 'downloading',
          title: 'Preparing offline songs',
          message: 'Songs and lineups are downloading. You can open either library while this finishes.',
        });
      }, 1200);
      return () => window.clearTimeout(timer);
    } else if (status.phase === 'ready') {
      setNotice(current => current?.kind === 'downloading' || current?.kind === 'error' ? null : current);
    } else if (status.phase === 'error' && online) {
      setNotice({
        kind: 'error',
        title: 'Offline download could not finish',
        message: status.message || 'Could not update the offline library. Try again when the connection is ready.',
      });
    }
  }, [status.phase, status.message, online]);

  return (
    <dialog
      ref={dialogRef}
      className="offline-notice-dialog"
      aria-labelledby="offline-notice-title"
      aria-describedby="offline-notice-message"
      onCancel={event => { event.preventDefault(); dismissNotice(); }}
      onClick={event => { if (event.target === event.currentTarget) dismissNotice(); }}
    >
      {notice && (
        <div className="offline-notice">
          <div className="offline-notice__heading">
            <h2 id="offline-notice-title">{notice.title}</h2>
            <button type="button" className="offline-notice__close" aria-label="Close notice" onClick={dismissNotice}>×</button>
          </div>
          <p id="offline-notice-message">{notice.message}</p>
          <div className="offline-notice__actions">
            <Link to="/songs" className="btn-primary" onClick={dismissNotice}>Open Songs</Link>
            <Link to="/lineups" className="btn-secondary" onClick={dismissNotice}>Open Lineups</Link>
            {notice.kind === 'error' && (
              <button type="button" className="offline-notice__retry" onClick={() => { dismissNotice(); void downloadLibrary(); }}>
                Retry download
              </button>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}

function isLibraryPath(pathname: string) {
  return /^\/(songs|lineups)(\/|$)/.test(pathname);
}
