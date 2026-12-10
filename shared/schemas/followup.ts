import { z } from 'zod';
import {
  FOLLOWUP_VIEWS,
  PRIORITIES,
  REMINDER_TABS,
  REMINDER_TYPES,
  SNOOZE_OPTIONS,
} from '../constants/domain';
import { id, page, pageSize, text } from './lead';

/**
 * Validation for follow-ups and reminders, shared by the forms and the IPC layer.
 * Whether a time is in the future is checked by the main process against its clock.
 */

/** A UTC timestamp chosen in a form. */
const when = z.iso.datetime('Choose the date and time');

export const followupFieldsSchema = z.strictObject({
  /** One of the follow-up categories in settings. */
  type: text(60).min(1, 'Choose a type'),
  title: text(200).min(1, 'Enter a title'),
  description: text(2000),
  scheduledAt: when,
  priority: z.enum(PRIORITIES),
  /** Keep a reminder at the scheduled time. */
  remind: z.boolean(),
});
export type FollowupFields = z.infer<typeof followupFieldsSchema>;

export const createFollowupSchema = followupFieldsSchema.extend({ leadId: id });
export type CreateFollowupInput = z.infer<typeof createFollowupSchema>;

export const updateFollowupSchema = z.strictObject({ id, followup: followupFieldsSchema });
export type UpdateFollowupInput = z.infer<typeof updateFollowupSchema>;

export const rescheduleSchema = z.strictObject({ id, at: when });
export type RescheduleInput = z.infer<typeof rescheduleSchema>;

/** Snooze by a quick choice, counted from now by the main process, or to a chosen time. */
export const snoozeSchema = z.union([
  z.strictObject({ id, option: z.enum(SNOOZE_OPTIONS) }),
  z.strictObject({ id, until: when }),
]);
export type SnoozeInput = z.infer<typeof snoozeSchema>;

export const followupListQuerySchema = z.strictObject({
  view: z.enum(FOLLOWUP_VIEWS),
  /** Only this lead's follow-ups. */
  leadId: id.nullable(),
  search: z.string().max(200),
  type: z.string().max(60),
  priority: z.enum(['', ...PRIORITIES]),
  page,
  pageSize,
});
export type FollowupListQuery = z.infer<typeof followupListQuerySchema>;

export const reminderInputSchema = z.strictObject({
  /** A reminder may be about a lead or stand on its own. */
  leadId: id.nullable(),
  type: z.enum(REMINDER_TYPES),
  title: text(200).min(1, 'Enter a title'),
  description: text(2000),
  at: when,
});
export type ReminderInput = z.infer<typeof reminderInputSchema>;

export const reminderListQuerySchema = z.strictObject({
  tab: z.enum(REMINDER_TABS),
  leadId: id.nullable(),
  search: z.string().max(200),
  type: z.string().max(60),
  page,
  pageSize,
});
export type ReminderListQuery = z.infer<typeof reminderListQuerySchema>;
