import type { MeetingStatus, MeetingView } from '../../shared/constants/domain';
import { escapeLike, foldCase, type Db } from '../db';

/** SQL for meetings. Every time passed in is a UTC ISO string from the caller's clock. */

export interface MeetingRow {
  id: number;
  lead_id: number;
  meeting_title: string;
  meeting_datetime: string;
  meeting_platform: string | null;
  meeting_link: string | null;
  meeting_purpose: string | null;
  meeting_notes: string | null;
  meeting_status: MeetingStatus;
  created_at: string;
  updated_at: string;
}

export interface MeetingListRow extends MeetingRow {
  contact_name: string;
  company_name: string | null;
  lead_archived_at: string | null;
}

export type MeetingValues = Omit<MeetingRow, 'id' | 'lead_id' | 'created_at' | 'updated_at'>;

export function insertMeetingRow(db: Db, leadId: number, values: MeetingValues, now: string): number {
  return Number(
    db
      .prepare(
        `INSERT INTO meetings (lead_id, meeting_title, meeting_datetime, meeting_platform, meeting_link,
                               meeting_purpose, meeting_notes, meeting_status, created_at, updated_at)
         VALUES (@lead_id, @meeting_title, @meeting_datetime, @meeting_platform, @meeting_link,
                 @meeting_purpose, @meeting_notes, @meeting_status, @now, @now)`,
      )
      .run({ ...values, lead_id: leadId, now }).lastInsertRowid,
  );
}

export function updateMeetingRow(db: Db, id: number, values: MeetingValues, now: string): void {
  db.prepare(
    `UPDATE meetings SET meeting_title = @meeting_title, meeting_datetime = @meeting_datetime,
            meeting_platform = @meeting_platform, meeting_link = @meeting_link, meeting_purpose = @meeting_purpose,
            meeting_notes = @meeting_notes, meeting_status = @meeting_status, updated_at = @now
     WHERE id = @id`,
  ).run({ ...values, id, now });
}

export function setMeetingTime(db: Db, id: number, at: string, status: MeetingStatus, now: string): void {
  db.prepare('UPDATE meetings SET meeting_datetime = ?, meeting_status = ?, updated_at = ? WHERE id = ?').run(
    at,
    status,
    now,
    id,
  );
}

export function setMeetingStatus(db: Db, id: number, status: MeetingStatus, now: string): void {
  db.prepare('UPDATE meetings SET meeting_status = ?, updated_at = ? WHERE id = ?').run(status, now, id);
}

export function findMeetingRow(db: Db, id: number): MeetingRow | undefined {
  return db.prepare('SELECT * FROM meetings WHERE id = ?').get(id) as MeetingRow | undefined;
}

export interface MeetingWhere {
  view: MeetingView;
  leadId: number | null;
  search: string;
  status: string;
}

const OPEN = `m.meeting_status IN ('Scheduled', 'Rescheduled')`;

function viewCondition(view: MeetingView): string | null {
  switch (view) {
    case 'upcoming':
      return `${OPEN} AND m.meeting_datetime >= @now`;
    case 'awaiting':
      return `${OPEN} AND m.meeting_datetime < @now`;
    case 'closed':
      return `NOT ${OPEN}`;
    case 'all':
      return null;
  }
}

function baseWhere(where: Omit<MeetingWhere, 'view'>, now: string) {
  const parts: string[] = [];
  const params: Record<string, unknown> = { now };
  if (where.leadId !== null) {
    parts.push('m.lead_id = @leadId');
    params['leadId'] = where.leadId;
  }
  if (where.status) {
    parts.push('m.meeting_status = @status');
    params['status'] = where.status;
  }
  const search = where.search.trim();
  if (search) {
    parts.push(
      `(${['m.meeting_title', 'm.meeting_purpose', 'm.meeting_platform', 'l.contact_name', 'c.company_name']
        .map((f) => `fold_case(${f}) LIKE @search ESCAPE '\\'`)
        .join(' OR ')})`,
    );
    params['search'] = `%${escapeLike(foldCase(search))}%`;
  }
  return { parts, params };
}

const FROM = `FROM meetings m JOIN leads l ON l.id = m.lead_id LEFT JOIN companies c ON c.id = l.company_id`;

/** Upcoming meetings soonest first; everything else newest first. */
export function queryMeetingRows(
  db: Db,
  where: MeetingWhere,
  now: string,
  range: { limit: number; offset: number },
): MeetingListRow[] {
  const { parts, params } = baseWhere(where, now);
  const view = viewCondition(where.view);
  if (view) parts.push(view);
  const sql = parts.length ? ` WHERE ${parts.join(' AND ')}` : '';
  const order = where.view === 'upcoming' ? 'm.meeting_datetime, m.id' : 'm.meeting_datetime DESC, m.id DESC';
  return db
    .prepare(
      `SELECT m.*, l.contact_name, c.company_name, l.archived_at AS lead_archived_at
       ${FROM}${sql} ORDER BY ${order} LIMIT @limit OFFSET @offset`,
    )
    .all({ ...params, ...range }) as MeetingListRow[];
}

export function countMeetingsByView(db: Db, where: Omit<MeetingWhere, 'view'>, now: string): Record<MeetingView, number> {
  const { parts, params } = baseWhere(where, now);
  const sql = parts.length ? ` WHERE ${parts.join(' AND ')}` : '';
  const views: MeetingView[] = ['upcoming', 'awaiting', 'closed', 'all'];
  const sum = (view: MeetingView) =>
    `COALESCE(SUM(CASE WHEN ${viewCondition(view) ?? '1'} THEN 1 ELSE 0 END), 0) AS "${view}"`;
  return db.prepare(`SELECT ${views.map(sum).join(', ')} ${FROM}${sql}`).get(params) as Record<MeetingView, number>;
}
