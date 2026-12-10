import { z } from 'zod';
import { MEETING_OUTCOMES, MEETING_REMINDER_CHOICES, MEETING_STATUSES, MEETING_VIEWS } from '../constants/domain';
import { id, page, pageSize, text } from './lead';

/**
 * Validation for meetings, shared by the form and the IPC layer. Whether a time may be
 * in the past or the future depends on the status and is checked by the main process.
 */

export const meetingFieldsSchema = z.strictObject({
  title: text(200).min(1, 'Enter a title'),
  at: z.iso.datetime('Choose the date and time'),
  platform: text(100),
  link: text(1000),
  purpose: text(2000),
  notes: text(5000),
  status: z.enum(MEETING_STATUSES),
  reminder: z.enum(MEETING_REMINDER_CHOICES),
});
export type MeetingFields = z.infer<typeof meetingFieldsSchema>;

export const createMeetingSchema = meetingFieldsSchema.extend({ leadId: id });
export type CreateMeetingInput = z.infer<typeof createMeetingSchema>;

export const updateMeetingSchema = z.strictObject({ id, meeting: meetingFieldsSchema });
export type UpdateMeetingInput = z.infer<typeof updateMeetingSchema>;

export const meetingOutcomeSchema = z.strictObject({ id, status: z.enum(MEETING_OUTCOMES) });
export type MeetingOutcomeInput = z.infer<typeof meetingOutcomeSchema>;

export const meetingListQuerySchema = z.strictObject({
  view: z.enum(MEETING_VIEWS),
  /** Only this lead's meetings. */
  leadId: id.nullable(),
  search: z.string().max(200),
  status: z.enum(['', ...MEETING_STATUSES]),
  page,
  pageSize,
});
export type MeetingListQuery = z.infer<typeof meetingListQuerySchema>;
