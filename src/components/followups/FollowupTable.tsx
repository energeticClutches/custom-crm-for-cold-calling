import { useState } from 'react';
import { AlarmClock, CalendarClock, Check, Pencil, X } from 'lucide-react';
import { Link } from 'react-router';
import type { FollowupItem } from '@shared/types/followups';
import { canSnooze } from '@shared/utils/schedule';
import { useDateFormats } from '../../hooks/useDateFormats';
import { api, errorMessage } from '../../services/api';
import { formatDateTime } from '../../utils/format';
import { Button, ConfirmDialog, DataTable, StatusBadge, useToast, type Column } from '../ui';
import { announceReminderChange } from './changes';
import { FollowupFormDialog } from './FollowupFormDialog';
import { isActiveReminder } from './ReminderList';
import { RescheduleDialog, SnoozeDialog } from './TimeDialogs';

function Action({ label, icon, onClick, disabled }: { label: string; icon: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      title={label}
      aria-label={label}
      disabled={disabled}
      className="px-2"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      {icon}
    </Button>
  );
}

/** Follow-ups with complete, snooze, reschedule, edit and cancel. Used by the Follow-ups page and the lead profile. */
export function FollowupTable({
  rows,
  showLead = true,
  emptyTitle,
  emptyDescription,
}: {
  rows: readonly FollowupItem[];
  showLead?: boolean;
  emptyTitle: string;
  emptyDescription?: string;
}) {
  const formats = useDateFormats();
  const toast = useToast();
  const [editing, setEditing] = useState<FollowupItem | null>(null);
  const [snoozing, setSnoozing] = useState<FollowupItem | null>(null);
  const [rescheduling, setRescheduling] = useState<FollowupItem | null>(null);
  const [cancelling, setCancelling] = useState<FollowupItem | null>(null);
  const [busy, setBusy] = useState(false);

  async function finish(f: FollowupItem, how: 'complete' | 'cancel') {
    setBusy(true);
    try {
      if (how === 'complete') await api.followups.complete(f.id);
      else await api.followups.cancel(f.id);
      toast.success(how === 'complete' ? 'Follow-up completed' : 'Follow-up cancelled', f.title);
      announceReminderChange();
      setCancelling(null);
    } catch (err) {
      toast.error(how === 'complete' ? 'Not completed' : 'Not cancelled', errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const columns: Column<FollowupItem>[] = [
    {
      key: 'scheduledAt',
      header: 'Scheduled for',
      render: (f) => (
        <span className="flex flex-col items-start gap-1 whitespace-nowrap">
          {formatDateTime(f.scheduledAt, formats)}
          {f.overdue && <StatusBadge status="Overdue" />}
        </span>
      ),
    },
    ...(showLead
      ? [
          {
            key: 'lead',
            header: 'Lead',
            render: (f: FollowupItem) => (
              <span className="flex flex-col">
                <Link to={`/leads/${f.leadId}`} className="font-medium text-slate-900 hover:text-brand-700 hover:underline">
                  {f.contactName}
                </Link>
                <span className="text-xs text-slate-500">{f.companyName}</span>
                {f.leadArchived && <StatusBadge status="Archived" className="mt-1 self-start" />}
              </span>
            ),
          },
        ]
      : []),
    { key: 'type', header: 'Type', render: (f) => f.type },
    {
      key: 'title',
      header: 'Follow-up',
      render: (f) => (
        <span className="flex max-w-sm flex-col">
          <span className="font-medium text-slate-900">{f.title}</span>
          {f.description && <span className="line-clamp-2 text-xs text-slate-600">{f.description}</span>}
        </span>
      ),
    },
    { key: 'priority', header: 'Priority', render: (f) => <StatusBadge status={f.priority} /> },
    { key: 'status', header: 'Status', render: (f) => <StatusBadge status={f.status} /> },
    {
      key: 'reminder',
      header: 'Reminder',
      render: (f) =>
        f.reminder && f.status === 'Pending' && isActiveReminder(f.reminder) ? (
          <span className="flex flex-col items-start gap-1">
            <StatusBadge status={f.reminder.missed ? 'Missed' : f.reminder.state} tone={f.reminder.missed ? 'danger' : undefined} />
            {f.reminder.snoozedUntil && (
              <span className="text-xs whitespace-nowrap text-slate-500">until {formatDateTime(f.reminder.snoozedUntil, formats)}</span>
            )}
          </span>
        ) : (
          <span className="text-xs text-slate-400">None</span>
        ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (f) =>
        f.status === 'Pending' ? (
          <span className="flex justify-end">
            <Action label="Mark completed" icon={<Check size={15} aria-hidden="true" />} disabled={busy} onClick={() => void finish(f, 'complete')} />
            {f.reminder && canSnooze(f.reminder.state) && (
              <Action label="Snooze reminder" icon={<AlarmClock size={15} aria-hidden="true" />} onClick={() => setSnoozing(f)} />
            )}
            {!f.leadArchived && (
              <>
                <Action label="Reschedule" icon={<CalendarClock size={15} aria-hidden="true" />} onClick={() => setRescheduling(f)} />
                <Action label="Edit" icon={<Pencil size={15} aria-hidden="true" />} onClick={() => setEditing(f)} />
              </>
            )}
            <Action label="Cancel follow-up" icon={<X size={15} aria-hidden="true" />} onClick={() => setCancelling(f)} />
          </span>
        ) : (
          <span className="text-xs whitespace-nowrap text-slate-500">
            {f.completedAt ? `Done ${formatDateTime(f.completedAt, formats)}` : ''}
          </span>
        ),
    },
  ];

  return (
    <>
      <DataTable
        caption="Follow-ups"
        columns={columns}
        rows={rows}
        rowKey={(f) => f.id}
        emptyTitle={emptyTitle}
        emptyDescription={emptyDescription}
      />
      {editing && <FollowupFormDialog existing={editing} onClose={() => setEditing(null)} />}
      {snoozing && snoozing.reminder && (
        <SnoozeDialog
          subject={snoozing.title}
          onClose={() => setSnoozing(null)}
          onSnooze={async (choice) => {
            await api.followups.snooze({ id: snoozing.id, ...choice });
            toast.success('Reminder snoozed', 'The follow-up keeps its scheduled time.');
            announceReminderChange();
          }}
        />
      )}
      {rescheduling && (
        <RescheduleDialog
          subject={`${rescheduling.title}, now ${formatDateTime(rescheduling.scheduledAt, formats)}`}
          hint={rescheduling.reminder && isActiveReminder(rescheduling.reminder) ? 'Its reminder moves too.' : undefined}
          onClose={() => setRescheduling(null)}
          onReschedule={async (at) => {
            await api.followups.reschedule({ id: rescheduling.id, at });
            toast.success('Follow-up rescheduled');
            announceReminderChange();
          }}
        />
      )}
      <ConfirmDialog
        open={cancelling !== null}
        title="Cancel this follow-up?"
        message="It will no longer be due and its reminder will not alert. It stays in the history as cancelled."
        confirmLabel="Cancel follow-up"
        cancelLabel="Keep it"
        tone="danger"
        busy={busy}
        onCancel={() => setCancelling(null)}
        onConfirm={() => void finish(cancelling!, 'cancel')}
      />
    </>
  );
}
