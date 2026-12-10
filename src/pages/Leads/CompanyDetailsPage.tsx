import { useCallback, useState } from 'react';
import { Archive, ArchiveRestore, ArrowLeft, Pencil } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import type { LeadListItem } from '@shared/types/leads';
import {
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  ErrorState,
  LoadingState,
  StatusBadge,
  useToast,
  type Column,
} from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { api, errorMessage } from '../../services/api';
import { Details, WebLink } from '../LeadDetails/Details';

const columns: Column<LeadListItem>[] = [
  {
    key: 'contactName',
    header: 'Name',
    sortValue: (l) => l.contactName,
    render: (l) => (
      <span className="flex items-center gap-2">
        <Link
          to={`/leads/${l.id}`}
          onClick={(e) => e.stopPropagation()}
          className="font-medium text-slate-900 hover:text-brand-700 hover:underline"
        >
          {l.contactName}
        </Link>
        {l.archived && <StatusBadge status="Archived" />}
      </span>
    ),
  },
  { key: 'designation', header: 'Designation', sortValue: (l) => l.designation },
  { key: 'mobileNumber', header: 'Phone', sortValue: (l) => l.mobileNumber },
  { key: 'email', header: 'Email', sortValue: (l) => l.email },
  { key: 'leadStatus', header: 'Status', sortValue: (l) => l.leadStatus, render: (l) => <StatusBadge status={l.leadStatus} /> },
];

export function CompanyDetailsPage() {
  const id = Number(useParams().id);
  const detail = useAsync(useCallback(() => api.companies.get(id), [id]));
  const navigate = useNavigate();
  const toast = useToast();
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [busy, setBusy] = useState(false);

  const back = (
    <Link to="/leads/companies" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
      <ArrowLeft size={15} aria-hidden="true" /> All companies
    </Link>
  );
  if (detail.error) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <ErrorState message={detail.error} action={<Button onClick={detail.reload}>Try again</Button>} />
      </div>
    );
  }
  if (!detail.data) return <LoadingState />;
  const { company, leads } = detail.data;

  async function setArchived(value: boolean) {
    setBusy(true);
    try {
      await api.companies.setArchived(company.id, value);
      toast.success(value ? 'Company archived' : 'Company restored');
      detail.reload();
    } catch (err) {
      toast.error(value ? 'The company was not archived' : 'The company was not restored', errorMessage(err));
    } finally {
      setBusy(false);
      setConfirmArchive(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {back}
      <Card
        title={
          <span className="flex items-center gap-2 text-lg">
            {company.name}
            {company.archived && <StatusBadge status="Archived" />}
          </span>
        }
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Pencil size={15} aria-hidden="true" />}
              onClick={() => navigate(`/leads/companies/${company.id}/edit`)}
            >
              Edit
            </Button>
            {company.archived ? (
              <Button
                variant="secondary"
                icon={<ArchiveRestore size={15} aria-hidden="true" />}
                loading={busy}
                onClick={() => void setArchived(false)}
              >
                Restore
              </Button>
            ) : (
              <Button variant="secondary" icon={<Archive size={15} aria-hidden="true" />} onClick={() => setConfirmArchive(true)}>
                Archive
              </Button>
            )}
          </>
        }
      >
        <Details
          rows={[
            ['Website', company.website && <WebLink value={company.website} />],
            ['Industry', company.industry],
            ['Location', company.location],
            ['Address', company.address],
            ['Description', company.description],
          ]}
        />
      </Card>

      <Card title="People at this company" flush>
        <DataTable
          caption="Leads at this company"
          columns={columns}
          rows={leads}
          rowKey={(l) => l.id}
          emptyTitle="No leads are linked to this company"
          onRowClick={(l) => navigate(`/leads/${l.id}`)}
        />
      </Card>

      <ConfirmDialog
        open={confirmArchive}
        title="Archive this company?"
        message={`${company.name} will be hidden from the company list. You can restore it at any time.`}
        confirmLabel="Archive"
        tone="danger"
        busy={busy}
        onConfirm={() => void setArchived(true)}
        onCancel={() => setConfirmArchive(false)}
      />
    </div>
  );
}
