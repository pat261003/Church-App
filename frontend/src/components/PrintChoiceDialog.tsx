import AppDialog from './AppDialog';

export default function PrintChoiceDialog({
  songTitle,
  onPrintSong,
  onPrintLineup,
  onClose,
}: {
  songTitle: string;
  onPrintSong: () => void;
  onPrintLineup: () => void;
  onClose: () => void;
}) {
  return (
    <AppDialog
      title="Choose what to print"
      description={`Print “${songTitle}” by itself or print the complete lineup.`}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3">
        <button type="button" autoFocus onClick={onPrintSong} className="btn-primary w-full justify-start text-left">
          <span>
            <span className="block">This song only</span>
            <span className="mt-1 block text-sm font-normal text-white/80">Print the opened song with its chords.</span>
          </span>
        </button>
        <button type="button" onClick={onPrintLineup} className="btn-secondary w-full justify-start text-left">
          <span>
            <span className="block">Entire lineup</span>
            <span className="mt-1 block text-sm font-normal text-gray-500">Print the summary and every song.</span>
          </span>
        </button>
        <button type="button" onClick={onClose} className="btn-secondary self-end">Cancel</button>
      </div>
    </AppDialog>
  );
}
