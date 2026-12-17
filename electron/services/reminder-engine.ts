import type { Db } from '../../database/db';
import { nextUndeliveredDueAt } from '../../database/repositories/reminders.repository';
import type { ReminderItem } from '../../shared/types/followups';
import { deliverDueReminders, recoverMissedReminders } from './reminders.service';

/** Where alerts go. The Electron implementation shows Windows and in-app notifications. */
export interface ReminderNotifier {
  /** Reminders whose time has come while the app is running (open or minimised). */
  due(reminders: ReminderItem[]): void;
  /** Reminders that became due while the app was closed, found at startup. */
  missed(reminders: ReminderItem[]): void;
  /** Reminders that were deleted (their lead was removed): withdraw any alert already shown for them. */
  removed?(reminderIds: number[]): void;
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
    /** Optional: wakes the engine exactly when the next reminder is due, between interval checks. */
    setTimeout?: (fn: () => void, ms: number) => unknown;
    clearTimeout?: (handle: unknown) => void;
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
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  };
  const intervalMs = options.intervalMs ?? DEFAULT_CHECK_INTERVAL_MS;
  const logError = options.logError ?? (() => undefined);
  let handle: unknown = null;
  let wake: unknown = null;

  /** If the next reminder is due before the next interval check, wake up for it exactly. */
  function scheduleWake(): void {
    if (!timers.setTimeout || !timers.clearTimeout || handle === null) return;
    if (wake !== null) timers.clearTimeout(wake);
    wake = null;
    const next = nextUndeliveredDueAt(options.db);
    if (!next) return;
    const wait = new Date(next).getTime() - now().getTime();
    if (wait > 0 && wait < intervalMs) {
      wake = timers.setTimeout(() => {
        wake = null;
        tick();
      }, wait + 50);
    }
  }

  function tick(): ReminderItem[] {
    try {
      const due = deliverDueReminders(options.db, now());
      if (due.length > 0) options.notifier.due(due);
      scheduleWake();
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
      if (handle === null) handle = timers.setInterval(tick, intervalMs);
      tick();
      return missed;
    },
    /** One check, e.g. straight after a reminder changed. */
    tick,
    /**
     * Reminders were deleted. Nothing is held in memory apart from the wake-up timer, which
     * is re-planned from the database, so a deleted reminder cannot fire; alerts already
     * shown for it are withdrawn.
     */
    removed(reminderIds: number[]): void {
      try {
        options.notifier.removed?.(reminderIds);
      } catch (err) {
        logError('Alerts for deleted reminders could not be withdrawn', err);
      }
      scheduleWake();
    },
    stop(): void {
      if (handle !== null) timers.clearInterval(handle);
      if (wake !== null) timers.clearTimeout?.(wake);
      handle = null;
      wake = null;
    },
    get running(): boolean {
      return handle !== null;
    },
  };
}

export type ReminderEngine = ReturnType<typeof createReminderEngine>;
