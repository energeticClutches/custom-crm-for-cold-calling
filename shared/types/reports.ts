import type { InteractionType, Metrics } from '../constants/reports';
import type { BucketUnit, DayRange } from '../utils/periods';
import type { FollowupItem, ReminderItem } from './followups';
import type { MeetingItem } from './meetings';

export interface CallsPoint extends DayRange {
  label: string;
  connected: number;
  dnp: number;
  other: number;
}

export interface FollowupPoint extends DayRange {
  label: string;
  completed: number;
  pending: number;
}

export interface MeetingPoint extends DayRange {
  label: string;
  completed: number;
  /** Still scheduled or rescheduled. */
  open: number;
  noShow: number;
  cancelled: number;
}

export interface StatusCount {
  status: string;
  count: number;
}

/** One step from "assigned" to "converted", counted over the active leads. */
export interface ConversionStage {
  label: string;
  count: number;
  /** Share of all active leads, 0 to 100, rounded. */
  percent: number;
}

export interface PeriodReport {
  range: DayRange;
  unit: BucketUnit;
  metrics: Metrics;
  calls: CallsPoint[];
  followups: FollowupPoint[];
  meetings: MeetingPoint[];
  /** As things stand now, not for the period. */
  statuses: StatusCount[];
  conversion: ConversionStage[];
}

export interface Interaction {
  id: number;
  leadId: number;
  contactName: string;
  companyName: string;
  type: InteractionType;
  title: string;
  description: string;
  at: string;
}

export interface DashboardCards {
  totalLeads: number;
  newLeads: number;
  contactedLeads: number;
  callsToday: number;
  connectedToday: number;
  dnpToday: number;
  interestedLeads: number;
  pendingFollowups: number;
  overdueFollowups: number;
  scheduledMeetings: number;
  emailsToday: number;
  linkedinToday: number;
}

export interface Dashboard {
  /** The local day the "today" figures are for. */
  today: string;
  cards: DashboardCards;
  todayMetrics: Metrics;
  todayFollowups: FollowupItem[];
  upcomingMeetings: MeetingItem[];
  overdueFollowups: FollowupItem[];
  /** Due or missed reminders that do not belong to a follow-up or meeting. */
  overdueReminders: ReminderItem[];
  recent: Interaction[];
  statuses: StatusCount[];
  calls: CallsPoint[];
}

/** Something still to be done, as listed in the end-of-day report. */
export interface EodTask {
  kind: 'Follow-up' | 'Meeting';
  id: number;
  leadId: number;
  title: string;
  contactName: string;
  companyName: string;
  at: string;
}

export interface EodReport {
  date: string;
  metrics: Metrics;
  /** Follow-ups and meetings due by the end of the day that are still open. */
  pending: EodTask[];
  /** The next follow-ups after the day (at most 20). */
  upcoming: EodTask[];
  upcomingTotal: number;
  /** Summary text written from the figures. */
  generatedSummary: string;
  /** The user's saved summary for this day, if any. */
  saved: { summary: string; savedAt: string; countsChanged: boolean } | null;
}
