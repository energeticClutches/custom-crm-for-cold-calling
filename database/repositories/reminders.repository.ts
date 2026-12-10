import type { ReminderTab } from '../../shared/constants/domain';
import { escapeLike, foldCase, type Db } from '../db';

/** SQL for reminders. Every time passed in is a UTC ISO string from the caller's clock. */

export interface ReminderRow {
  id: number;
  lead_id: number | null;
  followup_id: number | null;
  meeting_id: number | null;
  title: string;
  description: string | null;
  reminder_type: string;
  scheduled_at: string;
  status: string;
  snoozed_until: string | null;
  completed_at: string | null;
  notified_at: string | null;
  notification_seen_at: string | null;
  missed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** A reminder with its lead and company names, as lists need it. */
export interface ReminderListRow extends ReminderRow {
  due_at: string;
  contact_name: string | null;
  company_name: string | null;
  lead_archived_at: string | null;
}

/** When a reminder alerts. Must match reminderDueAt() in shared/utils/schedule.ts. */
const DUE_AT = `(CASE WHEN r.status = 'Snoozed' AND r.snoozed_until IS NOT NULL THEN r.snoozed_until ELSE r.scheduled_at END)`;
const ACTIVE = `r.status IN ('Pending', 'Snoozed')`;

const SELECT_LIST = `
  SELECT r.*, ${DUE_AT} AS due_at, l.contact_name, c.company_name, l.archived_at AS lead_archived_at
  FROM reminders r
  LEFT JOIN leads l ON l.id = r.lead_id
  LEFT JOIN companies c ON c.id = l.company_id`;

export function insertReminderRow(
  db: Db,
  values: {
    lead_id: number | null;
    followup_id: number | null;
    meeting_id: number | null;
    title: string;
    description: string | null;
    reminder_type: string;
    scheduled_at: string;
  },
  now: string,
): number {
  return Number(
    db
      .prepare(
        `INSERT INTO reminders (lead_id, followup_id, meeting_id, title, description, reminder_type, scheduled_at,
                                status, created_at, updated_at)
         VALUES (@lead_id, @followup_id, @meeting_id, @title, @description, @reminder_type, @scheduled_at,
                 'Pending', @now, @now)`,
      )
      .run({ ...values, now }).lastInsertRowid,
  );
}

export function findReminderRow(db: Db, id: number): ReminderRow | undefined {
  return db.prepare('SELECT * FROM reminders WHERE id = ?').get(id) as ReminderRow | undefined;
}

export function findReminderListRow(db: Db, id: number): ReminderListRow | undefined {
  return db.prepare(`${SELECT_LIST} WHERE r.id = ?`).get(id) as ReminderListRow | undefined;
}

export function findReminderForFollowup(db: Db, followupId: number): ReminderRow | undefined {
  return db.prepare('SELECT * FROM reminders WHERE followup_id = ?').get(followupId) as ReminderRow | undefined;
}

export function findReminderForMeeting(db: Db, meetingId: number): ReminderRow | undefined {
  return db.prepare('SELECT * FROM reminders WHERE meeting_id = ?').get(meetingId) as ReminderRow | undefined;
}

/** Changes title, description and type without touching the time or delivery. */
export function updateReminderText(
  db: Db,
  id: number,
  values: { title: string; description: string | null; reminder_type: string },
  now: string,
): void {
  db.prepare(
    `UPDATE reminders SET title = @title, description = @description, reminder_type = @reminder_type, updated_at = @now
     WHERE id = @id`,
  ).run({ ...values, id, now });
}

/**
 * Sets a new time and makes the reminder alert again at it: Pending, not snoozed,
 * not yet delivered, not missed. Used by reschedule, and to bring back a finished one.
 */
export function setReminderTime(db: Db, id: number, at: string, now: string): void {
  db.prepare(
    `UPDATE reminders SET scheduled_at = @at, status = 'Pending', snoozed_until = NULL, completed_at = NULL,
            notified_at = NULL, notification_seen_at = NULL, missed_at = NULL, updated_at = @now
     WHERE id = @id`,
  ).run({ id, at, now });
}

/** Snoozes: keeps the original time, alerts again at `until`. */
export function setReminderSnoozed(db: Db, id: number, until: string, now: string): void {
  db.prepare(
    `UPDATE reminders SET status = 'Snoozed', snoozed_until = @until, notified_at = NULL,
            notification_seen_at = NULL, missed_at = NULL, updated_at = @now
     WHERE id = @id`,
  ).run({ id, until, now });
}

export function setReminderFinished(db: Db, id: number, status: 'Completed' | 'Cancelled', now: string): void {
  db.prepare(
    `UPDATE reminders SET status = @status, completed_at = CASE WHEN @status = 'Completed' THEN @now END,
            updated_at = @now
     WHERE id = @id`,
  ).run({ id, status, now });
}

/** Dismissing an alert only records that it was seen. */
export function setReminderDismissed(db: Db, id: number, now: string): void {
  db.prepare(
    'UPDATE reminders SET notification_seen_at = COALESCE(notification_seen_at, @now), updated_at = @now WHERE id = @id',
  ).run({ id, now });
}

/**
 * Active reminders whose time has come and that have not alerted yet, oldest first.
 * The engine marks them delivered in the same transaction.
 */
export function undeliveredDueIds(db: Db, now: string): number[] {
  return (
    db
      .prepare(
        `SELECT r.id FROM reminders r
         WHERE ${ACTIVE} AND r.notified_at IS NULL AND r.missed_at IS NULL AND ${DUE_AT} <= @now
         ORDER BY ${DUE_AT}, r.id`,
      )
      .all({ now }) as { id: number }[]
  ).map((r) => r.id);
}

export function markReminderNotified(db: Db, id: number, now: string): void {
  db.prepare('UPDATE reminders SET notified_at = @now WHERE id = @id AND notified_at IS NULL').run({ id, now });
}

export function markReminderMissed(db: Db, id: number, now: string): void {
  db.prepare(
    'UPDATE reminders SET notified_at = COALESCE(notified_at, @now), missed_at = @now WHERE id = @id AND missed_at IS NULL',
  ).run({ id, now });
}

export interface ReminderWhere {
  tab: ReminderTab;
  leadId: number | null;
  search: string;
  type: string;
}

function tabCondition(tab: ReminderTab): string | null {
  switch (tab) {
    case 'due':
      return `${ACTIVE} AND ${DUE_AT} <= @now AND r.missed_at IS NULL`;
    case 'missed':
      return `${ACTIVE} AND ${DUE_AT} <= @now AND r.missed_at IS NOT NULL`;
    case 'upcoming':
      return `${ACTIVE} AND ${DUE_AT} > @now`;
    case 'completed':
      return `r.status = 'Completed'`;
    case 'cancelled':
      return `r.status = 'Cancelled'`;
    case 'all':
      return null;
  }
}

/** Filters other than the tab. */
function baseWhere(where: Omit<ReminderWhere, 'tab'>): { parts: string[]; params: Record<string, unknown> } {
  const parts: string[] = [];
  const params: Record<string, unknown> = {};
  if (where.leadId !== null) {
    parts.push('r.lead_id = @leadId');
    params['leadId'] = where.leadId;
  }
  if (where.type) {
    parts.push('r.reminder_type = @type');
    params['type'] = where.type;
  }
  const search = where.search.trim();
  if (search) {
    parts.push(
      `(${['r.title', 'r.description', 'l.contact_name', 'c.company_name']
        .map((f) => `fold_case(${f}) LIKE @search ESCAPE '\\'`)
        .join(' OR ')})`,
    );
    params['search'] = `%${escapeLike(foldCase(search))}%`;
  }
  return { parts, params };
}

function orderFor(tab: ReminderTab): string {
  if (tab === 'completed') return ' ORDER BY r.completed_at DESC, r.id DESC';
  if (tab === 'all' || tab === 'cancelled') return ` ORDER BY ${DUE_AT} DESC, r.id DESC`;
  return ` ORDER BY ${DUE_AT}, r.id`;
}

export function queryReminderRows(
  db: Db,
  where: ReminderWhere,
  now: string,
  range: { limit: number; offset: number },
): { rows: ReminderListRow[]; total: number } {
  const { parts, params } = baseWhere(where);
  const tab = tabCondition(where.tab);
  if (tab) parts.push(tab);
  const sql = parts.length ? ` WHERE ${parts.join(' AND ')}` : '';
  const all = { ...params, now };
  const total = (
    db
      .prepare(`SELECT COUNT(*) AS n FROM reminders r LEFT JOIN leads l ON l.id = r.lead_id
                LEFT JOIN companies c ON c.id = l.company_id${sql}`)
      .get(all) as { n: number }
  ).n;
  const rows = db
    .prepare(`${SELECT_LIST}${sql}${orderFor(where.tab)} LIMIT @limit OFFSET @offset`)
    .all({ ...all, ...range }) as ReminderListRow[];
  return { rows, total };
}

/** How many reminders each tab holds, with the same filters. */
export function countRemindersByTab(
  db: Db,
  where: Omit<ReminderWhere, 'tab'>,
  now: string,
): Record<ReminderTab, number> {
  const { parts, params } = baseWhere(where);
  const sql = parts.length ? ` WHERE ${parts.join(' AND ')}` : '';
  const sum = (tab: ReminderTab) => `COALESCE(SUM(CASE WHEN ${tabCondition(tab) ?? '1'} THEN 1 ELSE 0 END), 0) AS "${tab}"`;
  return db
    .prepare(
      `SELECT ${(['due', 'missed', 'upcoming', 'completed', 'cancelled', 'all'] as const).map(sum).join(', ')}
       FROM reminders r LEFT JOIN leads l ON l.id = r.lead_id LEFT JOIN companies c ON c.id = l.company_id${sql}`,
    )
    .get({ ...params, now }) as Record<ReminderTab, number>;
}

/** The earliest time an active, not yet delivered reminder will alert, or null. */
export function nextUndeliveredDueAt(db: Db): string | null {
  const row = db
    .prepare(`SELECT MIN(${DUE_AT}) AS t FROM reminders r WHERE ${ACTIVE} AND r.notified_at IS NULL AND r.missed_at IS NULL`)
    .get() as { t: string | null };
  return row.t;
}
