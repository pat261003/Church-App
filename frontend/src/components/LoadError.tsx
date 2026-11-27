export default function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div className="load-error" role="alert">
    <div><h2 className="font-semibold">{message}</h2><p className="text-sm mt-1">Check your connection and try again. Your saved records have not been changed.</p></div>
    <button type="button" className="btn-secondary" onClick={onRetry}>Retry</button>
  </div>;
}
