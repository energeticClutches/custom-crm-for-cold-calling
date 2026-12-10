import type { Db } from '../../database/db';
import type { ReminderItem } from '../../shared/types/followups';
import { deliverDueReminders, recoverMissedReminders } from './reminders.service';

/** Where alerts go. The Electron implementation shows Windows and in-app notifications. */
export interface ReminderNotifier {
  /** Reminders whose time has come while the app is running (open or minimised). */
  due(reminders: ReminderItem[]): void;
  /** Reminders that became due while the app was closed, found at startup. */
  missed(reminders: ReminderItem[]): void;
}

export interface ReminderEngineOptions {
  db: Db;
  notifier: ReminderNotifier;
  /** Injected so tests can move time without waiting. */
  now?: () => Date;
  intervalMs?: number;
  timers?: {
    setInterval: (fn: () => void, ms: number) => unknown;
    clearInterval: (handle: unknown) => void;
  };
  logError?: (message: string, err: unknown) => void;
}

export const DEFAULT_CHECK_INTERVAL_MS = 15_000;

/**
 * Checks for due reminders on a timer in the main process, for as long as the app runs.
 * There is nothing outside the process: when the app quits, the timer goes with it, and
 * reminders that fall due while it is closed are picked up as missed on the next start.
 */
export function createReminderEngine(options: ReminderEngineOptions) {
  const now = options.now ?? (() => new Date());
  const timers = options.timers ?? {
    setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
    clearInterval: (handle: unknown) => clearInterval(handle as ReturnType<typeof setInterval>),
  };
  const logError = options.logError ?? (() => undefined);
  let handle: unknown = null;

  function tick(): ReminderItem[] {
    try {
      const due = deliverDueReminders(options.db, now());
      if (due.length > 0) options.notifier.due(due);
      return due;
    } catch (err) {
      logError('Reminder check failed', err);
      return [];
    }
  }

  return {
    /** Recovers missed reminders, then checks now and on every interval. */
    start(): ReminderItem[] {
      let missed: ReminderItem[] = [];
      try {
        missed = recoverMissedReminders(options.db, now());
        if (missed.length > 0) options.notifier.missed(missed);
      } catch (err) {
        logError('Missed-reminder recovery failed', err);
      }
      tick();
      if (handle === null) handle = timers.setInterval(tick, options.intervalMs ?? DEFAULT_CHECK_INTERVAL_MS);
      return missed;
    },
    /** One check, e.g. straight after a reminder changed. */
    tick,
    stop(): void {
      if (handle !== null) timers.clearInterval(handle);
      handle = null;
    },
    get running(): boolean {
      return handle !== null;
    },
  };
}

export type ReminderEngine = ReturnType<typeof createReminderEngine>;
