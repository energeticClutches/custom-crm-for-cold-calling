import { useCallback, useId, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import type { LeadInput } from '@shared/schemas/lead';
import type { Company, DuplicateMatch } from '@shared/types/leads';
import { normalizeName } from '@shared/utils/normalize';
import { DuplicateList } from '../../components/leads/DuplicateList';
import { emptyLead, validateLead } from '../../components/leads/lead-form';
import { useUnsavedChangesGuard } from '../../components/leads/useUnsavedChangesGuard';
import {
  Button,
  Card,
  DateField,
  ErrorState,
  LoadingState,
  Modal,
  SelectField,
  TextAreaField,
  TextField,
  useToast,
} from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { api, errorMessage } from '../../services/api';

interface FormData {
  initial: LeadInput;
  statuses: string[];
  sources: string[];
  companies: Company[];
}

async function loadForm(leadId: number | null): Promise<FormData> {
  const [settings, companies, detail] = await Promise.all([
    api.settings.getAll(),
    api.companies.options(),
    leadId === null ? null : api.leads.get(leadId),
  ]);
  let initial = emptyLead(settings.lead_statuses);
  let statuses = settings.lead_statuses;
  let sources = settings.lead_sources;
  if (detail) {
    const { lead, company } = detail;
    initial = {
      contactName: lead.contactName,
      designation: lead.designation,
      mobileNumber: lead.mobileNumber,
      alternativeMobile: lead.alternativeMobile,
      email: lead.email,
      linkedinUrl: lead.linkedinUrl,
      leadStatus: lead.leadStatus,
      leadSource: lead.leadSource,
      assignedDate: lead.assignedDate,
      notes: lead.notes,
      company: company ? companyFields(company) : initial.company,
    };
    // Keep the lead's current values selectable even if they were removed from settings.
    if (!statuses.includes(lead.leadStatus)) statuses = [...statuses, lead.leadStatus];
    if (lead.leadSource && !sources.includes(lead.leadSource)) sources = [...sources, lead.leadSource];
  }
  return { initial, statuses, sources, companies };
}

function companyFields(c: Company): LeadInput['company'] {
  const { archived: _archived, ...fields } = c;
  return fields;
}

const DETAIL_KEYS = ['website', 'industry', 'location', 'address', 'description'] as const;
const nameKey = (name: string) => normalizeName(name) ?? name.trim().toLowerCase();

/**
 * Applies a typed company name. Matching a saved company fills in its details; typing
 * away from it removes the details that came from it, but keeps anything typed by hand.
 */
function withCompanyName(current: LeadInput['company'], name: string, companies: Company[]): LeadInput['company'] {
  const match = name.trim() ? companies.find((c) => nameKey(c.name) === nameKey(name)) : undefined;
  if (match && match.id === current.id) return { ...current, name };
  const previous = companies.find((c) => c.id === current.id);
  const next = { ...current, id: match?.id ?? null, name };
  for (const key of DETAIL_KEYS) {
    const typed = previous && current[key] === previous[key] ? '' : current[key];
    next[key] = typed || (match?.[key] ?? '');
  }
  return next;
}

export function LeadFormPage() {
  const { id } = useParams();
  const leadId = id === undefined ? null : Number(id);
  const data = useAsync(useCallback(() => loadForm(leadId), [leadId]));

  if (data.error) return <ErrorState message={data.error} />;
  if (!data.data) return <LoadingState />;
  return <LeadForm leadId={leadId} {...data.data} />;
}

function LeadForm({ leadId, initial, statuses, sources, companies }: FormData & { leadId: number | null }) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [matches, setMatches] = useState<DuplicateMatch[]>([]);
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();
  const companyListId = useId();
  const guard = useUnsavedChangesGuard(JSON.stringify(form) !== JSON.stringify(initial));

  const set = <K extends keyof LeadInput>(key: K, value: LeadInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setCompany = (key: keyof LeadInput['company'], value: string) =>
    setForm((f) => ({ ...f, company: { ...f.company, [key]: value } }));

  const text = (key: Exclude<keyof LeadInput, 'company'>) => ({
    value: form[key],
    error: errors[key],
    onChange: (e: { target: { value: string } }) => set(key, e.target.value),
  });
  const companyText = (key: (typeof DETAIL_KEYS)[number]) => ({
    value: form.company[key],
    error: errors[`company.${key}`],
    onChange: (e: { target: { value: string } }) => setCompany(key, e.target.value),
  });

  async function save(allowDuplicate: boolean) {
    const { data, errors: problems } = validateLead(form);
    setErrors(problems);
    if (!data) {
      toast.error('Please check the highlighted fields');
      return;
    }
    setSaving(true);
    try {
      const result =
        leadId === null
          ? await api.leads.create({ lead: data, allowDuplicate })
          : await api.leads.update({ id: leadId, lead: data, allowDuplicate });
      if (result.status === 'duplicates') {
        setMatches(result.matches);
        return;
      }
      toast.success(leadId === null ? 'Lead added' : 'Lead saved', data.contactName);
      guard.allowLeave();
      navigate(`/leads/${result.id}`, { replace: true });
    } catch (err) {
      toast.error('The lead was not saved', errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void save(false);
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <h2 className="text-base font-semibold text-slate-900">{leadId === null ? 'Add lead' : 'Edit lead'}</h2>

      <Card title="Contact">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <TextField label="Contact name" required maxLength={120} {...text('contactName')} />
          <TextField label="Designation" maxLength={120} {...text('designation')} />
          <TextField label="Mobile number" inputMode="tel" {...text('mobileNumber')} />
          <TextField label="Alternative number" inputMode="tel" {...text('alternativeMobile')} />
          <TextField label="Email" {...text('email')} />
          <TextField label="LinkedIn URL" {...text('linkedinUrl')} />
        </div>
      </Card>

      <Card title="Company">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <TextField
            label="Company name"
            list={companyListId}
            autoComplete="off"
            value={form.company.name}
            error={errors['company.name']}
            hint={form.company.id ? 'Saved company. Changes to its details apply to all of its leads.' : undefined}
            onChange={(e) => set('company', withCompanyName(form.company, e.target.value, companies))}
          />
          <datalist id={companyListId}>
            {companies.map((c) => (
              <option key={c.id} value={c.name} />
            ))}
          </datalist>
          <TextField label="Website" {...companyText('website')} />
          <TextField label="Industry" {...companyText('industry')} />
          <TextField label="Location" {...companyText('location')} />
          <TextAreaField label="Address" rows={2} {...companyText('address')} />
          <TextAreaField label="Description" rows={2} {...companyText('description')} />
        </div>
      </Card>

      <Card title="Lead">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <SelectField label="Status" required options={statuses} {...text('leadStatus')} />
          <SelectField label="Source" placeholder="Not set" options={sources} {...text('leadSource')} />
          <DateField label="Assigned date" {...text('assignedDate')} />
          <TextAreaField label="Notes" containerClassName="md:col-span-3" {...text('notes')} />
        </div>
      </Card>

      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => navigate(leadId === null ? '/leads' : `/leads/${leadId}`)}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          {leadId === null ? 'Add lead' : 'Save changes'}
        </Button>
      </div>

      <Modal
        open={matches.length > 0}
        title="Possible duplicate"
        size="lg"
        onClose={() => setMatches([])}
        dismissible={!saving}
        footer={
          <>
            <Button variant="secondary" data-autofocus onClick={() => setMatches([])} disabled={saving}>
              Go back
            </Button>
            <Button onClick={() => void save(true)} loading={saving}>
              Save as separate lead
            </Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-slate-600">
          This looks like a lead you already have. Nothing has been saved or merged.
        </p>
        <DuplicateList
          matches={matches}
          onOpen={(other) => {
            setMatches([]);
            navigate(`/leads/${other}`);
          }}
        />
      </Modal>
      {guard.dialog}
    </form>
  );
}
