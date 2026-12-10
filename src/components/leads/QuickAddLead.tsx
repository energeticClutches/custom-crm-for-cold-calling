import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { useNavigate } from 'react-router';
import type { LeadInput } from '@shared/schemas/lead';
import type { DuplicateMatch } from '@shared/types/leads';
import { api, errorMessage } from '../../services/api';
import { Button, Modal, SelectField, TextField, useToast } from '../ui';
import { DuplicateList } from './DuplicateList';
import { emptyLead, validateLead } from './lead-form';

/** Top bar button: add a lead with just the essentials. The rest can be filled in later. */
export function QuickAddLead() {
  const [form, setForm] = useState<LeadInput | null>(null);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [matches, setMatches] = useState<DuplicateMatch[]>([]);
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();

  async function openForm() {
    try {
      const settings = await api.settings.getAll();
      setStatuses(settings.lead_statuses);
      setErrors({});
      setMatches([]);
      setForm(emptyLead(settings.lead_statuses));
    } catch (err) {
      toast.error('Could not open the form', errorMessage(err));
    }
  }

  const close = () => setForm(null);

  function change(patch: Partial<LeadInput>) {
    setForm((f) => (f ? { ...f, ...patch } : f));
    setMatches([]);
  }

  async function save(allowDuplicate: boolean) {
    if (!form) return;
    const { data, errors: problems } = validateLead(form);
    setErrors(problems);
    if (!data) return;
    setSaving(true);
    try {
      const result = await api.leads.create({ lead: data, allowDuplicate });
      if (result.status === 'duplicates') {
        setMatches(result.matches);
      } else {
        toast.success('Lead added', data.contactName);
        close();
        navigate(`/leads/${result.id}`);
      }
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
    <>
      <Button size="sm" icon={<Plus size={14} aria-hidden="true" />} onClick={openForm}>
        Quick add
      </Button>
      <Modal
        open={form !== null}
        title="Quick add lead"
        onClose={close}
        dismissible={!saving}
        footer={
          <>
            <Button variant="secondary" onClick={close} disabled={saving}>
              Cancel
            </Button>
            {matches.length > 0 ? (
              <Button onClick={() => void save(true)} loading={saving}>
                Save as separate lead
              </Button>
            ) : (
              <Button type="submit" form="quick-add" loading={saving}>
                Save lead
              </Button>
            )}
          </>
        }
      >
        {form && (
          <form id="quick-add" onSubmit={submit} noValidate className="flex flex-col gap-3">
            <TextField
              label="Contact name"
              required
              data-autofocus
              value={form.contactName}
              error={errors['contactName']}
              onChange={(e) => change({ contactName: e.target.value })}
            />
            <TextField
              label="Company name"
              value={form.company.name}
              error={errors['company.name']}
              onChange={(e) => change({ company: { ...form.company, name: e.target.value } })}
            />
            <div className="grid grid-cols-2 gap-3">
              <TextField
                label="Mobile number"
                inputMode="tel"
                value={form.mobileNumber}
                error={errors['mobileNumber']}
                onChange={(e) => change({ mobileNumber: e.target.value })}
              />
              <TextField
                label="Email"
                value={form.email}
                error={errors['email']}
                onChange={(e) => change({ email: e.target.value })}
              />
            </div>
            <SelectField
              label="Status"
              options={statuses}
              value={form.leadStatus}
              onChange={(e) => change({ leadStatus: e.target.value })}
            />
            {matches.length > 0 && (
              <div role="alert">
                <p className="mb-2 text-sm font-medium text-slate-900">This looks like a lead you already have.</p>
                <DuplicateList
                  matches={matches}
                  onOpen={(id) => {
                    close();
                    navigate(`/leads/${id}`);
                  }}
                />
              </div>
            )}
          </form>
        )}
      </Modal>
    </>
  );
}
