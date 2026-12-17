import { useState, type ReactNode } from 'react';
import { Button } from './Button';
import { TextField } from './FormField';
import { Modal } from './Modal';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Use "danger" for destructive or irreversible actions. */
  tone?: 'default' | 'danger';
  busy?: boolean;
  /** The user must type this word before the confirm button works (for deletions that cannot be undone). */
  confirmWord?: string;
  /** Disables the confirm button, e.g. while the figures shown in the message are still loading. */
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'default',
  busy = false,
  confirmWord,
  confirmDisabled = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState('');
  const [wasOpen, setWasOpen] = useState(open);
  // Start empty each time the dialog opens.
  if (open !== wasOpen) {
    setWasOpen(open);
    setTyped('');
  }
  const wordOk = confirmWord === undefined || typed.trim() === confirmWord;
  return (
    <Modal
      open={open}
      title={title}
      onClose={onCancel}
      size="sm"
      dismissible={!busy}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={busy} data-autofocus={confirmWord ? undefined : true}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            onClick={onConfirm}
            loading={busy}
            disabled={!wordOk || confirmDisabled}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-sm text-slate-600">{message}</div>
      {confirmWord && (
        <TextField
          label={`Type ${confirmWord} to confirm`}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          disabled={busy}
          autoComplete="off"
          spellCheck={false}
          data-autofocus
          containerClassName="mt-4"
        />
      )}
    </Modal>
  );
}
