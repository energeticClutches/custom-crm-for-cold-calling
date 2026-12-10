import { format } from 'date-fns';
import { REPORT_METRICS, type Metrics } from '../constants/reports';
import type { EodReport, EodTask } from '../types/reports';
import { parseDay, type DayRange } from './periods';

/** Plain text for the clipboard, to paste into an email or chat. */

export interface TextFormats {
  date: string;
  time: string;
}

/** Keeps the whole text within what the clipboard channel accepts. */
const MAX_LISTED = 20;
const MAX_LINE = 200;

const metricLines = (metrics: Metrics) => REPORT_METRICS.map((m) => `- ${m.label}: ${metrics[m.key]}`);

function taskLines(tasks: EodTask[], total: number, formats: TextFormats): string[] {
  if (total === 0) return ['- None'];
  const lines = tasks.slice(0, MAX_LISTED).map((t) => {
    const who = [t.contactName, t.companyName].filter(Boolean).join(', ');
    return `- ${format(new Date(t.at), `${formats.date}, ${formats.time}`)}: ${t.kind}: ${t.title} (${who})`.slice(0, MAX_LINE);
  });
  if (total > lines.length) lines.push(`- and ${total - lines.length} more`);
  return lines;
}

export function eodText(report: EodReport, summary: string, formats: TextFormats): string {
  return [
    `End of day report: ${format(parseDay(report.date), formats.date)}`,
    '',
    'Summary',
    summary.trim() || '(no summary)',
    '',
    'Activity counts',
    ...metricLines(report.metrics),
    '',
    `Pending activities (${report.pending.length})`,
    ...taskLines(report.pending, report.pending.length, formats),
    '',
    `Upcoming follow-ups (${report.upcomingTotal})`,
    ...taskLines(report.upcoming, report.upcomingTotal, formats),
  ].join('\n');
}

export function periodTitle(range: DayRange, formats: TextFormats): string {
  const day = (value: string) => format(parseDay(value), formats.date);
  return range.from === range.to ? day(range.from) : `${day(range.from)} to ${day(range.to)}`;
}

export function periodText(range: DayRange, metrics: Metrics, formats: TextFormats): string {
  return [`Activity report: ${periodTitle(range, formats)}`, '', ...metricLines(metrics)].join('\n');
}
