import { useState } from 'react';
import { QUICK_SCHEDULES, SNOOZE_OPTIONS, type SnoozeOption } from '@shared/constants/domain';
import { scheduleProblem, SNOOZE_LABELS } from '@shared/utils/schedule';
import { errorMessage } from '../../services/api';
import { localInputToIso } from '../../utils/datetime';
import { Button, DateTimeField, Modal } from '../ui';
import { ScheduleField } from './ScheduleField';

/** Checks a picked local time; returns the UTC value or a message. */
function readTime(value: string): { iso: string } | { problem: string } {
  const iso = localInputToIso(value);
  if (!iso) return { problem: 'Choose the date and time.' };
  const problem = scheduleProblem(iso, new Date());
  if (problem) return { problem };
  if (new Date(iso) <= new Date()) return { problem: 'Choose a time in the future.' };
  return { iso };
}

/**
 * Snooze: a quick choice snoozes straight away (counted from now by the app), or pick a
 * time. The reminder keeps its original time and alerts again at the new one.
 */
export function SnoozeDialog({
  subject,
  onSnooze,
  onClose,
}: {
  subject: string;
  onSnooze: (choice: { option: SnoozeOption } | { until: string }) => Promise<void>;
  onClose: () => void;
}) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(choice: { option: SnoozeOption } | { until: string }) {
    setBusy(true);
    setError(null);
    try {
      await onSnooze(choice);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal open size="sm" title="Snooze reminder" onClose={onClose} dismissible={!busy}>
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const time = readTime(value);
          if ('problem' in time) setError(time.problem);
          else void run({ until: time.iso });
        }}
      >
        <p className="text-sm text-slate-600">{subject}</p>
        {error && (
          <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          {SNOOZE_OPTIONS.map((option, i) => (
            <Button
              key={option}
              variant="secondary"
              disabled={busy}
              data-autofocus={i === 0 ? true : undefined}
              onClick={() => void run({ option })}
            >
              {SNOOZE_LABELS[option]}
            </Button>
          ))}
        </div>
        <DateTimeField label="Or until" value={value} onChange={(e) => setValue(e.target.value)} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" loading={busy} disabled={!value}>
            Snooze until this time
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Reschedule: a new time replaces the old one, which then no longer alerts. */
export function RescheduleDialog({
  subject,
  hint,
  onReschedule,
  onClose,
}: {
  subject: string;
  hint?: string;
  onReschedule: (at: string) => Promise<void>;
  onClose: () => void;
}) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const time = readTime(value);
    if ('problem' in time) {
      setError(time.problem);
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      await onReschedule(time.iso);
      onClose();
    } catch (err) {
      setFailure(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Modal open size="md" title="Reschedule" onClose={onClose} dismissible={!busy}>
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <p className="text-sm text-slate-600">{subject}</p>
        {hint && <p className="text-xs text-slate-500">{hint}</p>}
        {failure && (
          <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {failure}
          </p>
        )}
        <ScheduleField
          label="New date and time"
          choices={QUICK_SCHEDULES}
          value={value}
          error={error}
          autoFocus
          onChange={(v) => {
            setValue(v);
            setError(undefined);
          }}
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Reschedule
          </Button>
        </div>
      </form>
    </Modal>
  );
}
