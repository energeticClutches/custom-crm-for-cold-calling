import { format } from 'date-fns';
import { SNOOZE_OPTIONS } from '@shared/constants/domain';
import { LEAD_TIME_CHOICES } from '@shared/constants/settings';
import type { Settings, UpdateSettingInput } from '@shared/schemas/settings';
import { leadTimeLabel, SNOOZE_LABELS, SNOOZE_MINUTES } from '@shared/utils/schedule';
import { Card, SelectField, useToast } from '../../components/ui';
import { announceSettingsChange } from '../../hooks/settings-changes';
import { api, errorMessage } from '../../services/api';

const DATE_FORMATS: Settings['date_format'][] = ['dd MMM yyyy', 'dd/MM/yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd'];
const TIME_FORMATS: Settings['time_format'][] = ['hh:mm a', 'HH:mm'];
// The 31st at 21:45 shows which part is the day and whether the clock is 24-hour.
const EXAMPLE = new Date(2026, 11, 31, 21, 45);

function Toggle({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-slate-800">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-brand-600"
      />
      {label}
    </label>
  );
}

/** Settings with a single value. Each change is saved as soon as it is made. */
export function PreferencesCards({ settings, onChanged }: { settings: Settings; onChanged: () => void }) {
  const toast = useToast();

  async function save(change: UpdateSettingInput) {
    try {
      await api.settings.update(change);
      announceSettingsChange();
      onChanged();
      toast.success('Setting saved');
    } catch (err) {
      toast.error('Setting was not saved', errorMessage(err));
    }
  }

  const snoozeChoices = SNOOZE_OPTIONS.map((o) => ({ value: String(SNOOZE_MINUTES[o]), label: SNOOZE_LABELS[o] }));
  const leadTimes: number[] = [...LEAD_TIME_CHOICES];
  if (!leadTimes.includes(settings.reminder_lead_time_minutes)) leadTimes.push(settings.reminder_lead_time_minutes);

  return (
    <>
      <Card title="Date and time" description="How dates and times are shown and exported.">
        <div className="grid max-w-xl grid-cols-2 gap-3">
          <SelectField
            label="Date format"
            value={settings.date_format}
            options={DATE_FORMATS.map((f) => ({ value: f, label: format(EXAMPLE, f) }))}
            onChange={(e) => void save({ key: 'date_format', value: e.target.value as Settings['date_format'] })}
          />
          <SelectField
            label="Time format"
            value={settings.time_format}
            options={TIME_FORMATS.map((f) => ({ value: f, label: format(EXAMPLE, f) }))}
            onChange={(e) => void save({ key: 'time_format', value: e.target.value as Settings['time_format'] })}
          />
        </div>
      </Card>

      <Card
        title="Notifications"
        description="Alerts inside the app always appear. Reminders alert only while the app is open or minimised."
      >
        <div className="flex flex-col gap-2">
          <Toggle
            label="Show Windows notifications for reminders"
            checked={settings.notifications_enabled}
            onChange={(value) => void save({ key: 'notifications_enabled', value })}
          />
          <Toggle
            label="Play a sound with them"
            checked={settings.notification_sound}
            disabled={!settings.notifications_enabled}
            onChange={(value) => void save({ key: 'notification_sound', value })}
          />
          <p className="text-xs text-slate-500">
            If no Windows notification appears, check that notifications are allowed for AI Lead Desk in Windows Settings,
            under System, then Notifications, and that Do not disturb is off.
          </p>
        </div>
      </Card>

      <Card title="Reminder preferences">
        <div className="grid max-w-xl grid-cols-2 gap-3">
          <SelectField
            label="Follow-up reminders alert"
            hint="Applies to follow-ups you save from now on."
            value={String(settings.reminder_lead_time_minutes)}
            options={leadTimes.map((m) => ({ value: String(m), label: leadTimeLabel(m) }))}
            onChange={(e) => void save({ key: 'reminder_lead_time_minutes', value: Number(e.target.value) })}
          />
          <SelectField
            label="Default snooze"
            hint="Preselected when you snooze a reminder."
            value={String(settings.reminder_default_snooze_minutes)}
            options={snoozeChoices}
            onChange={(e) => void save({ key: 'reminder_default_snooze_minutes', value: Number(e.target.value) })}
          />
        </div>
      </Card>
    </>
  );
}
