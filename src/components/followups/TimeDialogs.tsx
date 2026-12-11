import { useState } from 'react';
import { QUICK_SCHEDULES, SNOOZE_OPTIONS, type SnoozeOption } from '@shared/constants/domain';
import { defaultSnoozeOption, scheduleProblem, SNOOZE_LABELS } from '@shared/utils/schedule';
import { useAsync } from '../../hooks/useAsync';
import { api, errorMessage } from '../../services/api';
import { localInputToIso } from '../../utils/datetime';
import { FormModal } from '../activities/FormModal';
import { Button, DateTimeField } from '../ui';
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

interface SnoozeProps {
  subject: string;
  onSnooze: (choice: { option: SnoozeOption } | { until: string }) => Promise<void>;
  onClose: () => void;
}

/**
 * Snooze: a quick choice snoozes straight away (counted from now by the app), or pick a
 * time. The reminder keeps its original time and alerts again at the new one. The default
 * from Settings is highlighted and focused, so Enter takes it.
 */
export function SnoozeDialog(props: SnoozeProps) {
  const settings = useAsync(api.settings.getAll);
  if (settings.loading) return null;
  const preferred = defaultSnoozeOption(settings.data?.reminder_default_snooze_minutes ?? 10);
  return <SnoozeForm {...props} preferred={preferred} />;
}

function SnoozeForm({ subject, onSnooze, onClose, preferred }: SnoozeProps & { preferred: SnoozeOption }) {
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
    <FormModal
      size="sm"
      title="Snooze reminder"
      submitLabel="Snooze until this time"
      submitDisabled={!value}
      dirty={value !== ''}
      saving={busy}
      error={error}
      onClose={onClose}
      onSubmit={() => {
        const time = readTime(value);
        if ('problem' in time) setError(time.problem);
        else void run({ until: time.iso });
      }}
    >
      <p className="text-sm text-slate-600">{subject}</p>
      <div className="grid grid-cols-2 gap-2">
        {SNOOZE_OPTIONS.map((option) => (
          <Button
            key={option}
            variant={option === preferred ? 'primary' : 'secondary'}
            disabled={busy}
            data-autofocus={option === preferred ? true : undefined}
            onClick={() => void run({ option })}
          >
            {SNOOZE_LABELS[option]}
          </Button>
        ))}
      </div>
      <DateTimeField label="Or until" value={value} onChange={(e) => setValue(e.target.value)} />
    </FormModal>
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
    <FormModal
      size="md"
      title="Reschedule"
      submitLabel="Reschedule"
      dirty={value !== ''}
      saving={busy}
      error={failure}
      onClose={onClose}
      onSubmit={() => void save()}
    >
      <p className="text-sm text-slate-600">{subject}</p>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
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
    </FormModal>
  );
}
