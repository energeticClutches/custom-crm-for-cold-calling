import type { FollowupView } from '../../shared/constants/domain';
import { dayBoundaries } from '../../shared/utils/schedule';
import { escapeLike, foldCase, type Db } from '../db';

/** SQL for follow-ups. Every time passed in is a UTC ISO string from the caller's clock. */

export interface FollowupRow {
  id: number;
  lead_id: number;
  followup_type: string;
  title: string;
  description: string | null;
  scheduled_at: string;
  priority: string;
  status: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface FollowupListRow extends FollowupRow {
  contact_name: string;
  company_name: string | null;
  lead_archived_at: string | null;
  reminder_id: number | null;
}

export interface FollowupValues {
  followup_type: string;
  title: string;
  description: string | null;
  scheduled_at: string;
  priority: string;
}

export function insertFollowupRow(db: Db, leadId: number, values: FollowupValues, now: string): number {
  return Number(
    db
      .prepare(
        `INSERT INTO followups (lead_id, followup_type, title, description, scheduled_at, priority, status,
                                created_at, updated_at)
         VALUES (@lead_id, @followup_type, @title, @description, @scheduled_at, @priority, 'Pending', @now, @now)`,
      )
      .run({ ...values, lead_id: leadId, now }).lastInsertRowid,
  );
}

export function updateFollowupRow(db: Db, id: number, values: FollowupValues, now: string): void {
  db.prepare(
    `UPDATE followups SET followup_type = @followup_type, title = @title, description = @description,
            scheduled_at = @scheduled_at, priority = @priority, updated_at = @now
     WHERE id = @id`,
  ).run({ ...values, id, now });
}

export function setFollowupScheduledAt(db: Db, id: number, at: string, now: string): void {
  db.prepare('UPDATE followups SET scheduled_at = ?, updated_at = ? WHERE id = ?').run(at, now, id);
}

export function setFollowupFinished(db: Db, id: number, status: 'Completed' | 'Cancelled', now: string): void {
  db.prepare(
    `UPDATE followups SET status = @status, completed_at = CASE WHEN @status = 'Completed' THEN @now END,
            updated_at = @now
     WHERE id = @id`,
  ).run({ id, status, now });
}

export function findFollowupRow(db: Db, id: number): FollowupRow | undefined {
  return db.prepare('SELECT * FROM followups WHERE id = ?').get(id) as FollowupRow | undefined;
}

/**
 * Sets the lead's "next follow-up" to its earliest pending follow-up (overdue ones
 * included, since they still need doing), or clears it when none is pending.
 */
export function refreshNextFollowup(db: Db, leadId: number): void {
  db.prepare(
    `UPDATE leads SET next_followup_at =
       (SELECT MIN(scheduled_at) FROM followups WHERE lead_id = @leadId AND status = 'Pending')
     WHERE id = @leadId`,
  ).run({ leadId });
}

export interface FollowupWhere {
  view: FollowupView;
  leadId: number | null;
  search: string;
  type: string;
  priority: string;
}

function viewCondition(view: FollowupView): string | null {
  switch (view) {
    case 'today':
      return `f.status = 'Pending' AND f.scheduled_at >= @todayStart AND f.scheduled_at < @tomorrowStart`;
    case 'tomorrow':
      return `f.status = 'Pending' AND f.scheduled_at >= @tomorrowStart AND f.scheduled_at < @dayAfterStart`;
    case 'upcoming':
      return `f.status = 'Pending' AND f.scheduled_at >= @dayAfterStart`;
    case 'overdue':
      return `f.status = 'Pending' AND f.scheduled_at < @now`;
    case 'completed':
      return `f.status = 'Completed'`;
    case 'all':
      return null;
  }
}

function baseWhere(where: Omit<FollowupWhere, 'view'>, now: Date) {
  const parts: string[] = [];
  const params: Record<string, unknown> = { now: now.toISOString(), ...dayBoundaries(now) };
  if (where.leadId !== null) {
    parts.push('f.lead_id = @leadId');
    params['leadId'] = where.leadId;
  }
  if (where.type) {
    parts.push('f.followup_type = @type');
    params['type'] = where.type;
  }
  if (where.priority) {
    parts.push('f.priority = @priority');
    params['priority'] = where.priority;
  }
  const search = where.search.trim();
  if (search) {
    parts.push(
      `(${['f.title', 'f.description', 'l.contact_name', 'c.company_name']
        .map((f) => `fold_case(${f}) LIKE @search ESCAPE '\\'`)
        .join(' OR ')})`,
    );
    params['search'] = `%${escapeLike(foldCase(search))}%`;
  }
  return { parts, params };
}

const FROM = `FROM followups f JOIN leads l ON l.id = f.lead_id LEFT JOIN companies c ON c.id = l.company_id`;

function orderFor(view: FollowupView): string {
  if (view === 'completed') return ' ORDER BY f.completed_at DESC, f.id DESC';
  if (view === 'all') return ' ORDER BY f.scheduled_at DESC, f.id DESC';
  return ' ORDER BY f.scheduled_at, f.id';
}

export function queryFollowupRows(
  db: Db,
  where: FollowupWhere,
  now: Date,
  range: { limit: number; offset: number },
): { rows: FollowupListRow[]; total: number } {
  const { parts, params } = baseWhere(where, now);
  const view = viewCondition(where.view);
  if (view) parts.push(view);
  const sql = parts.length ? ` WHERE ${parts.join(' AND ')}` : '';
  const total = (db.prepare(`SELECT COUNT(*) AS n ${FROM}${sql}`).get(params) as { n: number }).n;
  const rows = db
    .prepare(
      `SELECT f.*, l.contact_name, c.company_name, l.archived_at AS lead_archived_at,
              (SELECT r.id FROM reminders r WHERE r.followup_id = f.id) AS reminder_id
       ${FROM}${sql}${orderFor(where.view)} LIMIT @limit OFFSET @offset`,
    )
    .all({ ...params, ...range }) as FollowupListRow[];
  return { rows, total };
}

export function countFollowupsByView(
  db: Db,
  where: Omit<FollowupWhere, 'view'>,
  now: Date,
): Record<FollowupView, number> {
  const { parts, params } = baseWhere(where, now);
  const sql = parts.length ? ` WHERE ${parts.join(' AND ')}` : '';
  const views: FollowupView[] = ['today', 'tomorrow', 'upcoming', 'overdue', 'completed', 'all'];
  const sum = (view: FollowupView) =>
    `COALESCE(SUM(CASE WHEN ${viewCondition(view) ?? '1'} THEN 1 ELSE 0 END), 0) AS "${view}"`;
  return db.prepare(`SELECT ${views.map(sum).join(', ')} ${FROM}${sql}`).get(params) as Record<FollowupView, number>;
}
