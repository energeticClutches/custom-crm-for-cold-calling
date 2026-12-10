import { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { Link } from 'react-router';
import { NOTIFICATION_CENTRE_TABS, type ReminderTab } from '@shared/constants/domain';
import { useAsync } from '../../hooks/useAsync';
import { api } from '../../services/api';
import { cn } from '../../utils/cn';
import { useReminderChanges } from './changes';
import { ReminderBrowser } from './ReminderBrowser';

/** Refreshes the badge as time passes (a reminder becoming due is also announced by the main process). */
const REFRESH_MS = 30_000;

/**
 * The notification bell in the top bar. The badge counts due and missed reminders that
 * have not been handled; the panel is the notification centre.
 */
export function NotificationBell() {
  const summary = useAsync(api.reminders.summary);
  useReminderChanges(summary.reload);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<ReminderTab>('due');
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  const reload = summary.reload;
  useEffect(() => {
    const timer = window.setInterval(reload, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [reload]);

  useEffect(() => {
    if (!open) return;
    function onPointer(e: PointerEvent) {
      // Clicks inside an open dialog (snooze, reschedule) belong to the panel too.
      const target = e.target as Node;
      if (box.current?.contains(target) || (target instanceof Element && target.closest('dialog'))) return;
      setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
        setOpen(false);
        button.current?.focus();
      }
    }
    window.addEventListener('pointerdown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const attention = summary.data?.attention ?? 0;
  const label = attention > 0 ? `Notifications: ${attention} need attention` : 'Notifications';

  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          if (!open) {
            setTab((summary.data?.counts.missed ?? 0) > 0 ? 'missed' : 'due');
            summary.reload();
          }
          setOpen(!open);
        }}
        className="relative flex h-9 w-9 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      >
        <Bell size={18} aria-hidden="true" />
        {attention > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-[11px] leading-[18px] font-semibold text-white"
          >
            {attention > 99 ? '99+' : attention}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Notification centre"
          className={cn('absolute top-11 right-0 z-40 w-[34rem] max-w-[calc(100vw-2rem)] rounded-lg border border-slate-200 bg-surface shadow-xl')}
        >
          <div className="flex items-center justify-between px-4 pt-3">
            <h2 className="text-sm font-semibold text-slate-900">Notification centre</h2>
            <Link to="/reminders" onClick={() => setOpen(false)} className="text-xs font-medium text-brand-700 hover:underline">
              Open Reminders page
            </Link>
          </div>
          <ReminderBrowser
            compact
            tabs={NOTIFICATION_CENTRE_TABS}
            tab={tab}
            onTabChange={setTab}
            onOpenLead={() => setOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
