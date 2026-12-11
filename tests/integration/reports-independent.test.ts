import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listCalls } from '../../electron/services/calls.service';
import { getEodReport, saveEodSummary } from '../../electron/services/eod.service';
import { listFollowups } from '../../electron/services/followups.service';
import { listLeads } from '../../electron/services/leads.service';
import { listMeetings } from '../../electron/services/meetings.service';
import {
  getDashboard,
  getMetrics,
  getPeriodReport,
  listInteractions,
  periodTable,
} from '../../electron/services/reports.service';
import { REPORT_METRICS, type Metrics } from '../../shared/constants/reports';
import { periodRange, type DayRange } from '../../shared/utils/periods';
import { seedReportDataset } from '../helpers/report-dataset';
import { createTestDatabase, type TestDatabase } from '../helpers/test-db';

const NOW = new Date(2026, 11, 11, 12, 0);

/** In the order of REPORT_METRICS. All counted by hand from the data set. */
const metrics = (...values: number[]) =>
  Object.fromEntries(REPORT_METRICS.map((m, i) => [m.key, values[i]])) as Metrics;

//                          new first calls dnp conn int done pend mail in  m.add m.done
const PERIODS: [string, DayRange, Metrics][] = [
  ['today', periodRange('today', NOW), metrics(2, 4, 5, 1, 2, 2, 1, 2, 2, 1, 3, 2)],
  ['yesterday', periodRange('yesterday', NOW), metrics(1, 2, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1)],
  ['this week', periodRange('week', NOW), metrics(4, 6, 7, 2, 3, 3, 2, 4, 3, 2, 5, 3)],
  ['this month', periodRange('month', NOW), metrics(6, 7, 9, 3, 4, 3, 2, 6, 3, 2, 8, 3)],
  ['November', { from: '2026-11-01', to: '2026-11-30' }, metrics(3, 1, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0)],
];

let t: TestDatabase;
beforeEach(() => {
  t = createTestDatabase();
  seedReportDataset(t.db);
});
afterEach(() => t.cleanup());

describe('report figures at day, week and month edges', () => {
  it.each(PERIODS)('counts %s as counted by hand', (_name, range, expected) => {
    expect(getMetrics(t.db, range)).toEqual(expected);
  });

  it.each(PERIODS)('charts and export of %s add up to the same figures', (_name, range, expected) => {
    const report = getPeriodReport(t.db, range);
    const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
    expect(sum(report.calls.map((c) => c.connected + c.dnp + c.other))).toBe(expected.calls);
    expect(sum(report.followups.map((f) => f.pending))).toBe(expected.followupsPending);
    expect(sum(report.meetings.map((m) => m.completed))).toBe(expected.meetingsCompleted);
    expect(periodTable(t.db, range).rows.at(-1)!.slice(1).map(Number)).toEqual(Object.values(expected));
  });
});

describe('dashboard cards against the lists they open', () => {
  const page = { page: 1, pageSize: 100 };

  it('shows the hand-counted cards, and each list has that many rows', () => {
    const { cards } = getDashboard(t.db, NOW);
    expect(cards).toEqual({
      totalLeads: 8,
      newLeads: 4,
      contactedLeads: 7,
      callsToday: 5,
      connectedToday: 2,
      dnpToday: 1,
      interestedLeads: 3,
      pendingFollowups: 7,
      overdueFollowups: 4,
      scheduledMeetings: 3,
      emailsToday: 2,
      linkedinToday: 1,
    });

    const today = periodRange('today', NOW);
    const leads = (extra: object) =>
      listLeads(t.db, {
        filter: { search: '', status: '', source: '', industry: '', assignedFrom: '', assignedTo: '', show: 'active', ...extra },
        sort: { key: 'createdAt', direction: 'desc' },
        ...page,
      }).items.length;
    const calls = (extra: object) =>
      listCalls(t.db, {
        filter: { ...today, outcome: '', companyId: null, contact: '', leadStatus: '', ...extra },
        sort: { key: 'at', direction: 'desc' },
        ...page,
      }).items.length;
    const followups = (view: 'pending' | 'overdue') =>
      listFollowups(t.db, { view, leadId: null, search: '', type: '', priority: '', ...page }, NOW).items.length;
    const records = (type: 'Email' | 'LinkedIn') => listInteractions(t.db, { type, ...today, ...page }).items.length;

    expect({
      totalLeads: leads({}),
      newLeads: leads({ status: 'New' }),
      contactedLeads: leads({ contacted: true }),
      callsToday: calls({}),
      connectedToday: calls({ connected: true }),
      dnpToday: calls({ outcome: 'DNP' }),
      interestedLeads: leads({ status: 'Interested' }),
      pendingFollowups: followups('pending'),
      overdueFollowups: followups('overdue'),
      scheduledMeetings: listMeetings(t.db, { view: 'upcoming', leadId: null, search: '', status: '', ...page }, NOW).items
        .length,
      emailsToday: records('Email'),
      linkedinToday: records('LinkedIn'),
    }).toEqual(cards);
  });

  it('works out conversion over active leads only', () => {
    expect(getDashboard(t.db, NOW).statuses.reduce((a, s) => a + s.count, 0)).toBe(8);
    expect(getPeriodReport(t.db, periodRange('today', NOW)).conversion.map((c) => c.count)).toEqual([8, 7, 4, 6, 1]);
  });
});

describe('end-of-day report on the same data', () => {
  const everythingElse = () =>
    JSON.stringify(
      (
        t.db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name <> 'daily_reports' ORDER BY name")
          .all() as { name: string }[]
      ).map(({ name }) => t.db.prepare(`SELECT * FROM "${name}"`).all()),
    );

  it('splits pending from upcoming at local midnight', () => {
    const today = getEodReport(t.db, '2026-12-11', NOW);
    expect(today.pending.map((p) => p.title).sort()).toEqual(
      ['F1 yesterday', 'F10 November', 'F2 today midnight', 'F3 tonight', 'F9 archived lead', 'M9'].sort(),
    );
    expect(today.upcoming.map((p) => p.title)).toEqual(['F4 Sunday', 'F5 next Monday']);

    const yesterday = getEodReport(t.db, '2026-12-10', NOW);
    expect(yesterday.pending.map((p) => p.title).sort()).toEqual(
      ['F1 yesterday', 'F10 November', 'F9 archived lead', 'M9'].sort(),
    );
    expect(yesterday.upcomingTotal).toBe(4);
  });

  // KI-18: remove ".fails" once the summary of an earlier day no longer says "today".
  it.fails('does not call an earlier day "today" in its generated summary', () => {
    expect(getEodReport(t.db, '2026-12-10', NOW).generatedSummary).not.toContain('today');
  });

  it('saving any text, even empty, changes no other table', () => {
    const before = everythingElse();
    for (const summary of ['Calls: 999 made.', '=HYPERLINK("x")', '']) {
      saveEodSummary(t.db, { date: '2026-12-11', summary }, NOW);
      saveEodSummary(t.db, { date: '2026-12-10', summary }, NOW);
    }
    expect(everythingElse()).toBe(before);
    expect(getEodReport(t.db, '2026-12-11', NOW).metrics).toEqual(PERIODS[0]![2]);
  });
});
