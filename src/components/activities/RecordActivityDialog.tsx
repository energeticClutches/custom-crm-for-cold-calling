import { useState } from 'react';
import { MANUAL_ACTIVITY_TYPES, type ManualActivityType } from '@shared/constants/domain';
import { recordActivitySchema } from '@shared/schemas/activity';
import { api, errorMessage } from '../../services/api';
import { DateTimeField, SelectField, TextAreaField, TextField, useToast } from '../ui';
import { FormModal } from './FormModal';
import { fieldErrors, useWhenField } from './when';

/** Records an email, WhatsApp or LinkedIn message, or a note. Mount it to open it. */
export function RecordActivityDialog({
  leadId,
  contactName,
  onClose,
  onSaved,
}: {
  leadId: number;
  contactName: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const when = useWhenField();
  const [type, setType] = useState<ManualActivityType>('Email');
  const [summary, setSummary] = useState('');
  const [details, setDetails] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const isNote = type === 'Note';

  async function save() {
    const parsed = recordActivitySchema.safeParse({
      leadId,
      type,
      at: when.toIso(),
      summary: isNote ? '' : summary,
      details,
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setFailure(null);
    setSaving(true);
    try {
      await api.activities.create(parsed.data);
      toast.success(isNote ? 'Note saved' : `${type} recorded`, contactName);
      onSaved();
      onClose();
    } catch (err) {
      setFailure(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <FormModal
      title={`Add record for ${contactName}`}
      submitLabel="Save record"
      dirty={when.changed || summary !== '' || details !== ''}
      saving={saving}
      error={failure}
      onSubmit={() => void save()}
      onClose={onClose}
    >
      <p className="text-sm text-slate-600">
        Keeps a note of something you did elsewhere. Nothing is sent, and records cannot be changed afterwards.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label="Type"
          data-autofocus
          options={MANUAL_ACTIVITY_TYPES}
          value={type}
          onChange={(e) => {
            setType(e.target.value as ManualActivityType);
            setErrors({});
          }}
        />
        <DateTimeField
          label="Date and time"
          required
          value={when.value}
          error={errors['at']}
          onChange={(e) => when.setValue(e.target.value)}
        />
      </div>
      {!isNote && (
        <TextField
          label="Summary"
          required
          placeholder="For example: sent the company profile"
          value={summary}
          error={errors['summary']}
          onChange={(e) => setSummary(e.target.value)}
        />
      )}
      <TextAreaField
        label={isNote ? 'Note' : 'Details'}
        required={isNote}
        value={details}
        error={errors['details']}
        onChange={(e) => setDetails(e.target.value)}
      />
    </FormModal>
  );
}
