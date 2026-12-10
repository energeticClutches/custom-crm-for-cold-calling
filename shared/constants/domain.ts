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
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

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
