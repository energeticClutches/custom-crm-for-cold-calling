import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  endOfMonth,
  endOfWeek,
  format,
  parse,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import type { ReportPeriod } from '../constants/reports';

/**
 * Report periods in local calendar days. A day runs from local midnight to the next local
 * midnight (so a day with a daylight-saving change is 23 or 25 hours); weeks start on Monday.
 */

/** Both days included, as "yyyy-MM-dd" in local time. */
export interface DayRange {
  from: string;
  to: string;
}

export const dayKey = (date: Date): string => format(date, 'yyyy-MM-dd');

/** Local midnight at the start of a "yyyy-MM-dd" day. */
export const parseDay = (day: string): Date => parse(day, 'yyyy-MM-dd', new Date(2000, 0, 1));

const WEEK = { weekStartsOn: 1 } as const;

export function periodRange(period: Exclude<ReportPeriod, 'custom'>, now: Date): DayRange {
  const range = (from: Date, to: Date) => ({ from: dayKey(from), to: dayKey(to) });
  switch (period) {
    case 'today':
      return range(now, now);
    case 'yesterday':
      return range(addDays(now, -1), addDays(now, -1));
    case 'week':
      return range(startOfWeek(now, WEEK), endOfWeek(now, WEEK));
    case 'month':
      return range(startOfMonth(now), endOfMonth(now));
  }
}

/** The UTC times a range covers: `start` included, `end` not. */
export function utcRange({ from, to }: DayRange): { start: string; end: string } {
  return { start: parseDay(from).toISOString(), end: addDays(parseDay(to), 1).toISOString() };
}

export const daysInRange = ({ from, to }: DayRange): number => differenceInCalendarDays(parseDay(to), parseDay(from)) + 1;

export type BucketUnit = 'day' | 'week' | 'month';

export interface Bucket extends DayRange {
  /** Short axis label. */
  label: string;
}

/**
 * Splits a range into the columns of a chart: days up to a month, weeks up to half a year,
 * months beyond that. The first and last bucket are cut to the range, so nothing is counted
 * twice or taken from outside it.
 */
export function splitRange(range: DayRange): { unit: BucketUnit; buckets: Bucket[] } {
  const days = daysInRange(range);
  const unit: BucketUnit = days <= 31 ? 'day' : days <= 182 ? 'week' : 'month';
  const buckets: Bucket[] = [];
  const last = parseDay(range.to);
  let start = parseDay(range.from);
  while (start <= last) {
    const next =
      unit === 'day'
        ? addDays(start, 1)
        : unit === 'week'
          ? addDays(startOfWeek(start, WEEK), 7)
          : startOfMonth(addMonths(start, 1));
    const end = addDays(next, -1);
    buckets.push({
      from: dayKey(start),
      to: dayKey(end < last ? end : last),
      label: format(start, unit === 'month' ? 'MMM yyyy' : 'd MMM'),
    });
    start = next;
  }
  return { unit, buckets };
}
