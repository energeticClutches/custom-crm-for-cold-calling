import { useState } from 'react';
import { Copy } from 'lucide-react';
import type { Template } from '@shared/types/templates';
import {
  fillParts,
  fillTemplate,
  findPlaceholders,
  isKnownPlaceholder,
  leadPlaceholderValues,
  missingPlaceholders,
  placeholderLabel,
  placeholderValue,
  type PlaceholderValues,
} from '@shared/utils/placeholders';
import { api, errorMessage } from '../../services/api';
import { FormModal } from '../activities/FormModal';
import { LeadPicker } from '../activities/LeadPicker';
import { Button, TextField } from '../ui';

/** The text with placeholders that still have no value highlighted. */
function Filled({ text, values }: { text: string; values: PlaceholderValues }) {
  return (
    <>
      {fillParts(text, values).map((part, i) =>
        part.missing ? (
          <mark key={i} className="rounded bg-amber-200 px-0.5 text-amber-900">
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  );
}

/**
 * Preview a template filled from a lead, correct any value by hand, and copy the result.
 * Nothing is sent and the template itself is not changed.
 */
export function UseTemplateDialog({ template, onClose }: { template: Template; onClose: () => void }) {
  const [lead, setLead] = useState<{ name: string; values: PlaceholderValues } | null>(null);
  const [typed, setTyped] = useState<PlaceholderValues>({});
  /** True while something typed here has not been copied yet. */
  const [uncopied, setUncopied] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  /** Said inside the dialog, where notifications cannot reach. */
  const [copied, setCopied] = useState<string | null>(null);
  const [askingToChangeLead, setAskingToChangeLead] = useState(false);

  const texts = [template.subject, template.body];
  const used = findPlaceholders(...texts);
  const values: PlaceholderValues = { ...lead?.values, ...typed };
  const hasTyped = Object.values(typed).some((value) => value.trim());
  const missing = missingPlaceholders(values, ...texts);

  async function choose(id: number) {
    setFailure(null);
    try {
      const detail = await api.leads.get(id);
      setLead({ name: detail.lead.contactName, values: leadPlaceholderValues(detail.lead, detail.company) });
      // Anything typed before the lead was picked is kept, over the lead's own value.
      setTyped((t) => Object.fromEntries(Object.entries(t).filter(([, value]) => value.trim())));
      setCopied(null);
    } catch (err) {
      setFailure(errorMessage(err));
    }
  }

  /** Typed values belong to the lead they were typed for, so a new lead starts empty. */
  function changeLead() {
    setAskingToChangeLead(false);
    setLead(null);
    setTyped({});
    setUncopied(false);
    setCopied(null);
  }

  async function copy(what: 'Subject' | 'Message') {
    setFailure(null);
    try {
      await api.copyText(fillTemplate(what === 'Subject' ? template.subject : template.body, values));
      setUncopied(false);
      const left = missingPlaceholders(values, what === 'Subject' ? template.subject : template.body);
      setCopied(
        left.length > 0
          ? `${what} copied with gaps. Still to fill in: ${left.map(placeholderLabel).join(', ')}.`
          : `${what} copied. Paste it wherever you want to send it from.`,
      );
    } catch (err) {
      setFailure(errorMessage(err));
    }
  }

  return (
    <FormModal
      title={template.name}
      submitLabel="Copy message"
      cancelLabel="Close"
      dirty={uncopied}
      saving={false}
      error={failure}
      onSubmit={() => void copy('Message')}
      onClose={onClose}
    >
      {lead ? (
        <div className="flex items-center justify-between gap-3 rounded-md bg-slate-50 px-3 py-2 text-sm">
          <p>
            Filled for <span className="font-medium text-slate-900">{lead.name}</span>
          </p>
          <Button variant="ghost" size="sm" onClick={() => (uncopied && hasTyped ? setAskingToChangeLead(true) : changeLead())}>
            Change lead
          </Button>
        </div>
      ) : (
        <LeadPicker onChoose={(l) => void choose(l.id)} />
      )}

      {askingToChangeLead && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <p className="mr-auto">Changing the lead discards what you typed.</p>
          <Button variant="secondary" size="sm" autoFocus onClick={() => setAskingToChangeLead(false)}>
            Keep editing
          </Button>
          <Button variant="danger" size="sm" onClick={changeLead}>
            Discard and change lead
          </Button>
        </div>
      )}

      {lead && missing.length > 0 && (
        <p role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          No value for {missing.map(placeholderLabel).join(', ')}. Type it below, or it is copied as written.
        </p>
      )}

      {used.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          {used.map((key) => (
            <TextField
              key={key}
              label={placeholderLabel(key)}
              value={placeholderValue(values, key)}
              hint={
                !isKnownPlaceholder(key)
                  ? 'Not filled from the lead. Type it here.'
                  : lead && !placeholderValue(values, key).trim()
                    ? 'Missing for this lead'
                    : undefined
              }
              onChange={(e) => {
                setTyped((t) => ({ ...t, [key]: e.target.value }));
                setUncopied(true);
                setCopied(null);
              }}
            />
          ))}
        </div>
      )}

      {copied && (
        <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {copied}
        </p>
      )}

      <section aria-label="Preview" className="rounded-md border border-slate-200">
        {template.kind === 'email' && (
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-3 py-2">
            <p className="min-w-0 text-sm font-medium break-words text-slate-900 select-text">
              <Filled text={template.subject} values={values} />
            </p>
            <Button variant="secondary" size="sm" icon={<Copy size={13} aria-hidden="true" />} onClick={() => void copy('Subject')}>
              Copy subject
            </Button>
          </div>
        )}
        <p className="max-h-64 overflow-y-auto px-3 py-2 text-sm break-words whitespace-pre-wrap text-slate-800 select-text">
          <Filled text={template.body} values={values} />
        </p>
      </section>
    </FormModal>
  );
}
