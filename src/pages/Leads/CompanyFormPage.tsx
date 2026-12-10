import { useCallback, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { companyInputSchema, type CompanyInput } from '@shared/schemas/lead';
import { useUnsavedChangesGuard } from '../../components/leads/useUnsavedChangesGuard';
import { Button, Card, ErrorState, LoadingState, TextAreaField, TextField, useToast } from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { api, errorMessage } from '../../services/api';

const EMPTY: CompanyInput = { name: '', website: '', industry: '', location: '', address: '', description: '' };

async function loadCompany(id: number | null): Promise<CompanyInput> {
  if (id === null) return EMPTY;
  const { company } = await api.companies.get(id);
  const { id: _id, archived: _archived, ...fields } = company;
  return fields;
}

export function CompanyFormPage() {
  const { id } = useParams();
  const companyId = id === undefined ? null : Number(id);
  const data = useAsync(useCallback(() => loadCompany(companyId), [companyId]));

  if (data.error) return <ErrorState message={data.error} />;
  if (!data.data) return <LoadingState />;
  return <CompanyForm companyId={companyId} initial={data.data} />;
}

function CompanyForm({ companyId, initial }: { companyId: number | null; initial: CompanyInput }) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();
  const guard = useUnsavedChangesGuard(JSON.stringify(form) !== JSON.stringify(initial));

  const field = (key: keyof CompanyInput) => ({
    value: form[key],
    error: errors[key],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = companyInputSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.'), i.message])));
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const { id } =
        companyId === null
          ? await api.companies.create(parsed.data)
          : await api.companies.update({ id: companyId, company: parsed.data });
      toast.success(companyId === null ? 'Company added' : 'Company saved', parsed.data.name);
      guard.allowLeave();
      navigate(`/leads/companies/${id}`, { replace: true });
    } catch (err) {
      toast.error('The company was not saved', errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-5">
      <h2 className="text-base font-semibold text-slate-900">{companyId === null ? 'Add company' : 'Edit company'}</h2>
      <Card>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <TextField label="Company name" required {...field('name')} />
          <TextField label="Website" {...field('website')} />
          <TextField label="Industry" {...field('industry')} />
          <TextField label="Location" {...field('location')} />
          <TextAreaField label="Address" rows={3} {...field('address')} />
          <TextAreaField label="Description" rows={3} {...field('description')} />
        </div>
      </Card>
      <div className="flex justify-end gap-2">
        <Button
          variant="secondary"
          onClick={() => navigate(companyId === null ? '/leads/companies' : `/leads/companies/${companyId}`)}
        >
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          {companyId === null ? 'Add company' : 'Save changes'}
        </Button>
      </div>
      {guard.dialog}
    </form>
  );
}
