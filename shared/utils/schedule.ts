import { addDays, addHours, addMinutes, addMonths, addWeeks, addYears, isValid, startOfDay } from 'date-fns';
import type { QuickSchedule, ReminderState, SnoozeOption } from '../constants/domain';

/**
 * Date arithmetic for follow-ups and reminders. Times are stored as UTC ISO strings;
 * the arithmetic runs in the computer's local time zone, so "tomorrow" and "1 month"
 * keep the wall-clock time across daylight-saving changes, and months are calendar
 * months (31 January + 1 month = 28 or 29 February).
 */

export const QUICK_SCHEDULE_LABELS: Record<QuickSchedule, string> = {
  '1h': 'In 1 hour',
  '2h': 'In 2 hours',
  tomorrow: 'Tomorrow',
  '3d': 'In 3 days',
  '1w': 'In 1 week',
  '15d': 'In 15 days',
  '1m': 'In 1 month',
  '2m': 'In 2 months',
};

export const SNOOZE_LABELS: Record<SnoozeOption, string> = {
  '10m': '10 minutes',
  '30m': '30 minutes',
  '1h': '1 hour',
  tomorrow: 'Tomorrow, same time',
};

/** The length of each snooze choice, as the default-snooze setting stores it. */
export const SNOOZE_MINUTES: Record<SnoozeOption, number> = { '10m': 10, '30m': 30, '1h': 60, tomorrow: 1440 };

/** The snooze choice the setting asks for; 10 minutes if it names none of them. */
export function defaultSnoozeOption(minutes: number): SnoozeOption {
  return (Object.keys(SNOOZE_MINUTES) as SnoozeOption[]).find((o) => SNOOZE_MINUTES[o] === minutes) ?? '10m';
}

/** How long before its time a follow-up reminder alerts, in words. */
export function leadTimeLabel(minutes: number): string {
  if (minutes === 0) return 'At the follow-up time';
  if (minutes % 1440 === 0) return minutes === 1440 ? '1 day before' : `${minutes / 1440} days before`;
  if (minutes % 60 === 0) return minutes === 60 ? '1 hour before' : `${minutes / 60} hours before`;
  return `${minutes} minutes before`;
}

/** The time a quick choice points to, counted from `from`. */
export function applyQuickChoice(from: Date, choice: QuickSchedule | SnoozeOption): Date {
  switch (choice) {
    case '10m':
      return addMinutes(from, 10);
    case '30m':
      return addMinutes(from, 30);
    case '1h':
      return addHours(from, 1);
    case '2h':
      return addHours(from, 2);
    case 'tomorrow':
      return addDays(from, 1);
    case '3d':
      return addDays(from, 3);
    case '1w':
      return addWeeks(from, 1);
    case '15d':
      return addDays(from, 15);
    case '1m':
      return addMonths(from, 1);
    case '2m':
      return addMonths(from, 2);
  }
}

/** How far back a "new" time may be, for a form that took a while to fill in. */
export const PAST_SLACK_MS = 60 * 1000;
/** Nothing is scheduled further ahead than this. */
export const MAX_YEARS_AHEAD = 5;

/**
 * Checks a time chosen for a follow-up or reminder. Returns a message for the user,
 * or null when the time is usable.
 */
export function scheduleProblem(iso: string, now: Date): string | null {
  const time = new Date(iso);
  // A UTC timestamp whose date rolled over (30 February becomes 2 March) is not a real date.
  const rolledOver = /^\d{4}-\d{2}-\d{2}T.*Z$/.test(iso) && isValid(time) && time.toISOString().slice(0, 10) !== iso.slice(0, 10);
  if (!isValid(time) || rolledOver) return 'Enter a valid date and time.';
  if (time.getTime() < now.getTime() - PAST_SLACK_MS) return 'Choose a time in the future.';
  if (time > addYears(now, MAX_YEARS_AHEAD)) return `Choose a time within ${MAX_YEARS_AHEAD} years.`;
  return null;
}

/** A reminder's stored fields that decide its state. */
export interface ReminderTiming {
  status: string;
  scheduledAt: string;
  snoozedUntil: string | null;
}

/** When a reminder should alert: the snoozed time while snoozed, otherwise the scheduled time. */
export function reminderDueAt(r: ReminderTiming): string {
  return r.status === 'Snoozed' && r.snoozedUntil ? r.snoozedUntil : r.scheduledAt;
}

export function isActiveReminderStatus(status: string): boolean {
  return status === 'Pending' || status === 'Snoozed';
}

/**
 * The state shown to the user. Completed and Cancelled are stored. Otherwise: Snoozed or
 * Upcoming until the alert time, Due once it has passed today, Overdue from the next day.
 */
export function reminderState(r: ReminderTiming, now: Date): ReminderState {
  if (r.status === 'Completed') return 'Completed';
  if (r.status === 'Cancelled') return 'Cancelled';
  const due = new Date(reminderDueAt(r));
  if (due > now) return r.status === 'Snoozed' ? 'Snoozed' : 'Upcoming';
  return due < startOfDay(now) ? 'Overdue' : 'Due';
}

/**
 * Only a reminder that has come due (including a missed one) can be snoozed. Snoozing an
 * earlier one would replace its alert; changing a future time is what Reschedule is for.
 */
export function canSnooze(state: ReminderState): boolean {
  return state === 'Due' || state === 'Overdue';
}

/** Local day boundaries used by the follow-up views, as UTC timestamps. */
export function dayBoundaries(now: Date): { todayStart: string; tomorrowStart: string; dayAfterStart: string } {
  const today = startOfDay(now);
  return {
    todayStart: today.toISOString(),
    tomorrowStart: addDays(today, 1).toISOString(),
    dayAfterStart: addDays(today, 2).toISOString(),
  };
}
