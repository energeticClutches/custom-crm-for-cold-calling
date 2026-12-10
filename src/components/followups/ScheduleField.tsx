import type { QuickSchedule, SnoozeOption } from '@shared/constants/domain';
import { applyQuickChoice, QUICK_SCHEDULE_LABELS, SNOOZE_LABELS } from '@shared/utils/schedule';
import { isoToLocalInput } from '../../utils/datetime';
import { DateTimeField } from '../ui';

type Choice = QuickSchedule | SnoozeOption;

function labelFor(choice: Choice, snooze: boolean): string {
  if (snooze) return SNOOZE_LABELS[choice as SnoozeOption];
  return QUICK_SCHEDULE_LABELS[choice as QuickSchedule];
}

/**
 * A date and time with quick choices. A quick choice fills the field (counted from now),
 * so the exact time is always visible and can be adjusted: that is the "custom" option.
 * The value is local "yyyy-MM-ddTHH:mm", as the DateTimeField uses.
 */
export function ScheduleField({
  label,
  value,
  onChange,
  choices,
  snooze = false,
  error,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  choices: readonly Choice[];
  snooze?: boolean;
  error?: string;
  autoFocus?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label={`${label}: quick choices`} className="flex flex-wrap gap-1.5">
        {choices.map((choice) => {
          const target = isoToLocalInput(applyQuickChoice(new Date(), choice).toISOString());
          return (
            <button
              key={choice}
              type="button"
              data-autofocus={autoFocus && choice === choices[0] ? true : undefined}
              onClick={() => onChange(isoToLocalInput(applyQuickChoice(new Date(), choice).toISOString()))}
              className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700"
              aria-pressed={value === target}
            >
              {labelFor(choice, snooze)}
            </button>
          );
        })}
      </div>
      <DateTimeField
        label={label}
        required
        hint="Pick a quick choice or set any date and time."
        value={value}
        error={error}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
