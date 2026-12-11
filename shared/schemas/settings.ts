import { z } from 'zod';
import { LIST_KEYS, type SettingKey } from '../constants/settings';

const nonEmptyList = z
  .array(z.string().trim().min(1, 'Values cannot be empty').max(60))
  .min(1, 'At least one value is required')
  .max(50)
  .refine((list) => new Set(list.map((v) => v.toLowerCase())).size === list.length, 'Values must be unique');

/** One schema per setting key. Unknown keys are rejected. */
export const settingSchemas = {
  date_format: z.enum(['dd MMM yyyy', 'dd/MM/yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd']),
  time_format: z.enum(['hh:mm a', 'HH:mm']),
  theme: z.enum(['light', 'dark']),
  notifications_enabled: z.boolean(),
  notification_sound: z.boolean(),
  lead_statuses: nonEmptyList,
  lead_sources: nonEmptyList,
  call_outcomes: nonEmptyList,
  followup_categories: nonEmptyList,
  reminder_default_snooze_minutes: z.number().int().min(1).max(24 * 60),
  reminder_lead_time_minutes: z.number().int().min(0).max(24 * 60),
} satisfies Record<SettingKey, z.ZodType>;

const listValue = z.string().trim().min(1, 'Enter a name').max(60, 'Use 60 characters or fewer');
const listKey = z.enum(LIST_KEYS);

/** The single-value settings the Settings page can change. Lists have their own calls below. */
export const updateSettingSchema = z.discriminatedUnion('key', [
  z.strictObject({ key: z.literal('date_format'), value: settingSchemas.date_format }),
  z.strictObject({ key: z.literal('time_format'), value: settingSchemas.time_format }),
  z.strictObject({ key: z.literal('notifications_enabled'), value: settingSchemas.notifications_enabled }),
  z.strictObject({ key: z.literal('notification_sound'), value: settingSchemas.notification_sound }),
  z.strictObject({ key: z.literal('reminder_default_snooze_minutes'), value: settingSchemas.reminder_default_snooze_minutes }),
  z.strictObject({ key: z.literal('reminder_lead_time_minutes'), value: settingSchemas.reminder_lead_time_minutes }),
]);
export type UpdateSettingInput = z.infer<typeof updateSettingSchema>;

export const listValueSchema = z.strictObject({ list: listKey, value: listValue });
export type ListValueInput = z.infer<typeof listValueSchema>;
export const listRenameSchema = z.strictObject({ list: listKey, from: listValue, to: listValue });
export type ListRenameInput = z.infer<typeof listRenameSchema>;

export const restoreTokenSchema = z.strictObject({ token: z.uuid() });

export type Settings = { [K in SettingKey]: z.infer<(typeof settingSchemas)[K]> };
