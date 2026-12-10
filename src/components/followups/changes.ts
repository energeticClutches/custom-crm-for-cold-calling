import { useEffect } from 'react';

/**
 * Tells every follow-up and reminder view on screen (lists, the bell, the lead profile)
 * that something changed, so they reload. Alerts from the main process trigger it too.
 */
const listeners = new Set<() => void>();

export function announceReminderChange(): void {
  for (const listener of [...listeners]) listener();
}

/** Calls `reload` whenever follow-ups or reminders change anywhere in the app. */
export function useReminderChanges(reload: () => void): void {
  useEffect(() => {
    listeners.add(reload);
    return () => {
      listeners.delete(reload);
    };
  }, [reload]);
}
