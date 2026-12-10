import { useCallback, useState } from 'react';
import { Plus } from 'lucide-react';
import { useReminderChanges } from '../../components/followups/changes';
import { FollowupFormDialog, type FollowupLead } from '../../components/followups/FollowupFormDialog';
import { FollowupTable } from '../../components/followups/FollowupTable';
import { ReminderFormDialog } from '../../components/followups/ReminderFormDialog';
import { ReminderList } from '../../components/followups/ReminderList';
import { MeetingFormDialog } from '../../components/meetings/MeetingFormDialog';
import { MeetingTable } from '../../components/meetings/MeetingTable';
import { Button, ErrorState, LoadingState } from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { api } from '../../services/api';

/** At most this many per lead are listed; the Follow-ups, Reminders and Meetings pages show the rest. */
const LIMIT = 100;

function Toolbar({ label, onAdd, note }: { label: string; onAdd?: () => void; note?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-2.5">
      <p className="text-xs text-slate-500">{note}</p>
      {onAdd && (
        <Button size="sm" icon={<Plus size={14} aria-hidden="true" />} onClick={onAdd}>
          {label}
        </Button>
      )}
    </div>
  );
}

/** The lead profile's follow-ups, with their actions. */
export function LeadFollowups({ lead, archived }: { lead: FollowupLead; archived: boolean }) {
  const list = useAsync(
    useCallback(
      () => api.followups.list({ view: 'all', leadId: lead.id, search: '', type: '', priority: '', page: 1, pageSize: LIMIT }),
      [lead.id],
    ),
  );
  useReminderChanges(list.reload);
  const [adding, setAdding] = useState(false);
  const total = list.data?.total ?? 0;

  return (
    <>
      <Toolbar
        label="Add follow-up"
        onAdd={archived ? undefined : () => setAdding(true)}
        note={
          archived
            ? 'This lead is archived. Restore it to add or reschedule follow-ups.'
            : total > LIMIT
              ? `Showing the latest ${LIMIT} of ${total}.`
              : undefined
        }
      />
      {list.error ? (
        <ErrorState message={list.error} action={<Button onClick={list.reload}>Try again</Button>} />
      ) : !list.data ? (
        <LoadingState />
      ) : (
        <FollowupTable rows={list.data.items} showLead={false} emptyTitle="No follow-ups for this lead." />
      )}
      {adding && <FollowupFormDialog lead={lead} onClose={() => setAdding(false)} />}
    </>
  );
}

/** The lead profile's reminders (its follow-ups' reminders and its own), with their actions. */
export function LeadReminders({ lead, archived }: { lead: FollowupLead; archived: boolean }) {
  const list = useAsync(
    useCallback(
      () => api.reminders.list({ tab: 'all', leadId: lead.id, search: '', type: '', page: 1, pageSize: LIMIT }),
      [lead.id],
    ),
  );
  useReminderChanges(list.reload);
  const [adding, setAdding] = useState(false);
  const total = list.data?.total ?? 0;

  return (
    <>
      <Toolbar
        label="Add reminder"
        onAdd={archived ? undefined : () => setAdding(true)}
        note={total > LIMIT ? `Showing the latest ${LIMIT} of ${total}.` : undefined}
      />
      {list.error ? (
        <ErrorState message={list.error} action={<Button onClick={list.reload}>Try again</Button>} />
      ) : !list.data ? (
        <LoadingState />
      ) : (
        <ReminderList items={list.data.items} showLead={false} emptyTitle="No reminders for this lead." />
      )}
      {adding && <ReminderFormDialog lead={lead} onClose={() => setAdding(false)} />}
    </>
  );
}

/** The lead profile's meetings, with their actions. */
export function LeadMeetings({ lead, archived }: { lead: FollowupLead; archived: boolean }) {
  const list = useAsync(
    useCallback(
      () => api.meetings.list({ view: 'all', leadId: lead.id, search: '', status: '', page: 1, pageSize: LIMIT }),
      [lead.id],
    ),
  );
  useReminderChanges(list.reload);
  const [adding, setAdding] = useState(false);
  const total = list.data?.total ?? 0;

  return (
    <>
      <Toolbar
        label="Schedule meeting"
        onAdd={archived ? undefined : () => setAdding(true)}
        note={
          archived
            ? 'This lead is archived. Restore it to schedule or change meetings.'
            : total > LIMIT
              ? `Showing the latest ${LIMIT} of ${total}.`
              : undefined
        }
      />
      {list.error ? (
        <ErrorState message={list.error} action={<Button onClick={list.reload}>Try again</Button>} />
      ) : !list.data ? (
        <LoadingState />
      ) : (
        <MeetingTable rows={list.data.items} showLead={false} emptyTitle="No meetings with this lead." />
      )}
      {adding && <MeetingFormDialog lead={lead} onClose={() => setAdding(false)} />}
    </>
  );
}
