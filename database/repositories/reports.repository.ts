import { CONNECTED_OUTCOMES, INTERACTION_TYPES, INTERESTED_OUTCOME, INTERESTED_STATUS } from '../../shared/constants/reports';
import type { Interaction, StatusCount } from '../../shared/types/reports';
import type { Db } from '../db';

/**
 * Read-only SQL for the dashboard and reports, plus the saved end-of-day summaries.
 * Every range is [start, end) in UTC. Each figure comes from exactly one table, so
 * nothing is counted twice: calls from call_logs (not from the timeline's "Call" rows),
 * emails and LinkedIn from activities, follow-ups and meetings from their own tables.
 */
export interface UtcRange {
  start: string;
  end: string;
}

const between = (column: string) => `${column} >= @start AND ${column} < @end`;

function count(db: Db, sql: string, params: object): number {
  return (db.prepare(sql).get(params) as { n: number }).n;
}

export function callsBetween(db: Db, range: UtcRange): { at: string; outcome: string }[] {
  return db
    .prepare(`SELECT call_datetime AS at, call_outcome AS outcome FROM call_logs WHERE ${between('call_datetime')}`)
    .all(range) as { at: string; outcome: string }[];
}

export function countLeadsAdded(db: Db, range: UtcRange): number {
  return count(db, `SELECT COUNT(*) AS n FROM leads WHERE ${between('created_at')}`, range);
}

/** Leads whose earliest contact of any kind falls in the range. */
export function countFirstContacts(db: Db, range: UtcRange): number {
  return count(
    db,
    `SELECT COUNT(*) AS n FROM (
       SELECT lead_id FROM (
         SELECT lead_id, call_datetime AS at FROM call_logs
         UNION ALL
         SELECT lead_id, activity_datetime FROM activities WHERE activity_type IN ('Email', 'WhatsApp', 'LinkedIn')
         UNION ALL
         SELECT lead_id, meeting_datetime FROM meetings WHERE meeting_status = 'Completed'
       )
       GROUP BY lead_id HAVING MIN(at) >= @start AND MIN(at) < @end
     )`,
    range,
  );
}

/** Distinct leads: a call and a status change on the same lead count once. */
export function countInterestedLeads(db: Db, range: UtcRange): number {
  return count(
    db,
    `SELECT COUNT(*) AS n FROM (
       SELECT lead_id FROM call_logs WHERE call_outcome = @outcome AND ${between('call_datetime')}
       UNION
       SELECT lead_id FROM activities
        WHERE activity_type = 'Status Change' AND activity_title = @title AND ${between('activity_datetime')}
     )`,
    { ...range, outcome: INTERESTED_OUTCOME, title: `Status changed to ${INTERESTED_STATUS}` },
  );
}

export function countActivities(db: Db, type: 'Email' | 'LinkedIn', range: UtcRange): number {
  return count(
    db,
    `SELECT COUNT(*) AS n FROM activities WHERE activity_type = @type AND ${between('activity_datetime')}`,
    { ...range, type },
  );
}

export function countFollowupsCompleted(db: Db, range: UtcRange): number {
  return count(db, `SELECT COUNT(*) AS n FROM followups WHERE status = 'Completed' AND ${between('completed_at')}`, range);
}

/** Follow-ups by the time they were scheduled for. Cancelled ones are left out. */
export function followupsScheduledBetween(db: Db, range: UtcRange): { at: string; status: string }[] {
  return db
    .prepare(
      `SELECT scheduled_at AS at, status FROM followups
       WHERE status <> 'Cancelled' AND ${between('scheduled_at')}`,
    )
    .all(range) as { at: string; status: string }[];
}

export function countMeetingsAdded(db: Db, range: UtcRange): number {
  return count(db, `SELECT COUNT(*) AS n FROM meetings WHERE ${between('created_at')}`, range);
}

/** Meetings by the time they are (or were) to be held. */
export function meetingsHeldBetween(db: Db, range: UtcRange): { at: string; status: string }[] {
  return db
    .prepare(
      `SELECT meeting_datetime AS at, meeting_status AS status FROM meetings WHERE ${between('meeting_datetime')}`,
    )
    .all(range) as { at: string; status: string }[];
}

export function activeLeadStatuses(db: Db): StatusCount[] {
  return db
    .prepare(
      `SELECT lead_status AS status, COUNT(*) AS count FROM leads WHERE archived_at IS NULL
       GROUP BY lead_status ORDER BY count DESC, status COLLATE NOCASE`,
    )
    .all() as StatusCount[];
}

/** For each step, how many active leads have reached it. */
export function conversionCounts(
  db: Db,
  convertedStatus: string,
): { total: number; contacted: number; connected: number; meeting: number; converted: number } {
  const outcomes = CONNECTED_OUTCOMES.map((_, i) => `@o${i}`).join(', ');
  const params = {
    converted: convertedStatus,
    ...Object.fromEntries(CONNECTED_OUTCOMES.map((o, i) => [`o${i}`, o])),
  };
  return db
    .prepare(
      `SELECT COUNT(*) AS total,
              COUNT(l.last_contacted_at) AS contacted,
              COALESCE(SUM(EXISTS (SELECT 1 FROM call_logs k
                                   WHERE k.lead_id = l.id AND k.call_outcome IN (${outcomes}))), 0) AS connected,
              COALESCE(SUM(EXISTS (SELECT 1 FROM meetings m
                                   WHERE m.lead_id = l.id AND m.meeting_status <> 'Cancelled')), 0) AS meeting,
              COALESCE(SUM(l.lead_status = @converted), 0) AS converted
       FROM leads l WHERE l.archived_at IS NULL`,
    )
    .get(params) as ReturnType<typeof conversionCounts>;
}

export interface InteractionWhere {
  type: string;
  start: string | null;
  end: string | null;
}

function interactionWhere(where: InteractionWhere): { sql: string; params: Record<string, unknown> } {
  const params: Record<string, unknown> = {};
  const parts: string[] = [];
  if (where.type) {
    parts.push('a.activity_type = @type');
    params['type'] = where.type;
  } else {
    parts.push(`a.activity_type IN (${INTERACTION_TYPES.map((t) => `'${t}'`).join(', ')})`);
  }
  if (where.start) {
    parts.push('a.activity_datetime >= @start');
    params['start'] = where.start;
  }
  if (where.end) {
    parts.push('a.activity_datetime < @end');
    params['end'] = where.end;
  }
  return { sql: ` WHERE ${parts.join(' AND ')}`, params };
}

export function countInteractions(db: Db, where: InteractionWhere): number {
  const { sql, params } = interactionWhere(where);
  return count(db, `SELECT COUNT(*) AS n FROM activities a${sql}`, params);
}

/** Newest first. */
export function queryInteractions(db: Db, where: InteractionWhere, range: { limit: number; offset: number }): Interaction[] {
  const { sql, params } = interactionWhere(where);
  return db
    .prepare(
      `SELECT a.id, a.lead_id AS leadId, l.contact_name AS contactName, COALESCE(c.company_name, '') AS companyName,
              a.activity_type AS type, a.activity_title AS title, COALESCE(a.activity_description, '') AS description,
              a.activity_datetime AS at
       FROM activities a JOIN leads l ON l.id = a.lead_id LEFT JOIN companies c ON c.id = l.company_id${sql}
       ORDER BY a.activity_datetime DESC, a.id DESC LIMIT @limit OFFSET @offset`,
    )
    .all({ ...params, ...range }) as Interaction[];
}

export interface DailyReportRow {
  report_date: string;
  report_content: string;
  metrics_snapshot: string;
  updated_at: string;
}

export function findDailyReport(db: Db, date: string): DailyReportRow | undefined {
  return db.prepare('SELECT * FROM daily_reports WHERE report_date = ?').get(date) as DailyReportRow | undefined;
}

/** One saved summary per day. */
export function saveDailyReport(db: Db, date: string, content: string, snapshot: object, now: string): void {
  db.prepare(
    `INSERT INTO daily_reports (report_date, report_content, metrics_snapshot, created_at, updated_at)
     VALUES (@date, @content, @snapshot, @now, @now)
     ON CONFLICT (report_date) DO UPDATE SET report_content = excluded.report_content,
       metrics_snapshot = excluded.metrics_snapshot, updated_at = excluded.updated_at`,
  ).run({ date, content, snapshot: JSON.stringify(snapshot), now });
}
