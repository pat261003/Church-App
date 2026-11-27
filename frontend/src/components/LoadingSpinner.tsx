export default function LoadingSpinner({ label = 'Loading...' }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col items-center justify-center py-12 gap-3">
      <div className="w-10 h-10 border-4 border-church-border border-t-primary rounded-full animate-spin" />
      <p className="text-gray-500 text-sm">{label}</p>
    </div>
  );
}
