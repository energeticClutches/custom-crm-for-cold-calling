import { useRef, useState } from 'react';
import { TEMPLATE_CATEGORIES, type TemplateKind } from '@shared/constants/domain';
import { templateFieldsSchema } from '@shared/schemas/template';
import type { Template } from '@shared/types/templates';
import { PLACEHOLDERS } from '@shared/utils/placeholders';
import { api, errorMessage } from '../../services/api';
import { FormModal } from '../activities/FormModal';
import { fieldErrors } from '../activities/when';
import { SelectField, TextAreaField, TextField, useToast } from '../ui';

export const KIND_LABELS: Record<TemplateKind, string> = { email: 'Email', whatsapp: 'WhatsApp' };

/** Creates a template, or edits one (`existing`). */
export function TemplateFormDialog({
  kind,
  existing,
  onClose,
  onSaved,
}: {
  kind: TemplateKind;
  existing?: Template;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [initial] = useState(() => ({
    name: existing?.name ?? '',
    category: existing?.category ?? '',
    subject: existing?.subject ?? '',
    body: existing?.body ?? '',
  }));
  const [form, setForm] = useState(initial);
  type Key = keyof typeof initial;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const body = useRef<HTMLTextAreaElement>(null);

  const set = (key: Key, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: '' }));
  };
  const dirty = (Object.keys(initial) as Key[]).some((k) => form[k] !== initial[k]);

  /** Puts a placeholder where the cursor is in the message. */
  function insert(key: string) {
    const box = body.current;
    const start = box?.selectionStart ?? form.body.length;
    const end = box?.selectionEnd ?? start;
    const token = `{{${key}}}`;
    set('body', form.body.slice(0, start) + token + form.body.slice(end));
    requestAnimationFrame(() => {
      box?.focus();
      box?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  async function save() {
    const parsed = templateFieldsSchema.safeParse({ ...form, kind, subject: kind === 'email' ? form.subject : '' });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setFailure(null);
    setSaving(true);
    try {
      if (existing) await api.templates.update({ id: existing.id, template: parsed.data });
      else await api.templates.create(parsed.data);
      toast.success(existing ? 'Template updated' : 'Template saved', parsed.data.name);
      onSaved();
      onClose();
    } catch (err) {
      setFailure(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <FormModal
      title={`${existing ? 'Edit' : 'New'} ${KIND_LABELS[kind]} template`}
      submitLabel={existing ? 'Save changes' : 'Save template'}
      dirty={dirty}
      saving={saving}
      error={failure}
      onSubmit={() => void save()}
      onClose={onClose}
    >
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Name"
          required
          data-autofocus
          value={form.name}
          error={errors['name']}
          onChange={(e) => set('name', e.target.value)}
        />
        <SelectField
          label="Category"
          required
          placeholder="Choose a category"
          options={TEMPLATE_CATEGORIES}
          value={form.category}
          error={errors['category']}
          onChange={(e) => set('category', e.target.value)}
        />
      </div>
      {kind === 'email' && (
        <TextField
          label="Subject"
          required
          value={form.subject}
          error={errors['subject']}
          onChange={(e) => set('subject', e.target.value)}
        />
      )}
      <TextAreaField
        ref={body}
        label="Message"
        required
        rows={9}
        value={form.body}
        error={errors['body']}
        onChange={(e) => set('body', e.target.value)}
      />
      <div role="group" aria-label="Insert a placeholder" className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-slate-500">Insert from the lead:</span>
        {PLACEHOLDERS.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => insert(p.key)}
            className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700"
          >
            {p.label}
          </button>
        ))}
      </div>
    </FormModal>
  );
}
