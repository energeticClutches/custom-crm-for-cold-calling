import { useEffect, useState, type ReactNode } from 'react';
import type { DeletionCounts, DeletionResult, ResetCounts } from '@shared/types/deletion';
import { ConfirmDialog } from '../ui';
import { errorMessage } from '../../services/api';
import { plural } from '../../utils/format';

type Counts = DeletionCounts | ResetCounts;

const isReset = (counts: Counts): counts is ResetCounts => 'companies' in counts;

/** The things that will go, as the dialog lists them. Zero counts are left out except leads. */
export function countLines(counts: Counts): string[] {
  const lines = [
    plural(counts.leads, 'lead'),
    plural(counts.calls, 'call'),
    plural(counts.followups, 'follow-up'),
    plural(counts.reminders, 'reminder'),
    plural(counts.meetings, 'meeting'),
  ];
  if (isReset(counts)) {
    lines.push(
      plural(counts.companies, 'company', 'companies'),
      plural(counts.uploads, 'upload record'),
      plural(counts.savedReports, 'saved end-of-day summary', 'saved end-of-day summaries'),
    );
  }
  return lines;
}

/** One sentence for the toast shown afterwards. */
export function removedSummary(counts: Counts): string {
  const [leads, ...rest] = countLines(counts);
  return `Removed ${leads} with ${rest.filter((l) => !l.startsWith('0 ')).join(', ') || 'nothing else linked to them'}.`;
}

export interface DeletionDialogProps<C extends Counts> {
  open: boolean;
  title: string;
  /** What is about to be deleted, in a sentence. */
  question: ReactNode;
  confirmLabel: string;
  /** DELETE or RESET for the two biggest actions. */
  confirmWord?: string;
  /** What stays, for the reset. */
  keeps?: ReactNode;
  loadPreview: () => Promise<C>;
  run: () => Promise<DeletionResult<C>>;
  onDone: (result: DeletionResult<C>) => void;
  onCancel: () => void;
}

/**
 * Asks before anything is deleted: shows the figures from the main process, says that a
 * backup is made first, and (for the biggest actions) asks for a word to be typed.
 */
export function DeletionDialog<C extends Counts>({
  open,
  title,
  question,
  confirmLabel,
  confirmWord,
  keeps,
  loadPreview,
  run,
  onDone,
  onCancel,
}: DeletionDialogProps<C>) {
  const [counts, setCounts] = useState<C | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  // Each time the dialog opens, forget the figures from last time before reading new ones.
  if (open !== wasOpen) {
    setWasOpen(open);
    setCounts(null);
    setProblem(null);
  }

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    loadPreview().then(
      (loaded) => {
        if (!cancelled) setCounts(loaded);
      },
      (err: unknown) => {
        if (!cancelled) setProblem(errorMessage(err));
      },
    );
    return () => {
      cancelled = true;
    };
    // The preview is read once each time the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function confirm() {
    setBusy(true);
    setProblem(null);
    try {
      onDone(await run());
    } catch (err) {
      setProblem(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConfirmDialog
      open={open}
      title={title}
      tone="danger"
      confirmLabel={confirmLabel}
      confirmWord={confirmWord}
      confirmDisabled={counts === null}
      busy={busy}
      onCancel={onCancel}
      onConfirm={() => void confirm()}
      message={
        <div className="flex flex-col gap-3">
          <p>{question}</p>
          {counts ? (
            <div>
              <p className="font-medium text-slate-900">This will permanently remove:</p>
              <ul className="mt-1 list-disc pl-5">
                {countLines(counts).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          ) : (
            !problem && <p>Counting what will be removed...</p>
          )}
          {keeps && <p>{keeps}</p>}
          <p>
            Before anything is deleted, the app saves a backup of all your data. You can only get deleted data back by
            restoring that backup in Settings.
          </p>
          {problem && (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-700">
              {problem}
            </p>
          )}
        </div>
      }
    />
  );
}
