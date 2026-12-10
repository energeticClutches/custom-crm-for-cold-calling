import type { Migration } from './types';

/**
 * Reminder delivery tracking. `notified_at` (migration 001) records that a reminder has
 * alerted, so it alerts once. `missed_at` records that it became due while the app was
 * closed: it is shown as missed until it is completed, snoozed, rescheduled or cancelled.
 * The index serves the reminder engine's "what is due and not yet delivered" query.
 */
export const migration004: Migration = {
  version: 4,
  name: 'reminder_delivery',
  up: `
ALTER TABLE reminders ADD COLUMN missed_at TEXT;
CREATE INDEX idx_reminders_undelivered ON reminders (status, notified_at);
`,
};
