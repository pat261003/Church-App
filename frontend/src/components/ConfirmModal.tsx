import { useEffect, useId, useRef, useState } from 'react';

interface Props {
  title: string;
  message: string;
  onConfirm: () => unknown | Promise<unknown>;
  onCancel: () => void;
  confirmLabel?: string;
  danger?: boolean;
}

export default function ConfirmModal({
  title, message, onConfirm, onCancel, confirmLabel = 'Confirm', danger = false
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const messageId = useId();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    const element = dialog.current;
    element?.showModal();
    cancel.current?.focus();
    document.body.style.overflow = 'hidden';
    return () => {
      element?.close();
      document.body.style.overflow = previousOverflow;
      if (trigger?.isConnected) trigger.focus();
    };
  }, []);
  return (
    <dialog ref={dialog} className="confirm-dialog" aria-labelledby={titleId} aria-describedby={messageId}
      onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}>
        <h2 id={titleId} className="text-lg font-bold text-church-navy mb-2">{title}</h2>
        <p id={messageId} className="text-gray-600 text-sm mb-6">{message}</p>
        <div className="flex flex-wrap gap-3 justify-end">
          <button type="button" ref={cancel} disabled={busy} className="btn-secondary" onClick={onCancel}>Cancel</button>
          <button
            type="button" disabled={busy} aria-busy={busy}
            className={danger ? 'btn-danger' : 'btn-primary'}
            onClick={async () => { if (busy) return; setBusy(true); try { await onConfirm(); } finally { setBusy(false); } }}
          >
            {confirmLabel}
          </button>
        </div>
    </dialog>
  );
}
