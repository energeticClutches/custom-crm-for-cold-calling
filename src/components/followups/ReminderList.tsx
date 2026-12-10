import { useState } from 'react';
import { AlarmClock, CalendarClock, Check, ExternalLink, EyeOff, X } from 'lucide-react';
import { useNavigate } from 'react-router';
import type { ReminderItem } from '@shared/types/followups';
import { canSnooze } from '@shared/utils/schedule';
import { useDateFormats } from '../../hooks/useDateFormats';
import { api, errorMessage } from '../../services/api';
import { cn } from '../../utils/cn';
import { formatDateTime, type DateFormats } from '../../utils/format';
import { Button, ConfirmDialog, EmptyState, StatusBadge, useToast } from '../ui';
import { announceReminderChange } from './changes';
import { RescheduleDialog, SnoozeDialog } from './TimeDialogs';

const ACTIVE_STATES = ['Upcoming', 'Due', 'Overdue', 'Snoozed'];

export function isActiveReminder(r: ReminderItem): boolean {
  return ACTIVE_STATES.includes(r.state);
}

/** "Due 10 Dec 2026, 11:00 AM", plus the original time when snoozed. */
export function ReminderTimes({ reminder: r, formats }: { reminder: ReminderItem; formats: DateFormats }) {
  const when = (iso: string) => <time dateTime={iso}>{formatDateTime(iso, formats)}</time>;
  if (r.state === 'Completed') return <span>Completed {r.completedAt ? when(r.completedAt) : ''}</span>;
  if (r.state === 'Cancelled') return <span>Was set for {when(r.scheduledAt)}</span>;
  return (
    <span>
      {r.state === 'Upcoming' || r.state === 'Snoozed' ? 'Alerts' : 'Was due'} {when(r.dueAt)}
      {r.snoozedUntil && <span className="text-slate-400"> (originally {when(r.scheduledAt)})</span>}
    </span>
  );
}

/**
 * Reminder actions. Completing a follow-up's reminder completes the follow-up;
 * rescheduling it moves the follow-up. Dismissing only closes the alert.
 */
export function useReminderActions() {
  const toast = useToast();
  const [snoozing, setSnoozing] = useState<ReminderItem | null>(null);
  const [rescheduling, setRescheduling] = useState<ReminderItem | null>(null);
  const [cancelling, setCancelling] = useState<ReminderItem | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(label: string, action: () => Promise<unknown>, done?: string) {
    setBusy(true);
    try {
      await action();
      if (done) toast.success(done);
      announceReminderChange();
    } catch (err) {
      toast.error(label, errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const actions = {
    busy,
    complete: (r: ReminderItem) =>
      run('The reminder was not completed', () => api.reminders.complete(r.id), r.followupId ? 'Follow-up completed' : 'Reminder completed'),
    dismiss: (r: ReminderItem) => run('The alert was not dismissed', () => api.reminders.dismiss(r.id)),
    snooze: setSnoozing,
    reschedule: setRescheduling,
    cancel: setCancelling,
  };

  const dialogs = (
    <>
      {snoozing && (
        <SnoozeDialog
          subject={snoozing.title}
          onClose={() => setSnoozing(null)}
          onSnooze={async (choice) => {
            await api.reminders.snooze({ id: snoozing.id, ...choice });
            toast.success('Reminder snoozed');
            announceReminderChange();
          }}
        />
      )}
      {rescheduling && (
        <RescheduleDialog
          subject={rescheduling.title}
          hint={
            rescheduling.followupId
              ? 'The follow-up moves to the new time too.'
              : rescheduling.meetingId
                ? 'Only the reminder moves. To move the meeting itself, reschedule it under Meetings.'
                : undefined
          }
          onClose={() => setRescheduling(null)}
          onReschedule={async (at) => {
            await api.reminders.reschedule({ id: rescheduling.id, at });
            toast.success('Reminder rescheduled');
            announceReminderChange();
          }}
        />
      )}
      <ConfirmDialog
        open={cancelling !== null}
        title="Cancel this reminder?"
        message={
          cancelling?.followupId
            ? 'It will not alert. The follow-up itself stays open.'
            : 'It will not alert. It stays in the list as cancelled.'
        }
        confirmLabel="Cancel reminder"
        cancelLabel="Keep it"
        tone="danger"
        busy={busy}
        onCancel={() => setCancelling(null)}
        onConfirm={() => {
          const target = cancelling!;
          void run('The reminder was not cancelled', () => api.reminders.cancel(target.id), 'Reminder cancelled').then(() =>
            setCancelling(null),
          );
        }}
      />
    </>
  );
  return { actions, dialogs };
}

function IconAction({ label, icon, onClick, disabled }: { label: string; icon: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <Button variant="ghost" size="sm" title={label} aria-label={label} onClick={onClick} disabled={disabled} className="px-2">
      {icon}
    </Button>
  );
}

/** Reminders with their actions. Used by the notification centre, the Reminders page and the lead profile. */
export function ReminderList({
  items,
  emptyTitle,
  emptyDescription,
  showLead = true,
  onOpenLead,
}: {
  items: readonly ReminderItem[];
  emptyTitle: string;
  emptyDescription?: string;
  showLead?: boolean;
  /** Called before navigating to a lead (the notification centre closes itself). */
  onOpenLead?: () => void;
}) {
  const formats = useDateFormats();
  const navigate = useNavigate();
  const { actions, dialogs } = useReminderActions();

  // The dialogs stay mounted when the list empties (a reload while one is open), so what
  // has been typed into them is not lost.
  return (
    <>
      {items.length === 0 && <EmptyState title={emptyTitle} description={emptyDescription} />}
      <ul>
        {items.map((r) => {
          const active = isActiveReminder(r);
          const alerting = canSnooze(r.state);
          return (
            <li
              key={r.id}
              className={cn('flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-4 py-3 last:border-0', alerting && 'bg-amber-50/40')}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-slate-900">{r.title}</span>
                  <StatusBadge status={r.state} />
                  {r.missed && <StatusBadge status="Missed" tone="danger" />}
                  <StatusBadge status={r.type} tone="neutral" />
                  {r.followupId && <span className="text-xs text-slate-500">Follow-up</span>}
                  {r.meetingId && <span className="text-xs text-slate-500">Meeting reminder</span>}
                </div>
                {showLead && r.leadId !== null && (
                  <p className="mt-0.5 text-sm text-slate-600">
                    {r.contactName}
                    {r.companyName && `, ${r.companyName}`}
                    {r.leadArchived && <StatusBadge status="Archived" className="ml-2" />}
                  </p>
                )}
                {r.description && <p className="mt-0.5 line-clamp-2 text-sm text-slate-600">{r.description}</p>}
                <p className="mt-0.5 text-xs text-slate-500">
                  <ReminderTimes reminder={r} formats={formats} />
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                {active && (
                  <>
                    <IconAction label="Mark completed" icon={<Check size={15} aria-hidden="true" />} onClick={() => void actions.complete(r)} disabled={actions.busy} />
                    {canSnooze(r.state) && (
                      <IconAction label="Snooze" icon={<AlarmClock size={15} aria-hidden="true" />} onClick={() => actions.snooze(r)} />
                    )}
                    <IconAction label="Reschedule" icon={<CalendarClock size={15} aria-hidden="true" />} onClick={() => actions.reschedule(r)} />
                  </>
                )}
                {active && alerting && !r.dismissedAt && (
                  <IconAction label="Dismiss notification" icon={<EyeOff size={15} aria-hidden="true" />} onClick={() => void actions.dismiss(r)} disabled={actions.busy} />
                )}
                {showLead && r.leadId !== null && (
                  <IconAction
                    label="Open lead"
                    icon={<ExternalLink size={15} aria-hidden="true" />}
                    onClick={() => {
                      onOpenLead?.();
                      navigate(`/leads/${r.leadId}`);
                    }}
                  />
                )}
                {active && (
                  <IconAction label="Cancel reminder" icon={<X size={15} aria-hidden="true" />} onClick={() => actions.cancel(r)} />
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {dialogs}
    </>
  );
}
