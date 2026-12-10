import { useState } from 'react';
import { QUICK_SCHEDULES, REMINDER_TYPES, type ReminderType } from '@shared/constants/domain';
import { reminderInputSchema } from '@shared/schemas/followup';
import { scheduleProblem } from '@shared/utils/schedule';
import { api, errorMessage } from '../../services/api';
import { localInputToIso } from '../../utils/datetime';
import { FormModal } from '../activities/FormModal';
import { LeadPicker } from '../activities/LeadPicker';
import { fieldErrors } from '../activities/when';
import { Button, SelectField, TextAreaField, TextField, useToast } from '../ui';
import { announceReminderChange } from './changes';
import type { FollowupLead } from './FollowupFormDialog';
import { ScheduleField } from './ScheduleField';

/**
 * A reminder on its own (not part of a follow-up). With `lead` it is about that lead;
 * otherwise a lead can be chosen, or left out for a general reminder.
 */
export function ReminderFormDialog({
  lead,
  defaults,
  onClose,
  onSaved,
}: {
  lead?: FollowupLead;
  defaults?: { title?: string; type?: ReminderType };
  onClose: () => void;
  onSaved?: () => void;
}) {
  const toast = useToast();
  const initial = { type: defaults?.type ?? 'Call', title: defaults?.title ?? '', description: '', when: '' };
  const [form, setForm] = useState(initial);
  const [chosen, setChosen] = useState<FollowupLead | null>(lead ?? null);
  const [picking, setPicking] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (key: keyof typeof initial, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key === 'when' ? 'at' : key]: '' }));
  };
  const dirty = (Object.keys(initial) as (keyof typeof initial)[]).some((k) => form[k] !== initial[k]) || chosen?.id !== lead?.id;

  async function save() {
    const at = localInputToIso(form.when) ?? '';
    const parsed = reminderInputSchema.safeParse({
      leadId: chosen?.id ?? null,
      type: form.type,
      title: form.title,
      description: form.description,
      at,
    });
    const found = parsed.success ? {} : fieldErrors(parsed.error);
    const problem = at ? scheduleProblem(at, new Date()) : null;
    if (problem) found['at'] = problem;
    if (!parsed.success || problem) {
      setErrors(found);
      return;
    }
    setFailure(null);
    setSaving(true);
    try {
      await api.reminders.create(parsed.data);
      toast.success('Reminder set', form.title.trim());
      announceReminderChange();
      onSaved?.();
      onClose();
    } catch (err) {
      setFailure(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <FormModal
      title="Add reminder"
      submitLabel="Set reminder"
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
          {!lead && (
            <Button variant="ghost" size="sm" onClick={() => setChosen(null)}>
              Remove lead
            </Button>
          )}
        </div>
      ) : picking ? (
        <LeadPicker
          onChoose={(l) => {
            setChosen({ id: l.id, contactName: l.contactName, companyName: l.companyName });
            setPicking(false);
          }}
        />
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">
          Not about a particular lead.
          <Button variant="ghost" size="sm" onClick={() => setPicking(true)}>
            Choose a lead
          </Button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label="Category"
          required
          options={REMINDER_TYPES}
          value={form.type}
          onChange={(e) => set('type', e.target.value)}
        />
        <TextField
          label="Title"
          required
          data-autofocus
          value={form.title}
          error={errors['title']}
          onChange={(e) => set('title', e.target.value)}
        />
      </div>
      <TextAreaField
        label="Description"
        rows={2}
        value={form.description}
        error={errors['description']}
        onChange={(e) => set('description', e.target.value)}
      />
      <ScheduleField
        label="Remind me at"
        choices={QUICK_SCHEDULES}
        value={form.when}
        error={errors['at']}
        onChange={(v) => set('when', v)}
      />
    </FormModal>
  );
}
