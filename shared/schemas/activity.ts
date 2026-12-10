import { z } from 'zod';
import { CALL_SORT_KEYS, INTEREST_LEVELS, MANUAL_ACTIVITY_TYPES } from '../constants/domain';
import { dateOrEmpty, id, page, pageSize, text } from './lead';

/** Validation for calls and manually recorded activities, shared by the forms and the IPC layer. */

/** When it happened, as a UTC timestamp. */
const happenedAt = z.iso.datetime('Enter the date and time');

export const logCallSchema = z.strictObject({
  leadId: id,
  at: happenedAt,
  /** One of the call outcomes in settings. */
  outcome: text(60).min(1, 'Choose an outcome'),
  notes: text(10000),
  prospectResponse: text(2000),
  interestLevel: z.enum(['', ...INTEREST_LEVELS]),
  nextAction: text(500),
  followupRequired: z.boolean(),
});
export type LogCallInput = z.infer<typeof logCallSchema>;

/** An email, WhatsApp or LinkedIn message the user sent or received elsewhere, or a note. */
export const recordActivitySchema = z
  .strictObject({
    leadId: id,
    type: z.enum(MANUAL_ACTIVITY_TYPES),
    at: happenedAt,
    summary: text(200),
    details: text(10000),
  })
  .superRefine((value, context) => {
    if (value.type === 'Note' && !value.details) {
      context.addIssue({ code: 'custom', path: ['details'], message: 'Write the note' });
    }
    if (value.type !== 'Note' && !value.summary) {
      context.addIssue({ code: 'custom', path: ['summary'], message: 'Enter a short summary' });
    }
  });
export type RecordActivityInput = z.infer<typeof recordActivitySchema>;

export const callFilterSchema = z.strictObject({
  /** Local calendar days, both included. */
  from: dateOrEmpty,
  to: dateOrEmpty,
  outcome: z.string().max(60),
  companyId: id.nullable(),
  contact: z.string().max(200),
  leadStatus: z.string().max(60),
  /** Only successful connections (CONNECTED_OUTCOMES). */
  connected: z.boolean().optional(),
});
export type CallFilter = z.infer<typeof callFilterSchema>;

export const callListQuerySchema = z.strictObject({
  filter: callFilterSchema,
  sort: z.strictObject({ key: z.enum(CALL_SORT_KEYS), direction: z.enum(['asc', 'desc']) }),
  page,
  pageSize,
});
export type CallListQuery = z.infer<typeof callListQuerySchema>;
