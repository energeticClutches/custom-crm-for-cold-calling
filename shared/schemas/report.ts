import { z } from 'zod';
import { EXPORT_FORMATS } from '../constants/lead';
import { INTERACTION_TYPES, MAX_REPORT_DAYS, MAX_SUMMARY_LENGTH } from '../constants/reports';
import { daysInRange } from '../utils/periods';
import { dateOrEmpty, isCalendarDate, page, pageSize, text } from './lead';

/** Validation for the dashboard and reports. */

const day = z.string().refine(isCalendarDate, 'Enter a valid date');

const rangeShape = { from: day, to: day };
const inOrder = (r: { from: string; to: string }) => r.from <= r.to;
const notTooLong = (r: { from: string; to: string }) => !inOrder(r) || daysInRange(r) <= MAX_REPORT_DAYS;
const ORDER_MESSAGE = { message: 'The "from" date must not be after the "to" date.', path: ['to'] };
const LENGTH_MESSAGE = { message: 'Choose a range of five years or less.', path: ['to'] };

export const reportRangeSchema = z
  .strictObject(rangeShape)
  .refine(inOrder, ORDER_MESSAGE)
  .refine(notTooLong, LENGTH_MESSAGE);

export const reportExportSchema = z
  .strictObject({ ...rangeShape, format: z.enum(EXPORT_FORMATS) })
  .refine(inOrder, ORDER_MESSAGE)
  .refine(notTooLong, LENGTH_MESSAGE);
export type ReportExportInput = z.infer<typeof reportExportSchema>;

export const eodDateSchema = z.strictObject({ date: day });

const summary = text(MAX_SUMMARY_LENGTH);

export const eodSaveSchema = z.strictObject({ date: day, summary });
export type EodSaveInput = z.infer<typeof eodSaveSchema>;

export const eodExportSchema = z.strictObject({ date: day, summary, format: z.enum(EXPORT_FORMATS) });
export type EodExportInput = z.infer<typeof eodExportSchema>;

export const activityListQuerySchema = z.strictObject({
  /** '' means every kind of interaction. */
  type: z.enum(['', ...INTERACTION_TYPES]),
  /** Local calendar days, both included. */
  from: dateOrEmpty,
  to: dateOrEmpty,
  page,
  pageSize,
});
export type ActivityListQuery = z.infer<typeof activityListQuerySchema>;
