import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { downloadLibrary, getDownloadState, subscribeDownloads } from '../utils/offlineLibrary';

export default function OfflineStatus() {
  const status = useSyncExternalStore(subscribeDownloads, getDownloadState);
  const [online, setOnline] = useState(navigator.onLine);
  const [savedView, setSavedView] = useState(false);
  const [shellReady, setShellReady] = useState(false);
  const [shellError, setShellError] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    let disposed = false;
    if ('serviceWorker' in navigator && import.meta.env.PROD) {
      navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then(() => {
        if (!disposed) setShellReady(true);
      }).catch(() => { if (!disposed) setShellError(true); });
    }
    void downloadLibrary();
    const connected = () => { setOnline(true); setSavedView(false); void downloadLibrary(); };
    const disconnected = () => setOnline(false);
    const saved = () => setSavedView(true);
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

  const isLibrary = /^\/(songs|lineups)(\/|$)/.test(pathname);
  useEffect(() => {
    document.body.classList.toggle('offline-library', !online || savedView);
    return () => document.body.classList.remove('offline-library');
  }, [online, savedView]);
  useEffect(() => {
    if (isLibrary && !/\/(add|edit)$/.test(pathname)) {
      try { localStorage.setItem('fgft-offline-destination', pathname.startsWith('/lineups') ? '/lineups' : '/songs'); } catch { /* storage may be blocked */ }
    }
    if (!online && (!isLibrary || /\/(add|edit)$/.test(pathname))) {
      let destination = '/songs';
      try { if (localStorage.getItem('fgft-offline-destination') === '/lineups') destination = '/lineups'; } catch { /* safe default */ }
      navigate(destination, { replace: true });
    }
  }, [online, isLibrary, pathname, navigate]);

  // Keep normal non-library screens quiet after the automatic download completes.
  if (!isLibrary && online && status.phase === 'ready') return null;
  const offline = !online || savedView;
  if (!offline && status.phase === 'ready' && shellReady) return <details className="offline-details no-print">
    <summary>Available offline · Songs &amp; lineups</summary>
    <div className="offline-status">
      <p>Last downloaded {status.savedAt && new Date(status.savedAt).toLocaleString('en-PH')}. Saved in this browser on this device.</p>
      <button className="btn-secondary" type="button" onClick={() => void downloadLibrary()}>Update download</button>
    </div>
  </details>;
  return <aside className="offline-status no-print" aria-label="Offline library status">
    <div role="status" aria-live="polite">
      <strong>{offline ? 'Viewing saved songs and lineups' : status.phase === 'saving' ? 'Saving songs for offline use…' : status.phase === 'ready' && shellReady ? 'Available offline' : status.phase === 'error' && status.savedAt ? 'Using saved copy' : status.phase === 'error' ? 'Offline download incomplete' : 'Preparing offline access…'}</strong>
      <p>{status.phase === 'saving' && online ? `${status.completed} of ${status.total || '…'} items saved. Keep this page open until the download finishes.`
        : status.message || (status.savedAt ? `Last downloaded ${new Date(status.savedAt).toLocaleString('en-PH')}. ${offline ? 'Editing and exports need internet.' : 'Songs and lineups are saved on this device.'}` : 'Your library will download automatically when the server is available.')}</p>
      {shellError && <p>The app could not be saved for reopening offline. Allow site storage and reload to retry.</p>}
    </div>
    <div className="flex flex-wrap gap-2">
      {offline && <><Link className="btn-secondary" to="/songs">Songs</Link><Link className="btn-secondary" to="/lineups">Lineups</Link></>}
      {online && status.phase !== 'saving' && <button className="btn-secondary" type="button" onClick={() => { setSavedView(false); void downloadLibrary(); }}>{status.phase === 'error' ? 'Retry download' : 'Update download'}</button>}
    </div>
  </aside>;
}
