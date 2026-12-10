import { useState } from 'react';
import { MEETING_STATUSES, OPEN_MEETING_STATUSES, type MeetingReminderChoice } from '@shared/constants/domain';
import { meetingFieldsSchema } from '@shared/schemas/meeting';
import type { MeetingItem } from '@shared/types/meetings';
import { api, errorMessage } from '../../services/api';
import { isoToLocalInput, localInputToIso } from '../../utils/datetime';
import { FormModal } from '../activities/FormModal';
import { LeadPicker } from '../activities/LeadPicker';
import { fieldErrors } from '../activities/when';
import { announceReminderChange } from '../followups/changes';
import type { FollowupLead } from '../followups/FollowupFormDialog';
import { Button, DateTimeField, SelectField, TextAreaField, TextField, useToast } from '../ui';

export const REMINDER_CHOICE_LABELS: Record<MeetingReminderChoice, string> = {
  none: 'No reminder',
  '0': 'At the meeting time',
  '10': '10 minutes before',
  '30': '30 minutes before',
  '60': '1 hour before',
  '1440': '1 day before',
  keep: 'Keep the time it is set for',
};

/** Schedules a meeting, or edits one (`existing`). Without `lead` the user picks one first. */
export function MeetingFormDialog({
  lead,
  existing,
  onClose,
}: {
  lead?: FollowupLead;
  existing?: MeetingItem;
  onClose: () => void;
}) {
  const toast = useToast();
  const [initial] = useState(() => ({
    title: existing?.title ?? '',
    when: existing ? isoToLocalInput(existing.at) : '',
    platform: existing?.platform ?? '',
    link: existing?.link ?? '',
    purpose: existing?.purpose ?? '',
    notes: existing?.notes ?? '',
    status: existing?.status ?? 'Scheduled',
    reminder: existing?.reminderChoice ?? '30',
  }));
  const [form, setForm] = useState(initial);
  type Key = keyof typeof initial;
  const [chosen, setChosen] = useState<FollowupLead | null>(
    lead ?? (existing ? { id: existing.leadId, contactName: existing.contactName, companyName: existing.companyName } : null),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (key: Key, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key === 'when' ? 'at' : key]: '' }));
  };
  const dirty =
    (Object.keys(initial) as Key[]).some((k) => form[k] !== initial[k]) || (!lead && !existing && chosen !== null);
  const open = (OPEN_MEETING_STATUSES as readonly string[]).includes(form.status);
  const reminderChoices = (Object.keys(REMINDER_CHOICE_LABELS) as MeetingReminderChoice[]).filter(
    (c) => c !== 'keep' || existing?.reminderChoice === 'keep',
  );

  async function save() {
    const { when, ...rest } = form;
    // An untouched time keeps its stored value, seconds and all.
    const at = existing && when === initial.when ? existing.at : (localInputToIso(when) ?? '');
    const parsed = meetingFieldsSchema.safeParse({ ...rest, at, reminder: open ? form.reminder : 'none' });
    if (!parsed.success || !chosen) {
      const found = parsed.success ? {} : fieldErrors(parsed.error);
      if (!chosen) found['leadId'] = 'Choose the lead you are meeting';
      setErrors(found);
      return;
    }
    setErrors({});
    setFailure(null);
    setSaving(true);
    try {
      if (existing) await api.meetings.update({ id: existing.id, meeting: parsed.data });
      else await api.meetings.create({ ...parsed.data, leadId: chosen.id });
      toast.success(existing ? 'Meeting updated' : 'Meeting saved', `${chosen.contactName}: ${parsed.data.title}`);
      announceReminderChange();
      onClose();
    } catch (err) {
      setFailure(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <FormModal
      title={existing ? 'Edit meeting' : 'Schedule meeting'}
      submitLabel={existing ? 'Save changes' : 'Save meeting'}
      dirty={dirty}
      saving={saving}
      error={failure}
      onSubmit={() => void save()}
      onClose={onClose}
    >
      {chosen ? (
        <div className="flex items-center justify-between gap-3 rounded-md bg-slate-50 px-3 py-2 text-sm">
          <p>
            <span className="font-medium text-slate-900">{chosen.contactName}</span>
            {chosen.companyName && <span className="text-slate-600">, {chosen.companyName}</span>}
          </p>
          {!lead && !existing && (
            <Button variant="ghost" size="sm" onClick={() => setChosen(null)}>
              Change lead
            </Button>
          )}
        </div>
      ) : (
        <LeadPicker
          onChoose={(l) => setChosen({ id: l.id, contactName: l.contactName, companyName: l.companyName })}
          error={errors['leadId']}
        />
      )}
      <TextField
        label="Title"
        required
        data-autofocus={chosen ? true : undefined}
        placeholder="For example: Product walkthrough"
        value={form.title}
        error={errors['title']}
        onChange={(e) => set('title', e.target.value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <DateTimeField
          label="Date and time"
          required
          value={form.when}
          error={errors['at']}
          onChange={(e) => set('when', e.target.value)}
        />
        <SelectField
          label="Status"
          required
          options={MEETING_STATUSES}
          value={form.status}
          onChange={(e) => set('status', e.target.value)}
        />
        <TextField
          label="Platform"
          placeholder="Google Meet, Zoom, phone, in person"
          value={form.platform}
          error={errors['platform']}
          onChange={(e) => set('platform', e.target.value)}
        />
        <TextField
          label="Meeting link"
          value={form.link}
          error={errors['link']}
          onChange={(e) => set('link', e.target.value)}
        />
      </div>
      <TextAreaField
        label="Purpose"
        rows={2}
        value={form.purpose}
        error={errors['purpose']}
        onChange={(e) => set('purpose', e.target.value)}
      />
      <TextAreaField
        label="Notes"
        rows={3}
        value={form.notes}
        error={errors['notes']}
        onChange={(e) => set('notes', e.target.value)}
      />
      {open && (
        <SelectField
          label="Reminder"
          options={reminderChoices.map((value) => ({ value, label: REMINDER_CHOICE_LABELS[value] }))}
          value={form.reminder}
          onChange={(e) => set('reminder', e.target.value)}
        />
      )}
    </FormModal>
  );
}
