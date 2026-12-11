import { CONVERTED_STATUS, INTERESTED_STATUS, NEW_STATUS } from './reports';

/**
 * Default settings written on first start (INSERT OR IGNORE, so user changes are never
 * overwritten). New keys added in later versions appear automatically on the next start.
 */
export const DEFAULT_SETTINGS = {
  date_format: 'dd MMM yyyy',
  time_format: 'hh:mm a',
  theme: 'light',
  notifications_enabled: true,
  notification_sound: true,
  lead_statuses: [
    'New',
    'Not Contacted',
    'Contacted',
    'DNP',
    'Interested',
    'Follow-up Required',
    'Meeting Scheduled',
    'Discussion Ongoing',
    'Not Interested',
    'Converted',
    'Not Reachable',
  ],
  lead_sources: ['Assigned', 'Referral', 'LinkedIn', 'Website', 'Event', 'Other'],
  call_outcomes: [
    'Connected',
    'DNP',
    'Busy',
    'Switched Off',
    'Number Not Reachable',
    'Wrong Number',
    'Call Back Requested',
    'Interested',
    'Not Interested',
    'Meeting Scheduled',
  ],
  followup_categories: ['Call', 'Email', 'WhatsApp', 'LinkedIn', 'Meeting', 'General task'],
  reminder_default_snooze_minutes: 10,
  reminder_lead_time_minutes: 0,
} as const;

export type SettingKey = keyof typeof DEFAULT_SETTINGS;
export const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS) as SettingKey[];

/** The value lists the user can edit in Settings. */
export const LIST_KEYS = ['lead_statuses', 'lead_sources', 'call_outcomes', 'followup_categories'] as const;
export type ListKey = (typeof LIST_KEYS)[number];

/**
 * Values that cannot be renamed or removed, because the dashboard and reports look for
 * these exact names (see shared/constants/reports.ts).
 */
export const LOCKED_VALUES: Record<ListKey, readonly string[]> = {
  lead_statuses: [NEW_STATUS, INTERESTED_STATUS, CONVERTED_STATUS],
  lead_sources: [],
  call_outcomes: DEFAULT_SETTINGS.call_outcomes,
  followup_categories: [],
};

/** How long before a follow-up its reminder can alert, in minutes. */
export const LEAD_TIME_CHOICES = [0, 5, 10, 15, 30, 60, 120, 1440] as const;
