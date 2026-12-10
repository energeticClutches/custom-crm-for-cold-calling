import { z } from 'zod';
import type { SettingKey } from '../constants/settings';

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

export type Settings = { [K in SettingKey]: z.infer<(typeof settingSchemas)[K]> };
