import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exportEodReport, getEodReport, saveEodSummary } from '../../electron/services/eod.service';
import { listCalls } from '../../electron/services/calls.service';
import { listFollowups } from '../../electron/services/followups.service';
import { listLeads } from '../../electron/services/leads.service';
import { listMeetings } from '../../electron/services/meetings.service';
import {
  exportPeriodReport,
  getDashboard,
  getMetrics,
  getPeriodReport,
  listInteractions,
  periodTable,
} from '../../electron/services/reports.service';
import type { Metrics } from '../../shared/constants/reports';
import { reportRangeSchema } from '../../shared/schemas/report';
import { eodText } from '../../shared/utils/report-text';
import { createTestDatabase, type TestDatabase } from '../helpers/test-db';

/**
 * A small, hand-counted data set around Thursday 10 December 2026 (week: 7 to 13 December).
 * Times are built in local time, so the day boundaries hold in any time zone.
 */
const at = (month: number, day: number, hour = 12, minute = 0, second = 0, ms = 0) =>
  new Date(2026, month - 1, day, hour, minute, second, ms).toISOString();
const NOW = new Date(2026, 11, 10, 15, 0);
const TODAY = { from: '2026-12-10', to: '2026-12-10' };
const WEEK = { from: '2026-12-07', to: '2026-12-13' };

let t: TestDatabase;

function insert(table: string, row: Record<string, unknown>): number {
  const keys = Object.keys(row);
  const sql = `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map((k) => `@${k}`).join(', ')})`;
  return Number(t.db.prepare(sql).run(row).lastInsertRowid);
}

function lead(name: string, created: string, status: string, extra: Record<string, unknown> = {}) {
  return insert('leads', { contact_name: name, lead_status: status, created_at: created, updated_at: created, ...extra });
}

function activity(leadId: number, type: string, title: string, when: string) {
  insert('activities', {
    lead_id: leadId,
    activity_type: type,
    activity_title: title,
    activity_datetime: when,
    created_at: when,
  });
}

/** A call and its timeline entry, as saving a call does. Only the call itself may be counted. */
function call(leadId: number, when: string, outcome: string) {
  insert('call_logs', { lead_id: leadId, call_datetime: when, call_outcome: outcome, created_at: when, updated_at: when });
  activity(leadId, 'Call', `Call: ${outcome}`, when);
}

function followup(leadId: number, title: string, scheduled: string, status = 'Pending', completed: string | null = null) {
  insert('followups', {
    lead_id: leadId,
    followup_type: 'Call',
    title,
    scheduled_at: scheduled,
    status,
    completed_at: completed,
    created_at: at(12, 1),
    updated_at: at(12, 1),
  });
}

function meeting(leadId: number, title: string, created: string, held: string, status: string) {
  insert('meetings', {
    lead_id: leadId,
    meeting_title: title,
    meeting_datetime: held,
    meeting_status: status,
    created_at: created,
    updated_at: created,
  });
}

function seed() {
  const asha = lead('Asha', at(12, 10, 9), 'New', { last_contacted_at: at(12, 10, 10) });
  const bala = lead('Bala', at(12, 9, 10), 'Interested', { last_contacted_at: at(12, 10, 11) });
  const chen = lead('Chen', at(12, 1), 'Contacted', { last_contacted_at: at(12, 9) });
  const dev = lead('Dev', at(11, 15), 'Converted', { last_contacted_at: at(11, 30) });
  lead('Esha (archived)', at(12, 10, 8), 'New', { archived_at: at(12, 10, 9) });

  call(asha, at(12, 10, 0, 0), 'DNP'); // first moment of today
  call(asha, at(12, 10, 10), 'Connected');
  call(asha, at(12, 10, 10, 30), 'Left voicemail'); // custom outcome: neither connected nor DNP
  call(bala, at(12, 10, 11), 'Interested');
  call(bala, at(12, 9, 23, 59, 59, 999), 'Busy'); // last moment of yesterday
  call(chen, at(12, 11, 0, 0), 'Connected'); // first moment of tomorrow
  call(chen, at(12, 7, 9), 'Connected'); // Monday of this week
  call(chen, at(12, 6, 18), 'DNP'); // Sunday of last week
  call(dev, at(11, 30), 'Meeting Scheduled');

  activity(asha, 'Email', 'Email: brochure', at(12, 10, 12));
  activity(chen, 'Email', 'Email: intro', at(12, 9));
  activity(asha, 'LinkedIn', 'LinkedIn: request', at(12, 10, 13));
  activity(chen, 'LinkedIn', 'LinkedIn: request', at(12, 1));
  activity(asha, 'WhatsApp', 'WhatsApp: hello', at(12, 10, 14));
  activity(asha, 'Note', 'Note', at(12, 10, 14, 30));
  // Bala was marked Interested the same day as the Interested call: still one lead.
  activity(bala, 'Status Change', 'Status changed to Interested', at(12, 10, 11, 5));
  activity(chen, 'Status Change', 'Status changed to Interested', at(12, 9));

  followup(asha, 'Overdue today', at(12, 10, 10));
  followup(asha, 'Later today', at(12, 10, 18));
  followup(bala, 'Done this morning', at(12, 9), 'Completed', at(12, 10, 9));
  followup(chen, 'Old one', at(12, 8));
  followup(dev, 'Next week', at(12, 20));
  followup(dev, 'Dropped', at(12, 10), 'Cancelled');

  meeting(asha, 'Demo', at(12, 10, 9), at(12, 12), 'Scheduled');
  meeting(dev, 'Kick-off', at(12, 1), at(12, 10, 9), 'Completed');
  meeting(bala, 'Intro', at(12, 9), at(12, 9, 16), 'No Show');
  meeting(chen, 'Review', at(12, 10, 10), at(12, 15), 'Cancelled');
  meeting(bala, 'Awaiting', at(12, 2), at(12, 5), 'Scheduled');
}

beforeEach(() => {
  t = createTestDatabase();
  seed();
});
afterEach(() => t.cleanup());

const TODAY_METRICS: Metrics = {
  newLeads: 2,
  newLeadsContacted: 1,
  calls: 4,
  dnp: 1,
  connected: 2,
  interested: 1,
  followupsCompleted: 1,
  followupsPending: 2,
  emails: 1,
  linkedin: 1,
  meetingsScheduled: 2,
  meetingsCompleted: 1,
};

const WEEK_METRICS: Metrics = {
  newLeads: 3,
  newLeadsContacted: 2,
  calls: 7,
  dnp: 1,
  connected: 4,
  interested: 2,
  followupsCompleted: 1,
  followupsPending: 3,
  emails: 2,
  linkedin: 1,
  meetingsScheduled: 3,
  meetingsCompleted: 1,
};

describe('report figures', () => {
  it('counts one local day exactly', () => {
    expect(getMetrics(t.db, TODAY)).toEqual(TODAY_METRICS);
    expect(getMetrics(t.db, { from: '2026-12-09', to: '2026-12-09' }).calls).toBe(1);
    expect(getMetrics(t.db, { from: '2026-12-11', to: '2026-12-11' }).calls).toBe(1);
  });

  it('counts a week, and a month, without counting anything twice', () => {
    expect(getMetrics(t.db, WEEK)).toEqual(WEEK_METRICS);
    const month = getMetrics(t.db, { from: '2026-12-01', to: '2026-12-31' });
    expect(month).toMatchObject({ calls: 8, dnp: 2, connected: 4, newLeads: 4, newLeadsContacted: 3, linkedin: 2 });
  });

  it('adds up chart columns to the totals', () => {
    const report = getPeriodReport(t.db, WEEK);
    expect(report.unit).toBe('day');
    expect(report.calls).toHaveLength(7);
    const sum = (key: 'connected' | 'dnp' | 'other') => report.calls.reduce((n, p) => n + p[key], 0);
    expect([sum('connected'), sum('dnp'), sum('other')]).toEqual([4, 1, 2]);
    const today = report.calls.find((p) => p.from === '2026-12-10');
    expect(today).toMatchObject({ connected: 2, dnp: 1, other: 1 });
    expect(report.followups.reduce((n, p) => n + p.pending, 0)).toBe(3);
    expect(report.followups.reduce((n, p) => n + p.completed, 0)).toBe(1);
    expect(report.meetings.find((p) => p.from === '2026-12-09')).toMatchObject({ noShow: 1, completed: 0 });
    expect(report.meetings.reduce((n, p) => n + p.cancelled + p.open + p.completed + p.noShow, 0)).toBe(3);
  });

  it('uses weeks and months for long ranges, cut to the range', () => {
    const weeks = getPeriodReport(t.db, { from: '2026-11-04', to: '2026-12-10' });
    expect(weeks.unit).toBe('week');
    expect(weeks.calls[0]).toMatchObject({ from: '2026-11-04', to: '2026-11-08' });
    expect(weeks.calls.at(-1)).toMatchObject({ from: '2026-12-07', to: '2026-12-10' });
    expect(weeks.calls.reduce((n, p) => n + p.connected + p.dnp + p.other, 0)).toBe(8);
    expect(getPeriodReport(t.db, { from: '2026-01-15', to: '2026-12-31' }).unit).toBe('month');
  });

  it('reports lead statuses and conversion for active leads only', () => {
    const report = getPeriodReport(t.db, TODAY);
    expect(report.statuses.reduce((n, s) => n + s.count, 0)).toBe(4);
    expect(report.conversion.map((s) => [s.count, s.percent])).toEqual([
      [4, 100],
      [4, 100],
      [4, 100],
      [3, 75],
      [1, 25],
    ]);
  });

  it('refuses a backwards or oversized range', () => {
    expect(reportRangeSchema.safeParse({ from: '2026-12-10', to: '2026-12-09' }).success).toBe(false);
    expect(reportRangeSchema.safeParse({ from: '2000-01-01', to: '2026-12-09' }).success).toBe(false);
    expect(reportRangeSchema.safeParse({ from: '2026-02-30', to: '2026-12-09' }).success).toBe(false);
  });
});

describe('dashboard', () => {
  it('shows the expected cards', () => {
    expect(getDashboard(t.db, NOW).cards).toEqual({
      totalLeads: 4,
      newLeads: 1,
      contactedLeads: 4,
      callsToday: 4,
      connectedToday: 2,
      dnpToday: 1,
      interestedLeads: 1,
      pendingFollowups: 4,
      overdueFollowups: 2,
      scheduledMeetings: 1,
      emailsToday: 1,
      linkedinToday: 1,
    });
  });

  it('each card matches the list it opens', () => {
    const { cards } = getDashboard(t.db, NOW);
    const leads = (extra: object) =>
      listLeads(t.db, {
        filter: { search: '', status: '', source: '', industry: '', assignedFrom: '', assignedTo: '', show: 'active', ...extra },
        sort: { key: 'createdAt', direction: 'desc' },
        page: 1,
        pageSize: 25,
      }).total;
    const calls = (extra: object) =>
      listCalls(t.db, {
        filter: { ...TODAY, outcome: '', companyId: null, contact: '', leadStatus: '', ...extra },
        sort: { key: 'at', direction: 'desc' },
        page: 1,
        pageSize: 25,
      }).total;
    const followups = (view: 'pending' | 'overdue') =>
      listFollowups(t.db, { view, leadId: null, search: '', type: '', priority: '', page: 1, pageSize: 25 }, NOW).total;
    const records = (type: 'Email' | 'LinkedIn') => listInteractions(t.db, { type, ...TODAY, page: 1, pageSize: 25 }).total;
    const meetings = listMeetings(t.db, { view: 'upcoming', leadId: null, search: '', status: '', page: 1, pageSize: 25 }, NOW);

    expect(cards).toEqual({
      totalLeads: leads({}),
      newLeads: leads({ status: 'New' }),
      contactedLeads: leads({ contacted: true }),
      callsToday: calls({}),
      connectedToday: calls({ connected: true }),
      dnpToday: calls({ outcome: 'DNP' }),
      interestedLeads: leads({ status: 'Interested' }),
      pendingFollowups: followups('pending'),
      overdueFollowups: followups('overdue'),
      scheduledMeetings: meetings.total,
      emailsToday: records('Email'),
      linkedinToday: records('LinkedIn'),
    });
  });

  it('fills the sections from the same records', () => {
    const d = getDashboard(t.db, NOW);
    expect(d.todayFollowups.map((f) => f.title)).toEqual(['Overdue today', 'Later today']);
    expect(d.overdueFollowups.map((f) => f.title)).toEqual(['Old one', 'Overdue today']);
    expect(d.upcomingMeetings.map((m) => m.title)).toEqual(['Demo']);
    expect(d.recent).toHaveLength(8);
    expect(d.recent.every((r) => r.type !== ('Status Change' as string))).toBe(true);
    expect(d.calls).toHaveLength(14);
    expect(d.calls.at(-1)).toMatchObject({ from: '2026-12-10', connected: 2, dnp: 1, other: 1 });
  });

  it('is all zeros on an empty database', () => {
    const empty = createTestDatabase();
    try {
      expect(Object.values(getDashboard(empty.db, NOW).cards).every((n) => n === 0)).toBe(true);
    } finally {
      empty.cleanup();
    }
  });
});

describe('end-of-day report', () => {
  /** Every table except the saved summaries. */
  const records = () =>
    JSON.stringify(
      ['leads', 'companies', 'call_logs', 'followups', 'meetings', 'reminders', 'activities', 'settings'].map((table) =>
        t.db.prepare(`SELECT * FROM ${table}`).all(),
      ),
    );

  it('lists the counts, what is pending and what comes next', () => {
    const report = getEodReport(t.db, '2026-12-10', NOW);
    expect(report.metrics).toEqual(TODAY_METRICS);
    expect(report.pending.map((p) => p.title)).toEqual(['Awaiting', 'Old one', 'Overdue today', 'Later today']);
    expect(report.upcoming.map((p) => p.title)).toEqual(['Next week']);
    expect(report.upcomingTotal).toBe(1);
    expect(report.generatedSummary).toContain('Calls: 4 made, 2 successful connections, 1 DNP. 1 interested lead.');
    expect(report.saved).toBeNull();

    const text = eodText(report, report.generatedSummary, { date: 'dd MMM yyyy', time: 'HH:mm' });
    expect(text).toContain('End of day report: 10 Dec 2026');
    expect(text).toContain('- Total calls: 4');
    expect(text).toContain('Pending activities (4)');
    expect(text).toContain('Next week (Dev)');
  });

  it('saves edited text without changing any record', () => {
    const before = records();
    saveEodSummary(t.db, { date: '2026-12-10', summary: 'Made 400 calls and closed everything.' }, NOW);
    saveEodSummary(t.db, { date: '2026-12-10', summary: 'My own words.' }, NOW);
    expect(records()).toBe(before);

    const report = getEodReport(t.db, '2026-12-10', NOW);
    expect(report.saved).toMatchObject({ summary: 'My own words.', countsChanged: false });
    expect(report.metrics).toEqual(TODAY_METRICS);
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM daily_reports').get()).toEqual({ n: 1 });
  });

  it('says when the figures have changed since the summary was saved', () => {
    saveEodSummary(t.db, { date: '2026-12-10', summary: 'Done.' }, NOW);
    call(1, at(12, 10, 14), 'DNP');
    expect(getEodReport(t.db, '2026-12-10', NOW).saved).toMatchObject({ summary: 'Done.', countsChanged: true });
  });

  it('refuses a day that has not happened', () => {
    expect(() => getEodReport(t.db, '2026-12-11', NOW)).toThrow(/not happened yet/);
    expect(() => saveEodSummary(t.db, { date: '2026-12-11', summary: '' }, NOW)).toThrow(/not happened yet/);
  });
});

describe('report exports', () => {
  it('writes one row per day and a total row', async () => {
    const table = periodTable(t.db, WEEK);
    expect(table.rows).toHaveLength(8);
    expect(table.headers.slice(0, 4)).toEqual(['Date', 'New leads added', 'New leads contacted', 'Total calls']);
    expect(table.rows.at(-1)?.slice(1)).toEqual(Object.values(WEEK_METRICS).map(String));
    const file = path.join(t.dir, 'week.csv');
    await exportPeriodReport(t.db, WEEK, 'csv', file);
    expect(fs.readFileSync(file, 'utf8')).toContain('2026-12-10,2,1,4,1,2,1,1,2,1,1,2,1');
  });

  it('exports the end-of-day report with spreadsheet formulas neutralised', async () => {
    const file = path.join(t.dir, 'eod.csv');
    await exportEodReport(t.db, { date: '2026-12-10', summary: '=HYPERLINK("x")', format: 'csv' }, file, NOW);
    const text = fs.readFileSync(file, 'utf8');
    expect(text).toContain(`"'=HYPERLINK(""x"")"`);
    expect(text).toContain('Activity counts,Total calls,4');
    expect(text).toContain('Upcoming follow-ups,Follow-up: Next week (Dev)');

    const workbook = path.join(t.dir, 'eod.xlsx');
    await exportEodReport(t.db, { date: '2026-12-10', summary: 'ok', format: 'xlsx' }, workbook, NOW);
    expect(fs.statSync(workbook).size).toBeGreaterThan(1000);
  });
});
