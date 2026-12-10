/** Fixed value lists from the product specification. Configurable lists live in settings. */

export const FOLLOWUP_STATUSES = ['Pending', 'Completed', 'Cancelled'] as const;
export type FollowupStatus = (typeof FOLLOWUP_STATUSES)[number];

export const PRIORITIES = ['Low', 'Medium', 'High'] as const;
export type Priority = (typeof PRIORITIES)[number];

/** Stored reminder states. Upcoming / Due / Overdue are computed from scheduled time. */
export const REMINDER_STORED_STATUSES = ['Pending', 'Snoozed', 'Completed', 'Cancelled'] as const;
export type ReminderStoredStatus = (typeof REMINDER_STORED_STATUSES)[number];

export const REMINDER_TYPES = ['Call', 'Email', 'WhatsApp', 'Meeting', 'General task', 'Custom'] as const;
export type ReminderType = (typeof REMINDER_TYPES)[number];

export const MEETING_STATUSES = ['Scheduled', 'Completed', 'Rescheduled', 'Cancelled', 'No Show'] as const;
export type MeetingStatus = (typeof MEETING_STATUSES)[number];

export const ACTIVITY_TYPES = [
  'Call',
  'Email',
  'WhatsApp',
  'LinkedIn',
  'Meeting',
  'Note',
  'Status Change',
  'Follow-up',
  'Reminder',
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

/** Activities the user records by hand. The app never sends anything. */
export const MANUAL_ACTIVITY_TYPES = ['Email', 'WhatsApp', 'LinkedIn', 'Note'] as const;
export type ManualActivityType = (typeof MANUAL_ACTIVITY_TYPES)[number];

export const INTEREST_LEVELS = ['High', 'Medium', 'Low', 'None'] as const;

export const CALL_SORT_KEYS = ['at', 'contactName', 'companyName', 'outcome', 'leadStatus'] as const;
export type CallSortKey = (typeof CALL_SORT_KEYS)[number];

export const EMAIL_TEMPLATE_CATEGORIES = [
  'Introduction',
  'Company profile sharing',
  'Post-call follow-up',
  'Meeting scheduling',
  'Meeting confirmation',
  'No-response follow-up',
  'Collaboration',
  'General outreach',
] as const;

/** Follow-up list views. Today / Tomorrow / Upcoming / Overdue are computed from the scheduled time. */
export const FOLLOWUP_VIEWS = ['today', 'tomorrow', 'upcoming', 'overdue', 'completed', 'all'] as const;
export type FollowupView = (typeof FOLLOWUP_VIEWS)[number];

/** Reminder lists. The notification centre shows the first four. */
export const REMINDER_TABS = ['due', 'missed', 'upcoming', 'completed', 'cancelled', 'all'] as const;
export type ReminderTab = (typeof REMINDER_TABS)[number];
export const NOTIFICATION_CENTRE_TABS = ['due', 'missed', 'upcoming', 'completed'] as const satisfies readonly ReminderTab[];

/** Reminder states shown to the user, computed from the stored status and the time. */
export const REMINDER_STATES = ['Upcoming', 'Due', 'Overdue', 'Snoozed', 'Completed', 'Cancelled'] as const;
export type ReminderState = (typeof REMINDER_STATES)[number];

/** Quick choices when scheduling a follow-up or reminder ("custom" is the date and time field). */
export const QUICK_SCHEDULES = ['1h', '2h', 'tomorrow', '3d', '1w', '15d', '1m', '2m'] as const;
export type QuickSchedule = (typeof QUICK_SCHEDULES)[number];

/** Quick choices when snoozing ("custom" is the date and time field). */
export const SNOOZE_OPTIONS = ['10m', '30m', '1h', 'tomorrow'] as const;
export type SnoozeOption = (typeof SNOOZE_OPTIONS)[number];
