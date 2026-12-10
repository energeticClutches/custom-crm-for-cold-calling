import { useState, type ReactNode } from 'react';
import { CalendarClock, Check, Eye, Pencil, UserX, X } from 'lucide-react';
import { Link } from 'react-router';
import type { MeetingOutcome } from '@shared/constants/domain';
import type { MeetingItem } from '@shared/types/meetings';
import { useDateFormats } from '../../hooks/useDateFormats';
import { api, errorMessage } from '../../services/api';
import { formatDateTime } from '../../utils/format';
import { announceReminderChange } from '../followups/changes';
import { RescheduleDialog } from '../followups/TimeDialogs';
import { Button, ConfirmDialog, DataTable, StatusBadge, useToast, type Column } from '../ui';
import { MeetingDetailsDialog } from './MeetingDetailsDialog';
import { MeetingFormDialog } from './MeetingFormDialog';

function Action({ label, icon, onClick, disabled }: { label: string; icon: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <Button variant="ghost" size="sm" title={label} aria-label={label} disabled={disabled} className="px-2" onClick={onClick}>
      {icon}
    </Button>
  );
}

const DONE: Record<MeetingOutcome, string> = {
  Completed: 'Meeting completed',
  Cancelled: 'Meeting cancelled',
  'No Show': 'Meeting marked no show',
};

/** Meetings with view, edit, reschedule and outcome actions. Used by the Meetings page and the lead profile. */
export function MeetingTable({
  rows,
  showLead = true,
  emptyTitle,
  emptyDescription,
}: {
  rows: readonly MeetingItem[];
  showLead?: boolean;
  emptyTitle: string;
  emptyDescription?: string;
}) {
  const formats = useDateFormats();
  const toast = useToast();
  const [viewing, setViewing] = useState<MeetingItem | null>(null);
  const [editing, setEditing] = useState<MeetingItem | null>(null);
  const [rescheduling, setRescheduling] = useState<MeetingItem | null>(null);
  const [cancelling, setCancelling] = useState<MeetingItem | null>(null);
  const [busy, setBusy] = useState(false);

  async function finish(m: MeetingItem, status: MeetingOutcome) {
    setBusy(true);
    try {
      await api.meetings.finish({ id: m.id, status });
      toast.success(DONE[status], m.title);
      announceReminderChange();
      setCancelling(null);
    } catch (err) {
      toast.error('The meeting was not changed', errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const columns: Column<MeetingItem>[] = [
    {
      key: 'at',
      header: 'Date and time',
      render: (m) => (
        <span className="flex flex-col items-start gap-1 whitespace-nowrap">
          {formatDateTime(m.at, formats)}
          {m.awaitingOutcome && <StatusBadge status="Awaiting outcome" tone="warning" />}
        </span>
      ),
    },
    ...(showLead
      ? [
          {
            key: 'lead',
            header: 'Lead',
            render: (m: MeetingItem) => (
              <span className="flex flex-col">
                <Link to={`/leads/${m.leadId}`} className="font-medium text-slate-900 hover:text-brand-700 hover:underline">
                  {m.contactName}
                </Link>
                <span className="text-xs text-slate-500">{m.companyName}</span>
                {m.leadArchived && <StatusBadge status="Archived" className="mt-1 self-start" />}
              </span>
            ),
          },
        ]
      : []),
    {
      key: 'title',
      header: 'Meeting',
      render: (m) => (
        <span className="flex max-w-sm flex-col items-start">
          <button
            type="button"
            onClick={() => setViewing(m)}
            className="text-left font-medium text-slate-900 hover:text-brand-700 hover:underline"
          >
            {m.title}
          </button>
          {m.purpose && <span className="line-clamp-2 text-xs text-slate-600">{m.purpose}</span>}
        </span>
      ),
    },
    { key: 'platform', header: 'Platform', render: (m) => m.platform || <span className="text-xs text-slate-400">Not set</span> },
    { key: 'status', header: 'Status', render: (m) => <StatusBadge status={m.status} /> },
    {
      key: 'reminder',
      header: 'Reminder',
      render: (m) =>
        m.reminder ? (
          <span className="flex flex-col items-start gap-1">
            <StatusBadge
              status={m.reminder.missed ? 'Missed' : m.reminder.state}
              tone={m.reminder.missed ? 'danger' : undefined}
            />
            <span className="text-xs whitespace-nowrap text-slate-500">{formatDateTime(m.reminder.dueAt, formats)}</span>
          </span>
        ) : (
          <span className="text-xs text-slate-400">None</span>
        ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (m) => {
        const open = m.status === 'Scheduled' || m.status === 'Rescheduled';
        return (
          <span className="flex justify-end">
            <Action label="View meeting" icon={<Eye size={15} aria-hidden="true" />} onClick={() => setViewing(m)} />
            {open && m.awaitingOutcome && (
              <>
                <Action label="Mark completed" icon={<Check size={15} aria-hidden="true" />} disabled={busy} onClick={() => void finish(m, 'Completed')} />
                <Action label="Mark no show" icon={<UserX size={15} aria-hidden="true" />} disabled={busy} onClick={() => void finish(m, 'No Show')} />
              </>
            )}
            {!m.leadArchived && (
              <>
                {open && (
                  <Action label="Reschedule" icon={<CalendarClock size={15} aria-hidden="true" />} onClick={() => setRescheduling(m)} />
                )}
                <Action label="Edit" icon={<Pencil size={15} aria-hidden="true" />} onClick={() => setEditing(m)} />
              </>
            )}
            {open && <Action label="Cancel meeting" icon={<X size={15} aria-hidden="true" />} onClick={() => setCancelling(m)} />}
          </span>
        );
      },
    },
  ];

  return (
    <>
      <DataTable
        caption="Meetings"
        columns={columns}
        rows={rows}
        rowKey={(m) => m.id}
        emptyTitle={emptyTitle}
        emptyDescription={emptyDescription}
      />
      {viewing && (
        <MeetingDetailsDialog
          meeting={viewing}
          onClose={() => setViewing(null)}
          onEdit={() => {
            setEditing(viewing);
            setViewing(null);
          }}
        />
      )}
      {editing && <MeetingFormDialog existing={editing} onClose={() => setEditing(null)} />}
      {rescheduling && (
        <RescheduleDialog
          subject={`${rescheduling.title}, now ${formatDateTime(rescheduling.at, formats)}`}
          hint={rescheduling.reminder ? 'Its reminder moves too.' : undefined}
          onClose={() => setRescheduling(null)}
          onReschedule={async (at) => {
            await api.meetings.reschedule({ id: rescheduling.id, at });
            toast.success('Meeting rescheduled');
            announceReminderChange();
          }}
        />
      )}
      <ConfirmDialog
        open={cancelling !== null}
        title="Cancel this meeting?"
        message="It is marked cancelled and its reminder will not alert. It stays in the history."
        confirmLabel="Cancel meeting"
        cancelLabel="Keep it"
        tone="danger"
        busy={busy}
        onCancel={() => setCancelling(null)}
        onConfirm={() => void finish(cancelling!, 'Cancelled')}
      />
    </>
  );
}
