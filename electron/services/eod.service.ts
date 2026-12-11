import { format } from 'date-fns';
import type { Db } from '../../database/db';
import { findDailyReport, saveDailyReport } from '../../database/repositories/reports.repository';
import { getSetting } from '../../database/repositories/settings.repository';
import type { ExportFormat } from '../../shared/constants/lead';
import { REPORT_METRICS, type Metrics } from '../../shared/constants/reports';
import type { EodSaveInput } from '../../shared/schemas/report';
import type { EodReport, EodTask } from '../../shared/types/reports';
import { dayKey, parseDay, utcRange } from '../../shared/utils/periods';
import { AppError } from '../ipc/errors';
import { getMetrics } from './reports.service';
import { writeTable } from './spreadsheet';

/**
 * The end-of-day report: the day's figures, what is still open and what comes next.
 * Only the summary text can be edited. It is saved in daily_reports and nowhere else,
 * so editing it never changes a lead, call, follow-up or meeting.
 */

const UPCOMING_LIMIT = 20;

function requirePastDay(date: string, now: Date): void {
  if (date > dayKey(now)) {
    throw new AppError('VALIDATION', 'That day has not happened yet. Choose today or an earlier date.');
  }
}

const TASK_COLUMNS = 'l.contact_name AS contactName, COALESCE(c.company_name, \'\') AS companyName';
const LEAD_JOIN = 'JOIN leads l ON l.id = t.lead_id LEFT JOIN companies c ON c.id = l.company_id';

/** Follow-ups still pending and meetings still without an outcome, due before the day ended. */
function pendingTasks(db: Db, end: string): EodTask[] {
  return db
    .prepare(
      `SELECT 'Follow-up' AS kind, t.id AS id, t.lead_id AS leadId, t.title, ${TASK_COLUMNS}, t.scheduled_at AS at
         FROM followups t ${LEAD_JOIN} WHERE t.status = 'Pending' AND t.scheduled_at < @end
       UNION ALL
       SELECT 'Meeting', t.id, t.lead_id, t.meeting_title, ${TASK_COLUMNS}, t.meeting_datetime
         FROM meetings t ${LEAD_JOIN}
        WHERE t.meeting_status IN ('Scheduled', 'Rescheduled') AND t.meeting_datetime < @end
       ORDER BY at, id`,
    )
    .all({ end }) as EodTask[];
}

function upcomingFollowups(db: Db, end: string): { items: EodTask[]; total: number } {
  const where = `FROM followups t ${LEAD_JOIN} WHERE t.status = 'Pending' AND t.scheduled_at >= @end`;
  const items = db
    .prepare(
      `SELECT 'Follow-up' AS kind, t.id AS id, t.lead_id AS leadId, t.title, ${TASK_COLUMNS}, t.scheduled_at AS at
       ${where} ORDER BY t.scheduled_at, t.id LIMIT ${UPCOMING_LIMIT}`,
    )
    .all({ end }) as EodTask[];
  const total = (db.prepare(`SELECT COUNT(*) AS n ${where}`).get({ end }) as { n: number }).n;
  return { items, total };
}

const times = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** Plain sentences made from the figures. No guessing and nothing that is not in the records. */
export function writeSummary(m: Metrics, pending: number, upcoming: number, isToday: boolean): string {
  const lines: string[] = [];
  if (Object.values(m).every((value) => value === 0)) {
    lines.push('No activity was recorded on this day.');
  } else {
    lines.push(
      `Calls: ${m.calls} made, ${times(m.connected, 'successful connection')}, ${m.dnp} DNP. ` +
        `${times(m.interested, 'interested lead')}.`,
      `Leads: ${m.newLeads} added, ${m.newLeadsContacted} contacted for the first time.`,
      `Outreach: ${times(m.emails, 'email')}, ${times(m.linkedin, 'LinkedIn activity', 'LinkedIn activities')}.`,
      `Follow-ups: ${m.followupsCompleted} completed, ${m.followupsPending} due ${isToday ? 'today' : 'that day'} still pending.`,
      `Meetings: ${m.meetingsScheduled} scheduled, ${m.meetingsCompleted} completed.`,
    );
  }
  if (pending > 0) lines.push(`Carried forward: ${times(pending, 'pending activity', 'pending activities')}.`);
  if (upcoming > 0) lines.push(`Coming up: ${times(upcoming, 'follow-up')} scheduled for later days.`);
  return lines.join('\n');
}

/** True if any figure differs from what it was when the summary was saved. */
function countsDiffer(snapshot: string, metrics: Metrics): boolean {
  const saved = JSON.parse(snapshot) as Partial<Metrics>;
  return REPORT_METRICS.some((m) => saved[m.key] !== undefined && saved[m.key] !== metrics[m.key]);
}

export function getEodReport(db: Db, date: string, now: Date): EodReport {
  requirePastDay(date, now);
  const range = { from: date, to: date };
  const { end } = utcRange(range);
  const metrics = getMetrics(db, range);
  const pending = pendingTasks(db, end);
  const upcoming = upcomingFollowups(db, end);
  const saved = findDailyReport(db, date);
  return {
    date,
    metrics,
    pending,
    upcoming: upcoming.items,
    upcomingTotal: upcoming.total,
    generatedSummary: writeSummary(metrics, pending.length, upcoming.total, date === dayKey(now)),
    saved: saved
      ? {
          summary: saved.report_content,
          savedAt: saved.updated_at,
          countsChanged: countsDiffer(saved.metrics_snapshot, metrics),
        }
      : null,
  };
}

export function saveEodSummary(db: Db, input: EodSaveInput, now: Date): null {
  requirePastDay(input.date, now);
  const metrics = getMetrics(db, { from: input.date, to: input.date });
  saveDailyReport(db, input.date, input.summary, metrics, now.toISOString());
  return null;
}

/** The report as rows of section, item and value, for CSV and Excel. */
export function eodTable(db: Db, date: string, summary: string, now: Date): { headers: string[]; rows: string[][] } {
  const report = getEodReport(db, date, now);
  const pattern = `${getSetting(db, 'date_format')}, ${getSetting(db, 'time_format')}`;
  const task = (section: string, t: EodTask) => [
    section,
    `${t.kind}: ${t.title} (${[t.contactName, t.companyName].filter(Boolean).join(', ')})`,
    format(new Date(t.at), pattern),
  ];
  return {
    headers: ['Section', 'Item', 'Value'],
    rows: [
      ['Report', 'Date', format(parseDay(date), getSetting(db, 'date_format'))],
      ['Summary', 'Summary', summary],
      ...REPORT_METRICS.map((m) => ['Activity counts', m.label, String(report.metrics[m.key])]),
      ...report.pending.map((t) => task('Pending activities', t)),
      ...report.upcoming.map((t) => task('Upcoming follow-ups', t)),
    ],
  };
}

export async function exportEodReport(
  db: Db,
  input: { date: string; summary: string; format: ExportFormat },
  filePath: string,
  now: Date,
): Promise<void> {
  const table = eodTable(db, input.date, input.summary, now);
  await writeTable(filePath, input.format, 'End of day', table.headers, table.rows);
}
