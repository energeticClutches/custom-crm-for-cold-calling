/**
 * What the dashboard and reports count, and how. The `rule` texts are shown to the user
 * on the Reports page, so they must match database/repositories/reports.repository.ts.
 */

/**
 * Call outcomes that count as a successful connection: the prospect was actually reached.
 * DNP, Busy, Switched Off, Number Not Reachable, Wrong Number and any outcome the user
 * adds in settings do not count.
 */
export const CONNECTED_OUTCOMES: readonly string[] = [
  'Connected',
  'Call Back Requested',
  'Interested',
  'Not Interested',
  'Meeting Scheduled',
];
export const DNP_OUTCOME = 'DNP';
export const INTERESTED_OUTCOME = 'Interested';

/** Lead statuses the dashboard cards and the conversion figures look for. */
export const NEW_STATUS = 'New';
export const INTERESTED_STATUS = 'Interested';
export const CONVERTED_STATUS = 'Converted';

/** Timeline entries that are contact with (or a note about) a prospect, not bookkeeping. */
export const INTERACTION_TYPES = ['Call', 'Email', 'WhatsApp', 'LinkedIn', 'Meeting', 'Note'] as const;
export type InteractionType = (typeof INTERACTION_TYPES)[number];

export const REPORT_PERIODS = ['today', 'yesterday', 'week', 'month', 'custom'] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];

export const REPORT_PERIOD_LABELS: Record<ReportPeriod, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  week: 'This week',
  month: 'This month',
  custom: 'Custom range',
};

/** The longest custom range (five years). */
export const MAX_REPORT_DAYS = 1830;
export const MAX_SUMMARY_LENGTH = 5000;
/** How many days the dashboard's calling chart covers, today included. */
export const DASHBOARD_CHART_DAYS = 14;

export const REPORT_METRICS = [
  { key: 'newLeads', label: 'New leads added', rule: 'Leads entered or imported in the period, including ones archived since.' },
  {
    key: 'newLeadsContacted',
    label: 'New leads contacted',
    rule: 'Leads contacted for the very first time in the period: first call, email, WhatsApp, LinkedIn record or completed meeting.',
  },
  { key: 'calls', label: 'Total calls', rule: 'Every call attempt, by the date and time of the call.' },
  { key: 'dnp', label: 'DNP calls', rule: 'Calls whose outcome is DNP. No other outcome counts.' },
  {
    key: 'connected',
    label: 'Successful connections',
    rule: `Calls whose outcome is ${CONNECTED_OUTCOMES.join(', ')}.`,
  },
  {
    key: 'interested',
    label: 'Interested leads',
    rule: 'Leads with a call logged as Interested, or whose status was changed to Interested, in the period. Each lead counts once.',
  },
  { key: 'followupsCompleted', label: 'Follow-ups completed', rule: 'Follow-ups marked completed in the period.' },
  {
    key: 'followupsPending',
    label: 'Follow-ups pending',
    rule: 'Follow-ups scheduled in the period that are still not completed or cancelled.',
  },
  { key: 'emails', label: 'Follow-up emails', rule: 'Emails recorded on leads, by the date of the email.' },
  { key: 'linkedin', label: 'LinkedIn connections', rule: 'LinkedIn activities recorded on leads, by their date.' },
  {
    key: 'meetingsScheduled',
    label: 'Meetings scheduled',
    rule: 'Meetings added to the app in the period, whatever happened to them later.',
  },
  { key: 'meetingsCompleted', label: 'Meetings completed', rule: 'Meetings held in the period and marked Completed.' },
] as const;

export type MetricKey = (typeof REPORT_METRICS)[number]['key'];
export type Metrics = Record<MetricKey, number>;
