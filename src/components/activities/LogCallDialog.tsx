import { useState } from 'react';
import { INTEREST_LEVELS } from '@shared/constants/domain';
import { logCallSchema } from '@shared/schemas/activity';
import { useAsync } from '../../hooks/useAsync';
import { api, errorMessage } from '../../services/api';
import { FollowupFormDialog } from '../followups/FollowupFormDialog';
import { ReminderFormDialog } from '../followups/ReminderFormDialog';
import { Button, DateTimeField, Modal, SelectField, TextAreaField, TextField, useToast } from '../ui';
import { FormModal } from './FormModal';
import { LeadPicker } from './LeadPicker';
import { fieldErrors, useWhenField } from './when';

/** Who is being called. A lead list row has all of this. */
export interface CallLead {
  id: number;
  contactName: string;
  companyName: string;
  mobileNumber: string;
}

const EMPTY = {
  outcome: '',
  interestLevel: '',
  notes: '',
  prospectResponse: '',
  nextAction: '',
  followupRequired: false,
};

/** Records one call attempt. Without `lead`, the user picks one first. Mount it to open it. */
export function LogCallDialog({ lead, onClose, onSaved }: { lead?: CallLead; onClose: () => void; onSaved: () => void }) {
  const settings = useAsync(api.settings.getAll);
  const when = useWhenField();
  const [chosen, setChosen] = useState<CallLead | null>(lead ?? null);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** After a call marked "Follow-up needed": offer to schedule it straight away. */
  const [next, setNext] = useState<null | 'choose' | 'followup' | 'reminder'>(null);
  const toast = useToast();

  const set = <K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: '' }));
  };
  const dirty =
    when.changed || chosen?.id !== lead?.id || (Object.keys(EMPTY) as (keyof typeof EMPTY)[]).some((k) => form[k] !== EMPTY[k]);

  async function save() {
    const parsed = logCallSchema.safeParse({ ...form, leadId: chosen?.id, at: when.toIso() });
    if (!parsed.success) {
      const found = fieldErrors(parsed.error);
      if (!chosen) found['leadId'] = 'Choose the lead you called';
      setErrors(found);
      return;
    }
    setErrors({});
    setFailure(null);
    setSaving(true);
    try {
      await api.calls.create(parsed.data);
      toast.success('Call saved', `${chosen!.contactName}: ${parsed.data.outcome}`);
      onSaved();
      if (parsed.data.followupRequired) setNext('choose');
      else onClose();
    } catch (err) {
      setFailure(errorMessage(err));
      setSaving(false);
    }
  }

  if (next && chosen) {
    const target = { id: chosen.id, contactName: chosen.contactName, companyName: chosen.companyName };
    const title = form.nextAction.trim().slice(0, 200) || `Follow up with ${chosen.contactName}`;
    if (next === 'followup') {
      return (
        <FollowupFormDialog
          lead={target}
          title="Schedule the follow-up"
          defaults={{ type: 'Call', title }}
          onClose={onClose}
          onSaved={onSaved}
        />
      );
    }
    if (next === 'reminder') {
      return <ReminderFormDialog lead={target} defaults={{ type: 'Call', title }} onClose={onClose} onSaved={onSaved} />;
    }
    return (
      <Modal
        open
        size="sm"
        title="Schedule the follow-up?"
        onClose={onClose}
        footer={
          <>
            <Button variant="secondary" onClick={onClose}>
              Not now
            </Button>
            <Button variant="secondary" onClick={() => setNext('reminder')}>
              Add reminder
            </Button>
            <Button data-autofocus onClick={() => setNext('followup')}>
              Add follow-up
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-700">
          The call with {chosen.contactName} is saved and marked &ldquo;Follow-up needed&rdquo;. Add a follow-up (with a
          reminder) or just a reminder now?
        </p>
      </Modal>
    );
  }

  return (
    <FormModal
      title="Log call"
      submitLabel="Save call"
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
            <span className="text-slate-600">
              {chosen.companyName && `, ${chosen.companyName}`}
              {chosen.mobileNumber && <span className="ml-3 select-text">{chosen.mobileNumber}</span>}
            </span>
          </p>
          {!lead && (
            <Button variant="ghost" size="sm" onClick={() => setChosen(null)}>
              Change lead
            </Button>
          )}
        </div>
      ) : (
        <LeadPicker onChoose={setChosen} error={errors['leadId']} />
      )}

      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label="Outcome"
          required
          data-autofocus={lead ? true : undefined}
          placeholder="Choose an outcome"
          options={settings.data?.call_outcomes ?? []}
          value={form.outcome}
          error={errors['outcome']}
          onChange={(e) => set('outcome', e.target.value)}
        />
        <DateTimeField
          label="Date and time"
          required
          value={when.value}
          error={errors['at']}
          onChange={(e) => {
            when.setValue(e.target.value);
            setErrors((current) => ({ ...current, at: '' }));
          }}
        />
      </div>
      <TextAreaField
        label="Notes"
        rows={3}
        value={form.notes}
        error={errors['notes']}
        onChange={(e) => set('notes', e.target.value)}
      />
      <TextAreaField
        label="Prospect response"
        rows={2}
        value={form.prospectResponse}
        error={errors['prospectResponse']}
        onChange={(e) => set('prospectResponse', e.target.value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label="Interest level"
          placeholder="Not recorded"
          options={INTEREST_LEVELS}
          value={form.interestLevel}
          onChange={(e) => set('interestLevel', e.target.value)}
        />
        <TextField
          label="Next action"
          value={form.nextAction}
          error={errors['nextAction']}
          onChange={(e) => set('nextAction', e.target.value)}
        />
      </div>
      <label className="flex items-center gap-2 text-sm text-slate-800">
        <input
          type="checkbox"
          checked={form.followupRequired}
          onChange={(e) => set('followupRequired', e.target.checked)}
          className="h-4 w-4 accent-brand-600"
        />
        Follow-up needed
      </label>
    </FormModal>
  );
}
