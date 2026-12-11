import { useCallback, useState } from 'react';
import { PRIORITIES, QUICK_SCHEDULES, type Priority } from '@shared/constants/domain';
import { createFollowupSchema, followupFieldsSchema } from '@shared/schemas/followup';
import type { FollowupItem } from '@shared/types/followups';
import { leadTimeLabel, scheduleProblem } from '@shared/utils/schedule';
import { useAsync } from '../../hooks/useAsync';
import { api, errorMessage } from '../../services/api';
import { isoToLocalInput, localInputToIso } from '../../utils/datetime';
import { FormModal } from '../activities/FormModal';
import { LeadPicker } from '../activities/LeadPicker';
import { fieldErrors } from '../activities/when';
import { Button, SelectField, TextAreaField, TextField, useToast } from '../ui';
import { announceReminderChange } from './changes';
import { ScheduleField } from './ScheduleField';

export interface FollowupLead {
  id: number;
  contactName: string;
  companyName: string;
}

interface Form {
  type: string;
  title: string;
  description: string;
  priority: Priority;
  when: string;
  remind: boolean;
}

/**
 * Adds a follow-up, or edits one (`existing`). Without `lead` the user picks one first.
 * A follow-up has at most one reminder; editing updates it instead of adding another.
 */
export function FollowupFormDialog({
  lead,
  existing,
  defaults,
  title: dialogTitle,
  onClose,
  onSaved,
}: {
  lead?: FollowupLead;
  existing?: FollowupItem;
  defaults?: Partial<Form>;
  title?: string;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const settings = useAsync(api.settings.getAll);
  const toast = useToast();
  const [initial] = useState<Form>(() =>
    existing
      ? {
          type: existing.type,
          title: existing.title,
          description: existing.description,
          priority: (PRIORITIES as readonly string[]).includes(existing.priority) ? (existing.priority as Priority) : 'Medium',
          when: isoToLocalInput(existing.scheduledAt),
          remind: existing.reminder !== null && ['Upcoming', 'Due', 'Overdue', 'Snoozed'].includes(existing.reminder.state),
        }
      : { type: 'Call', title: '', description: '', priority: 'Medium', when: '', remind: true, ...defaults },
  );
  const [form, setForm] = useState<Form>(initial);
  const [chosen, setChosen] = useState<FollowupLead | null>(
    lead ?? (existing ? { id: existing.leadId, contactName: existing.contactName, companyName: existing.companyName } : null),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = useCallback(<K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key === 'when' ? 'scheduledAt' : key]: '' }));
  }, []);
  const dirty = (Object.keys(initial) as (keyof Form)[]).some((k) => form[k] !== initial[k]) || (!lead && !existing && chosen !== null);

  // Only the categories in Settings can be chosen, plus the one an existing follow-up has.
  const categories = settings.data?.followup_categories ?? [];
  const type = existing || categories.length === 0 || categories.includes(form.type) ? form.type : categories[0]!;
  const leadTime = settings.data?.reminder_lead_time_minutes ?? 0;

  async function save() {
    const scheduledAt = localInputToIso(form.when) ?? '';
    const fields = {
      type,
      title: form.title,
      description: form.description,
      priority: form.priority,
      scheduledAt,
      remind: form.remind,
    };
    const parsed = existing
      ? followupFieldsSchema.safeParse(fields)
      : createFollowupSchema.safeParse({ ...fields, leadId: chosen?.id });
    const found = parsed.success ? {} : fieldErrors(parsed.error);
    if (!chosen) found['leadId'] = 'Choose the lead';
    const timeChanged = !existing || form.when !== initial.when;
    if (scheduledAt && timeChanged) {
      const problem = scheduleProblem(scheduledAt, new Date());
      if (problem) found['scheduledAt'] = problem;
    }
    if (!parsed.success || Object.keys(found).length > 0) {
      setErrors(found);
      return;
    }
    setErrors({});
    setFailure(null);
    setSaving(true);
    try {
      if (existing) await api.followups.update({ id: existing.id, followup: followupFieldsSchema.parse(fields) });
      else await api.followups.create(createFollowupSchema.parse({ ...fields, leadId: chosen!.id }));
      toast.success(existing ? 'Follow-up updated' : 'Follow-up scheduled', `${chosen!.contactName}: ${form.title.trim()}`);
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
      title={dialogTitle ?? (existing ? 'Edit follow-up' : 'Add follow-up')}
      submitLabel={existing ? 'Save changes' : 'Schedule follow-up'}
      dirty={dirty}
      saving={saving}
      error={failure ?? settings.error}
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
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label="Type"
          required
          options={categories.includes(type) || !type ? categories : [type, ...categories]}
          value={type}
          error={errors['type']}
          onChange={(e) => set('type', e.target.value)}
        />
        <SelectField
          label="Priority"
          required
          options={PRIORITIES}
          value={form.priority}
          onChange={(e) => set('priority', e.target.value as Priority)}
        />
      </div>
      <TextField
        label="Title"
        required
        data-autofocus={chosen ? true : undefined}
        placeholder="For example: Call back about the quote"
        value={form.title}
        error={errors['title']}
        onChange={(e) => set('title', e.target.value)}
      />
      <TextAreaField
        label="Description"
        rows={2}
        value={form.description}
        error={errors['description']}
        onChange={(e) => set('description', e.target.value)}
      />
      <ScheduleField
        label="Scheduled for"
        choices={QUICK_SCHEDULES}
        value={form.when}
        error={errors['scheduledAt']}
        onChange={(v) => set('when', v)}
      />
      <label className="flex items-center gap-2 text-sm text-slate-800">
        <input
          type="checkbox"
          checked={form.remind}
          onChange={(e) => set('remind', e.target.checked)}
          className="h-4 w-4 accent-brand-600"
        />
        {leadTime === 0 ? 'Remind me at this time' : `Remind me ${leadTimeLabel(leadTime)}`}
      </label>
    </FormModal>
  );
}
