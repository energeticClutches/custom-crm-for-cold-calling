import { format } from 'date-fns';
import type { Db } from '../../database/db';
import { insertActivity } from '../../database/repositories/history.repository';
import {
  countRemindersByTab,
  findReminderForFollowup,
  findReminderForMeeting,
  findReminderListRow,
  findReminderRow,
  insertReminderRow,
  markReminderMissed,
  markReminderNotified,
  queryReminderRows,
  setReminderDismissed,
  setReminderFinished,
  setReminderSnoozed,
  setReminderTime,
  undeliveredDueIds,
  updateReminderText,
  type ReminderListRow,
  type ReminderRow,
} from '../../database/repositories/reminders.repository';
import { getSetting } from '../../database/repositories/settings.repository';
import type { ReminderInput, ReminderListQuery, SnoozeInput } from '../../shared/schemas/followup';
import type { ReminderCounts, ReminderItem, ReminderSummary } from '../../shared/types/followups';
import type { Paged } from '../../shared/types/leads';
import {
  applyQuickChoice,
  canSnooze,
  isActiveReminderStatus,
  reminderState,
  scheduleProblem,
} from '../../shared/utils/schedule';
import { AppError } from '../ipc/errors';
import { requireActiveLead } from './activities.service';

/**
 * Reminders: stored in UTC, alert once at their time (or snoozed time), and are never
 * discarded or completed without the user. Every function takes `now` so the reminder
 * engine and the tests can run on an injected clock.
 *
 * A reminder may belong to a follow-up or a meeting (one each at most, enforced by unique
 * indexes); `attachReminder` and `finishLinkedReminder` are the entry points for those.
 */

export function toReminderItem(row: ReminderListRow, now: Date): ReminderItem {
  const timing = { status: row.status, scheduledAt: row.scheduled_at, snoozedUntil: row.snoozed_until };
  const state = reminderState(timing, now);
  return {
    id: row.id,
    leadId: row.lead_id,
    contactName: row.contact_name ?? '',
    companyName: row.company_name ?? '',
    leadArchived: row.lead_archived_at !== null,
    followupId: row.followup_id,
    meetingId: row.meeting_id,
    title: row.title,
    description: row.description ?? '',
    type: row.reminder_type,
    scheduledAt: row.scheduled_at,
    snoozedUntil: row.status === 'Snoozed' ? row.snoozed_until : null,
    dueAt: row.due_at,
    state,
    missed: row.missed_at !== null && (state === 'Due' || state === 'Overdue'),
    notifiedAt: row.notified_at,
    dismissedAt: row.notification_seen_at,
    completedAt: row.completed_at,
  };
}

export function getReminderItem(db: Db, id: number, now: Date): ReminderItem {
  const row = findReminderListRow(db, id);
  if (!row) throw new AppError('NOT_FOUND', 'That reminder could not be found.');
  return toReminderItem(row, now);
}

function requireReminder(db: Db, id: number): ReminderRow {
  const row = findReminderRow(db, id);
  if (!row) throw new AppError('NOT_FOUND', 'That reminder could not be found.');
  return row;
}

function requireActiveReminder(db: Db, id: number): ReminderRow {
  const row = requireReminder(db, id);
  if (!isActiveReminderStatus(row.status)) {
    throw new AppError('CONFLICT', `This reminder is already ${row.status.toLowerCase()}.`);
  }
  return row;
}

/** Throws a validation error unless the time can be scheduled. Returns it in stored form. */
export function requireScheduleTime(iso: string, now: Date): string {
  const problem = scheduleProblem(iso, now);
  if (problem) throw new AppError('VALIDATION', problem);
  return new Date(iso).toISOString();
}

/** A stored time in the user's date and time format, for timeline entries. */
export function describeTime(db: Db, iso: string): string {
  return format(new Date(iso), `${getSetting(db, 'date_format')}, ${getSetting(db, 'time_format')}`);
}

/** A reminder that is not part of a follow-up or meeting. */
export function createReminder(db: Db, input: ReminderInput, now: Date): { id: number } {
  return db.transaction(() => {
    if (input.leadId !== null) requireActiveLead(db, input.leadId);
    const at = requireScheduleTime(input.at, now);
    const id = insertReminderRow(
      db,
      {
        lead_id: input.leadId,
        followup_id: null,
        meeting_id: null,
        title: input.title,
        description: input.description || null,
        reminder_type: input.type,
        scheduled_at: at,
      },
      now.toISOString(),
    );
    if (input.leadId !== null) {
      insertActivity(db, {
        leadId: input.leadId,
        type: 'Reminder',
        title: `Reminder set: ${input.title}`,
        description: `For ${describeTime(db, at)}`,
        at: now.toISOString(),
        related: { entity: 'reminder', id },
      });
    }
    return { id };
  })();
}

export type ReminderLink = { followupId: number } | { meetingId: number };

function findLinked(db: Db, link: ReminderLink): ReminderRow | undefined {
  return 'followupId' in link ? findReminderForFollowup(db, link.followupId) : findReminderForMeeting(db, link.meetingId);
}

/**
 * Gives a follow-up or meeting its reminder, or updates the one it has: never a second
 * one. A new time (or bringing back a finished reminder) makes it alert again; an
 * unchanged time keeps its delivery state, so editing a title does not re-alert.
 * Call inside the caller's transaction.
 */
export function attachReminder(
  db: Db,
  link: ReminderLink,
  values: { leadId: number; title: string; description: string; type: string; at: string },
  now: Date,
): number {
  const stamp = now.toISOString();
  const text = { title: values.title, description: values.description || null, reminder_type: values.type };
  const existing = findLinked(db, link);
  if (!existing) {
    return insertReminderRow(
      db,
      {
        ...text,
        lead_id: values.leadId,
        followup_id: 'followupId' in link ? link.followupId : null,
        meeting_id: 'meetingId' in link ? link.meetingId : null,
        scheduled_at: values.at,
      },
      stamp,
    );
  }
  updateReminderText(db, existing.id, text, stamp);
  if (existing.scheduled_at !== values.at || !isActiveReminderStatus(existing.status)) {
    setReminderTime(db, existing.id, values.at, stamp);
  }
  return existing.id;
}

/** Completes or cancels the reminder of a follow-up or meeting, if it has an active one. */
export function finishLinkedReminder(db: Db, link: ReminderLink, status: 'Completed' | 'Cancelled', now: Date): void {
  const existing = findLinked(db, link);
  if (existing && isActiveReminderStatus(existing.status)) {
    setReminderFinished(db, existing.id, status, now.toISOString());
  }
}

/** Moves the reminder of a follow-up or meeting to a new time, keeping the same record. */
export function moveLinkedReminder(db: Db, link: ReminderLink, at: string, now: Date): void {
  const existing = findLinked(db, link);
  if (existing && isActiveReminderStatus(existing.status)) setReminderTime(db, existing.id, at, now.toISOString());
}

/** The time a snooze points to. A chosen time must be in the future. */
export function snoozeTime(input: SnoozeInput, now: Date): string {
  if ('option' in input) return applyQuickChoice(now, input.option).toISOString();
  const until = requireScheduleTime(input.until, now);
  if (new Date(until) <= now) throw new AppError('VALIDATION', 'Choose a time in the future.');
  return until;
}

/** Alerts again at the new time. The original time is kept and shown. Only once it is due. */
export function snoozeReminder(db: Db, input: SnoozeInput, now: Date): ReminderItem {
  return db.transaction(() => {
    const row = requireActiveReminder(db, input.id);
    const timing = { status: row.status, scheduledAt: row.scheduled_at, snoozedUntil: row.snoozed_until };
    if (!canSnooze(reminderState(timing, now))) {
      throw new AppError('CONFLICT', 'This reminder is not due yet. Use Reschedule to change its time.');
    }
    setReminderSnoozed(db, input.id, snoozeTime(input, now), now.toISOString());
    return getReminderItem(db, input.id, now);
  })();
}

/** A reminder on its own (not a follow-up's): sets a new time; the old one no longer alerts. */
export function rescheduleStandaloneReminder(db: Db, id: number, atInput: string, now: Date): ReminderItem {
  return db.transaction(() => {
    const row = requireActiveReminder(db, id);
    if (row.lead_id !== null) requireActiveLead(db, row.lead_id);
    const at = requireScheduleTime(atInput, now);
    setReminderTime(db, id, at, now.toISOString());
    if (row.lead_id !== null) {
      insertActivity(db, {
        leadId: row.lead_id,
        type: 'Reminder',
        title: `Reminder rescheduled: ${row.title}`,
        description: `From ${describeTime(db, row.scheduled_at)} to ${describeTime(db, at)}`,
        at: now.toISOString(),
        related: { entity: 'reminder', id },
      });
    }
    return getReminderItem(db, id, now);
  })();
}

/** Completes or cancels a reminder on its own. Follow-up reminders go through the follow-up. */
export function finishStandaloneReminder(db: Db, id: number, status: 'Completed' | 'Cancelled', now: Date): ReminderItem {
  return db.transaction(() => {
    const row = requireActiveReminder(db, id);
    setReminderFinished(db, id, status, now.toISOString());
    if (row.lead_id !== null) {
      insertActivity(db, {
        leadId: row.lead_id,
        type: 'Reminder',
        title: `Reminder ${status.toLowerCase()}: ${row.title}`,
        at: now.toISOString(),
        related: { entity: 'reminder', id },
      });
    }
    return getReminderItem(db, id, now);
  })();
}

/** Closes the alert. The reminder stays due (or missed) until it is handled. */
export function dismissReminder(db: Db, id: number, now: Date): ReminderItem {
  return db.transaction(() => {
    requireReminder(db, id);
    setReminderDismissed(db, id, now.toISOString());
    return getReminderItem(db, id, now);
  })();
}

export function requireReminderRow(db: Db, id: number): ReminderRow {
  return requireReminder(db, id);
}

export function listReminders(
  db: Db,
  query: ReminderListQuery,
  now: Date,
): Paged<ReminderItem> & { counts: ReminderCounts } {
  const filters = { leadId: query.leadId, search: query.search, type: query.type };
  const stamp = now.toISOString();
  const counts = countRemindersByTab(db, filters, stamp);
  const total = counts[query.tab];
  const page = Math.min(query.page, Math.max(1, Math.ceil(total / query.pageSize)));
  const { rows } = queryReminderRows(db, { ...filters, tab: query.tab }, stamp, {
    limit: query.pageSize,
    offset: (page - 1) * query.pageSize,
  });
  return { items: rows.map((r) => toReminderItem(r, now)), total, page, pageSize: query.pageSize, counts };
}

export function getReminderSummary(db: Db, now: Date): ReminderSummary {
  const counts = countRemindersByTab(db, { leadId: null, search: '', type: '' }, now.toISOString());
  return { counts, attention: counts.due + counts.missed };
}

/**
 * The reminder engine's tick: reminders whose time has come and that have not alerted,
 * marked as delivered so they alert only once. Returned oldest first.
 */
export function deliverDueReminders(db: Db, now: Date): ReminderItem[] {
  return db.transaction(() => {
    const stamp = now.toISOString();
    const ids = undeliveredDueIds(db, stamp);
    for (const id of ids) markReminderNotified(db, id, stamp);
    return ids.map((id) => getReminderItem(db, id, now));
  })();
}

/**
 * Run once when the app starts: reminders that became due while it was closed are marked
 * missed (and delivered, so they do not alert as if new). They stay in the notification
 * centre with their original times until the user handles them.
 */
export function recoverMissedReminders(db: Db, now: Date): ReminderItem[] {
  return db.transaction(() => {
    const stamp = now.toISOString();
    const ids = undeliveredDueIds(db, stamp);
    for (const id of ids) markReminderMissed(db, id, stamp);
    return ids.map((id) => getReminderItem(db, id, now));
  })();
}
