import { useCallback, useState, type ReactNode } from 'react';
import { Archive, ArchiveRestore, ArrowLeft, NotebookPen, Pencil, Phone } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import type { LeadDetail } from '@shared/types/leads';
import { LogCallDialog } from '../../components/activities/LogCallDialog';
import { RecordActivityDialog } from '../../components/activities/RecordActivityDialog';
import { useReminderChanges } from '../../components/followups/changes';
import { LeadFollowups, LeadMeetings, LeadReminders } from './LeadSchedule';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  SelectField,
  StatusBadge,
  useToast,
} from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { useDateFormats } from '../../hooks/useDateFormats';
import { api, errorMessage } from '../../services/api';
import { cn } from '../../utils/cn';
import { formatDate, formatDateTime, type DateFormats } from '../../utils/format';
import { Details, NOT_SET, WebLink } from './Details';

export function LeadDetailsPage() {
  const id = Number(useParams().id);
  const detail = useAsync(useCallback(() => api.leads.get(id), [id]));
  const settings = useAsync(api.settings.getAll);
  const formats = useDateFormats();
  const navigate = useNavigate();
  const toast = useToast();
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<'call' | 'record' | null>(null);
  // Follow-up changes move "Next follow-up" and add timeline entries.
  useReminderChanges(detail.reload);

  const back = (
    <Link to="/leads" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
      <ArrowLeft size={15} aria-hidden="true" /> All leads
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

  const { lead, company } = detail.data;
  const archived = lead.archivedAt !== null;

  async function changeStatus(status: string) {
    try {
      await api.leads.setStatus([lead.id], status);
      toast.success(`Status changed to ${status}`);
      detail.reload();
    } catch (err) {
      toast.error('Status was not changed', errorMessage(err));
    }
  }

  async function setArchived(value: boolean) {
    setBusy(true);
    try {
      await api.leads.setArchived(lead.id, value);
      toast.success(value ? 'Lead archived' : 'Lead restored');
      detail.reload();
    } catch (err) {
      toast.error(value ? 'The lead was not archived' : 'The lead was not restored', errorMessage(err));
    } finally {
      setBusy(false);
      setConfirmArchive(false);
    }
  }

  // Only statuses in Settings can be chosen; filter lists also show removed ones still in use.
  const statuses: string[] = settings.data?.lead_statuses ?? [];

  return (
    <div className="flex flex-col gap-4">
      {back}

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-xl font-semibold text-slate-900">{lead.contactName}</h2>
            <p className="mt-0.5 text-sm text-slate-600">
              {lead.designation}
              {lead.designation && company && ' at '}
              {company && (
                <Link to={`/leads/companies/${company.id}`} className="text-brand-700 hover:underline">
                  {company.name}
                </Link>
              )}
            </p>
            <div className="mt-2 flex gap-2">
              <StatusBadge status={lead.leadStatus} />
              {archived && <StatusBadge status="Archived" />}
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <SelectField
              label="Change status"
              containerClassName="w-52"
              options={statuses.includes(lead.leadStatus) ? statuses : [lead.leadStatus, ...statuses]}
              value={lead.leadStatus}
              onChange={(e) => void changeStatus(e.target.value)}
            />
            {!archived && (
              <>
                <Button icon={<Phone size={15} aria-hidden="true" />} onClick={() => setAdding('call')}>
                  Log call
                </Button>
                <Button
                  variant="secondary"
                  icon={<NotebookPen size={15} aria-hidden="true" />}
                  onClick={() => setAdding('record')}
                >
                  Add record
                </Button>
              </>
            )}
            <Button
              variant="secondary"
              icon={<Pencil size={15} aria-hidden="true" />}
              onClick={() => navigate(`/leads/${lead.id}/edit`)}
            >
              Edit
            </Button>
            {archived ? (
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
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Contact">
          <Details
            rows={[
              ['Mobile number', lead.mobileNumber],
              ['Alternative number', lead.alternativeMobile],
              ['Email', lead.email],
              ['LinkedIn', lead.linkedinUrl && <WebLink value={lead.linkedinUrl} />],
              ['Source', lead.leadSource],
              ['Assigned date', formatDate(lead.assignedDate, formats) || NOT_SET],
              ['Last contacted', formatDateTime(lead.lastContactedAt, formats) || NOT_SET],
              ['Next follow-up', formatDateTime(lead.nextFollowupAt, formats) || NOT_SET],
            ]}
          />
        </Card>
        <Card title="Company">
          {company ? (
            <Details
              rows={[
                ['Name', company.name],
                ['Website', company.website && <WebLink value={company.website} />],
                ['Industry', company.industry],
                ['Location', company.location],
                ['Address', company.address],
                ['Description', company.description],
              ]}
            />
          ) : (
            <p className="text-sm text-slate-500">No company is linked to this lead.</p>
          )}
        </Card>
      </div>

      <History detail={detail.data} formats={formats} />

      {adding === 'call' && (
        <LogCallDialog
          lead={{
            id: lead.id,
            contactName: lead.contactName,
            companyName: company?.name ?? '',
            mobileNumber: lead.mobileNumber,
          }}
          onClose={() => setAdding(null)}
          onSaved={detail.reload}
        />
      )}
      {adding === 'record' && (
        <RecordActivityDialog
          leadId={lead.id}
          contactName={lead.contactName}
          onClose={() => setAdding(null)}
          onSaved={detail.reload}
        />
      )}

      <ConfirmDialog
        open={confirmArchive}
        title="Archive this lead?"
        message={`${lead.contactName} will be hidden from the active list. The history is kept and you can restore the lead at any time.`}
        confirmLabel="Archive"
        tone="danger"
        busy={busy}
        onConfirm={() => void setArchived(true)}
        onCancel={() => setConfirmArchive(false)}
      />
    </div>
  );
}

interface Entry {
  key: number;
  title: string;
  at: string;
  badge?: string;
  text?: string;
}

const COMMUNICATION_TYPES = ['Email', 'WhatsApp', 'LinkedIn'];

function History({ detail, formats }: { detail: LeadDetail; formats: DateFormats }) {
  const lead = {
    id: detail.lead.id,
    contactName: detail.lead.contactName,
    companyName: detail.company?.name ?? '',
  };
  const archived = detail.lead.archivedAt !== null;
  const activity = (a: LeadDetail['activities'][number]): Entry => ({
    key: a.id,
    title: a.title,
    at: a.at,
    badge: a.type,
    text: a.description,
  });
  const sections: { name: string; entries: Entry[]; empty: string; before?: ReactNode; content?: ReactNode }[] = [
    { name: 'Timeline', entries: detail.activities.map(activity), empty: 'Nothing has happened with this lead yet.' },
    {
      name: 'Calls',
      entries: detail.calls.map((c) => ({
        key: c.id,
        title: c.outcome,
        at: c.at,
        badge: c.followupRequired ? 'Follow-up needed' : undefined,
        text: [
          c.notes,
          c.prospectResponse && `Response: ${c.prospectResponse}`,
          c.interestLevel && `Interest: ${c.interestLevel}`,
          c.nextAction && `Next action: ${c.nextAction}`,
        ]
          .filter(Boolean)
          .join('\n'),
      })),
      empty: 'No calls recorded for this lead.',
    },
    {
      name: 'Follow-ups',
      entries: detail.followups.map((f) => ({
        key: f.id,
        title: f.title,
        at: f.scheduledAt,
        badge: f.status,
        text: [`${f.type}, ${f.priority} priority`, f.description].filter(Boolean).join('\n'),
      })),
      empty: 'No follow-ups for this lead.',
      content: <LeadFollowups lead={lead} archived={archived} />,
    },
    {
      name: 'Reminders',
      entries: detail.reminders.map((r) => ({ key: r.id, title: r.title, at: r.scheduledAt, badge: r.status, text: r.type })),
      empty: 'No reminders for this lead.',
      content: <LeadReminders lead={lead} archived={archived} />,
    },
    {
      name: 'Meetings',
      entries: detail.meetings.map((m) => ({ key: m.id, title: m.title, at: m.at, badge: m.status, text: m.platform })),
      empty: 'No meetings with this lead.',
      content: <LeadMeetings lead={lead} archived={archived} />,
    },
    {
      name: 'Communication',
      entries: detail.activities.filter((a) => COMMUNICATION_TYPES.includes(a.type)).map(activity),
      empty: 'No emails, WhatsApp or LinkedIn messages recorded for this lead.',
    },
    {
      name: 'Notes',
      entries: detail.activities.filter((a) => a.type === 'Note').map(activity),
      empty: 'No notes for this lead.',
      before: detail.lead.notes && (
        <p className="border-b border-slate-100 px-5 py-4 text-sm whitespace-pre-line text-slate-700">{detail.lead.notes}</p>
      ),
    },
  ];

  const [active, setActive] = useState('Timeline');
  const section = sections.find((s) => s.name === active) ?? sections[0]!;

  return (
    <Card flush>
      <div role="tablist" aria-label="Lead history" className="flex flex-wrap gap-1 border-b border-slate-200 px-3 pt-2">
        {sections.map((s) => (
          <button
            key={s.name}
            type="button"
            role="tab"
            aria-selected={s.name === section.name}
            onClick={() => setActive(s.name)}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm font-medium',
              s.name === section.name
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-slate-500 hover:text-slate-900',
            )}
          >
            {s.name}
            {s.entries.length > 0 && <span className="ml-1.5 text-xs text-slate-400">{s.entries.length}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={section.name}>
        {section.before}
        {section.content ? (
          section.content
        ) : section.entries.length === 0 ? (
          !section.before && <EmptyState title={section.empty} />
        ) : (
          <ol>
            {section.entries.map((e) => (
              <li key={e.key} className="border-b border-slate-100 px-5 py-3 last:border-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-medium text-slate-900">
                    {e.title}
                    {e.badge && <StatusBadge status={e.badge} />}
                  </span>
                  <time className="text-xs text-slate-500" dateTime={e.at}>
                    {formatDateTime(e.at, formats)}
                  </time>
                </div>
                {e.text && <p className="mt-1 text-sm whitespace-pre-line text-slate-600">{e.text}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>
    </Card>
  );
}
