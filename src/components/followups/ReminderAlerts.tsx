import { useCallback, useEffect, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { useNavigate } from 'react-router';
import type { ReminderItem } from '@shared/types/followups';
import { useDateFormats } from '../../hooks/useDateFormats';
import { api, errorMessage } from '../../services/api';
import { formatDateTime, plural } from '../../utils/format';
import { Button, useToast } from '../ui';
import { announceReminderChange, useReminderChanges } from './changes';
import { SnoozeDialog } from './TimeDialogs';

/** Shown once per app start: the missed-reminders notice. */
let missedNoticeShown = false;
const VISIBLE = 3;

/**
 * In-app alerts. Listens to the main process: a reminder falling due shows a card with
 * its actions; clicking a Windows notification opens the lead. On start, reminders
 * missed while the app was closed are announced. Dismissing a card never completes anything.
 */
export function ReminderAlerts() {
  const navigate = useNavigate();
  const toast = useToast();
  const formats = useDateFormats();
  const [alerts, setAlerts] = useState<ReminderItem[]>([]);
  const [missed, setMissed] = useState(0);
  const [snoozing, setSnoozing] = useState<ReminderItem | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(
    () =>
      api.onReminderEvent((event) => {
        if (event.kind === 'due') {
          setAlerts((current) => [...current.filter((a) => !event.reminders.some((r) => r.id === a.id)), ...event.reminders]);
          announceReminderChange();
        } else if (event.kind === 'missed') {
          setMissed(event.reminders.length);
          announceReminderChange();
        } else if (event.kind === 'removed') {
          // Leads were deleted: drop alerts for their reminders and recount the missed ones.
          api.reminders.summary().then(
            (s) => setMissed(s.counts.missed),
            () => undefined,
          );
          announceReminderChange();
        } else if (event.kind === 'open-lead') {
          navigate(`/leads/${event.leadId}`);
        } else {
          navigate('/reminders?tab=due');
        }
      }),
    [navigate],
  );

  useEffect(() => {
    if (missedNoticeShown) return;
    missedNoticeShown = true;
    api.reminders.summary().then(
      (s) => setMissed(s.counts.missed),
      () => undefined, // The bell shows its own error state.
    );
  }, []);

  // A card goes away once its reminder has been handled anywhere in the app.
  const hasAlerts = alerts.length > 0;
  const prune = useCallback(() => {
    if (!hasAlerts) return;
    void Promise.all(
      (['due', 'missed'] as const).map((tab) =>
        api.reminders.list({ tab, leadId: null, search: '', type: '', page: 1, pageSize: 100 }),
      ),
    ).then(
      (pages) => {
        const open = new Set(pages.flatMap((p) => p.items.filter((r) => !r.dismissedAt).map((r) => r.id)));
        setAlerts((latest) => latest.filter((a) => open.has(a.id)));
      },
      () => undefined,
    );
  }, [hasAlerts]);
  useReminderChanges(prune);

  const remove = (id: number) => setAlerts((current) => current.filter((a) => a.id !== id));

  async function act(r: ReminderItem, action: 'complete' | 'dismiss') {
    setBusy(r.id);
    try {
      if (action === 'complete') await api.reminders.complete(r.id);
      else await api.reminders.dismiss(r.id);
      remove(r.id);
      if (action === 'complete') toast.success(r.followupId ? 'Follow-up completed' : 'Reminder completed');
      announceReminderChange();
    } catch (err) {
      toast.error(action === 'complete' ? 'Not completed' : 'Not dismissed', errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  if (alerts.length === 0 && missed === 0 && !snoozing) return null;
  const shown = alerts.slice(0, VISIBLE);

  return (
    <>
      <section aria-label="Reminder alerts" className="fixed top-16 right-4 z-40 flex w-96 flex-col gap-2">
        {missed > 0 && (
          <div role="alert" className="rounded-lg border border-red-200 bg-surface p-3 shadow-lg">
            <div className="flex items-start gap-3">
              <BellRing size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-red-600" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900">
                  {plural(missed, 'reminder')} missed while the app was closed
                </p>
                <p className="mt-0.5 text-xs text-slate-600">They are kept with their original times until you handle them.</p>
                <div className="mt-2 flex gap-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      setMissed(0);
                      navigate('/reminders?tab=missed');
                    }}
                  >
                    View missed
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setMissed(0)}>
                    Later
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
        {shown.map((r) => (
          <div key={r.id} role="alert" className="rounded-lg border border-amber-200 bg-surface p-3 shadow-lg">
            <div className="flex items-start gap-3">
              <BellRing size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-amber-600" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900">{r.title}</p>
                {r.leadId !== null && (
                  <p className="text-xs text-slate-600">
                    {r.contactName}
                    {r.companyName && `, ${r.companyName}`}
                  </p>
                )}
                <p className="text-xs text-slate-500">
                  {r.type}, due {formatDateTime(r.dueAt, formats)}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {r.leadId !== null && (
                    <Button size="sm" variant="secondary" onClick={() => navigate(`/leads/${r.leadId}`)}>
                      Open lead
                    </Button>
                  )}
                  <Button size="sm" loading={busy === r.id} onClick={() => void act(r, 'complete')}>
                    Mark completed
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setSnoozing(r)}>
                    Snooze
                  </Button>
                </div>
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                title="Dismiss notification (the reminder stays due)"
                onClick={() => void act(r, 'dismiss')}
                className="h-6 w-6 shrink-0 rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={14} aria-hidden="true" className="mx-auto" />
              </button>
            </div>
          </div>
        ))}
        {alerts.length > VISIBLE && (
          <Button variant="secondary" size="sm" onClick={() => navigate('/reminders?tab=due')}>
            {plural(alerts.length - VISIBLE, 'more reminder')} due
          </Button>
        )}
      </section>
      {snoozing && (
        <SnoozeDialog
          subject={snoozing.title}
          onClose={() => setSnoozing(null)}
          onSnooze={async (choice) => {
            await api.reminders.snooze({ id: snoozing.id, ...choice });
            remove(snoozing.id);
            toast.success('Reminder snoozed');
            announceReminderChange();
          }}
        />
      )}
    </>
  );
}
