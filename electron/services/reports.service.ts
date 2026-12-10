import { addDays } from 'date-fns';
import type { Db } from '../../database/db';
import { countCallRows, type CallWhere } from '../../database/repositories/calls.repository';
import { countFollowupsByView } from '../../database/repositories/followups.repository';
import { countLeadRows } from '../../database/repositories/leads.repository';
import { countMeetingsByView } from '../../database/repositories/meetings.repository';
import {
  activeLeadStatuses,
  callsBetween,
  conversionCounts,
  countActivities,
  countFirstContacts,
  countFollowupsCompleted,
  countInteractions,
  countInterestedLeads,
  countLeadsAdded,
  countMeetingsAdded,
  followupsScheduledBetween,
  meetingsHeldBetween,
  queryInteractions,
} from '../../database/repositories/reports.repository';
import {
  CONNECTED_OUTCOMES,
  CONVERTED_STATUS,
  DASHBOARD_CHART_DAYS,
  DNP_OUTCOME,
  INTERESTED_STATUS,
  NEW_STATUS,
  REPORT_METRICS,
  type Metrics,
} from '../../shared/constants/reports';
import type { ExportFormat } from '../../shared/constants/lead';
import type { LeadFilter } from '../../shared/schemas/lead';
import type { ActivityListQuery } from '../../shared/schemas/report';
import type { Paged } from '../../shared/types/leads';
import type {
  CallsPoint,
  ConversionStage,
  Dashboard,
  Interaction,
  PeriodReport,
} from '../../shared/types/reports';
import { dayKey, parseDay, splitRange, utcRange, type Bucket, type DayRange } from '../../shared/utils/periods';
import { listFollowups } from './followups.service';
import { listMeetings } from './meetings.service';
import { listReminders } from './reminders.service';
import { writeTable } from './spreadsheet';

/**
 * Dashboard and report figures, all computed from the saved records. The counting rules
 * are described in shared/constants/reports.ts.
 */

const isConnected = (outcome: string) => CONNECTED_OUTCOMES.includes(outcome);

export function getMetrics(db: Db, range: DayRange): Metrics {
  const times = utcRange(range);
  const calls = callsBetween(db, times);
  const meetings = meetingsHeldBetween(db, times);
  return {
    newLeads: countLeadsAdded(db, times),
    newLeadsContacted: countFirstContacts(db, times),
    calls: calls.length,
    dnp: calls.filter((c) => c.outcome === DNP_OUTCOME).length,
    connected: calls.filter((c) => isConnected(c.outcome)).length,
    interested: countInterestedLeads(db, times),
    followupsCompleted: countFollowupsCompleted(db, times),
    followupsPending: followupsScheduledBetween(db, times).filter((f) => f.status === 'Pending').length,
    emails: countActivities(db, 'Email', times),
    linkedin: countActivities(db, 'LinkedIn', times),
    meetingsScheduled: countMeetingsAdded(db, times),
    meetingsCompleted: meetings.filter((m) => m.status === 'Completed').length,
  };
}

/** Puts each record in the bucket holding its local day. */
function byBucket<T extends { at: string }, V>(buckets: Bucket[], records: T[], count: (inBucket: T[]) => V) {
  const dated = records.map((record) => ({ record, day: dayKey(new Date(record.at)) }));
  return buckets.map((bucket) => ({
    ...bucket,
    ...count(dated.filter((d) => d.day >= bucket.from && d.day <= bucket.to).map((d) => d.record)),
  }));
}

function callSeries(db: Db, range: DayRange, buckets: Bucket[]): CallsPoint[] {
  return byBucket(buckets, callsBetween(db, utcRange(range)), (calls) => {
    const connected = calls.filter((c) => isConnected(c.outcome)).length;
    const dnp = calls.filter((c) => c.outcome === DNP_OUTCOME).length;
    return { connected, dnp, other: calls.length - connected - dnp };
  });
}

export function getConversion(db: Db): ConversionStage[] {
  const c = conversionCounts(db, CONVERTED_STATUS);
  const stage = (label: string, value: number): ConversionStage => ({
    label,
    count: value,
    percent: c.total === 0 ? 0 : Math.round((value / c.total) * 100),
  });
  return [
    stage('Assigned leads', c.total),
    stage('Contacted', c.contacted),
    stage('Reached on a call', c.connected),
    stage('Had a meeting booked', c.meeting),
    stage('Converted', c.converted),
  ];
}

export function getPeriodReport(db: Db, range: DayRange): PeriodReport {
  const { unit, buckets } = splitRange(range);
  const times = utcRange(range);
  return {
    range,
    unit,
    metrics: getMetrics(db, range),
    calls: callSeries(db, range, buckets),
    followups: byBucket(buckets, followupsScheduledBetween(db, times), (items) => ({
      completed: items.filter((f) => f.status === 'Completed').length,
      pending: items.filter((f) => f.status === 'Pending').length,
    })),
    meetings: byBucket(buckets, meetingsHeldBetween(db, times), (items) => {
      const of = (...statuses: string[]) => items.filter((m) => statuses.includes(m.status)).length;
      return {
        completed: of('Completed'),
        open: of('Scheduled', 'Rescheduled'),
        noShow: of('No Show'),
        cancelled: of('Cancelled'),
      };
    }),
    statuses: activeLeadStatuses(db),
    conversion: getConversion(db),
  };
}

const ALL_ACTIVE: LeadFilter = {
  search: '',
  status: '',
  source: '',
  industry: '',
  assignedFrom: '',
  assignedTo: '',
  show: 'active',
};

/**
 * Each card is counted by the same query as the list it opens, so the number on the card
 * is the number of rows the user then sees.
 */
export function getDashboard(db: Db, now: Date): Dashboard {
  const today = dayKey(now);
  const todayRange = { from: today, to: today };
  const times = utcRange(todayRange);
  const calls: CallWhere = {
    fromTime: times.start,
    beforeTime: times.end,
    outcome: '',
    companyId: null,
    contact: '',
    leadStatus: '',
  };
  const followupFilters = { leadId: null, search: '', type: '', priority: '' as const };
  const followups = countFollowupsByView(db, followupFilters, now);
  const meetings = countMeetingsByView(db, { leadId: null, search: '', status: '' }, now.toISOString());
  const interactionsToday = (type: string) => countInteractions(db, { type, ...times });

  const followupList = (view: 'today' | 'overdue') =>
    listFollowups(db, { ...followupFilters, view, page: 1, pageSize: 5 }, now).items;
  const dueReminders = (['missed', 'due'] as const).flatMap(
    (tab) => listReminders(db, { tab, leadId: null, search: '', type: '', page: 1, pageSize: 100 }, now).items,
  );

  const chartRange = { from: dayKey(addDays(parseDay(today), 1 - DASHBOARD_CHART_DAYS)), to: today };

  return {
    today,
    cards: {
      totalLeads: countLeadRows(db, ALL_ACTIVE),
      newLeads: countLeadRows(db, { ...ALL_ACTIVE, status: NEW_STATUS }),
      contactedLeads: countLeadRows(db, { ...ALL_ACTIVE, contacted: true }),
      callsToday: countCallRows(db, calls),
      connectedToday: countCallRows(db, { ...calls, connected: true }),
      dnpToday: countCallRows(db, { ...calls, outcome: DNP_OUTCOME }),
      interestedLeads: countLeadRows(db, { ...ALL_ACTIVE, status: INTERESTED_STATUS }),
      pendingFollowups: followups.pending,
      overdueFollowups: followups.overdue,
      scheduledMeetings: meetings.upcoming,
      emailsToday: interactionsToday('Email'),
      linkedinToday: interactionsToday('LinkedIn'),
    },
    todayMetrics: getMetrics(db, todayRange),
    todayFollowups: followupList('today'),
    upcomingMeetings: listMeetings(db, { view: 'upcoming', leadId: null, search: '', status: '', page: 1, pageSize: 5 }, now)
      .items,
    overdueFollowups: followupList('overdue'),
    overdueReminders: dueReminders.filter((r) => r.followupId === null && r.meetingId === null).slice(0, 5),
    recent: queryInteractions(db, { type: '', start: null, end: null }, { limit: 8, offset: 0 }),
    statuses: activeLeadStatuses(db),
    calls: callSeries(db, chartRange, splitRange(chartRange).buckets),
  };
}

export function listInteractions(db: Db, query: ActivityListQuery): Paged<Interaction> {
  const where = {
    type: query.type,
    start: query.from ? parseDay(query.from).toISOString() : null,
    end: query.to ? addDays(parseDay(query.to), 1).toISOString() : null,
  };
  const total = countInteractions(db, where);
  const page = Math.min(query.page, Math.max(1, Math.ceil(total / query.pageSize)));
  const items = queryInteractions(db, where, { limit: query.pageSize, offset: (page - 1) * query.pageSize });
  return { items, total, page, pageSize: query.pageSize };
}

/**
 * One row for each day (week or month for long ranges) and a total row. A lead can be
 * "interested" in two rows but counts once in the total.
 */
export function periodTable(db: Db, range: DayRange): { headers: string[]; rows: string[][] } {
  const { unit, buckets } = splitRange(range);
  const line = (label: string, metrics: Metrics) => [label, ...REPORT_METRICS.map((m) => String(metrics[m.key]))];
  const name = (b: Bucket) => (unit === 'day' ? b.from : `${b.from} to ${b.to}`);
  return {
    headers: [unit === 'day' ? 'Date' : unit === 'week' ? 'Week' : 'Month', ...REPORT_METRICS.map((m) => m.label)],
    rows: [
      ...buckets.map((b) => line(name(b), getMetrics(db, b))),
      line(`Total ${range.from} to ${range.to}`, getMetrics(db, range)),
    ],
  };
}

export async function exportPeriodReport(db: Db, range: DayRange, fileFormat: ExportFormat, filePath: string): Promise<void> {
  const table = periodTable(db, range);
  await writeTable(filePath, fileFormat, 'Report', table.headers, table.rows);
}
