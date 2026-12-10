import type { CallRecord } from './leads';

/** A call as listed on the Calls page, with who it was made to. */
export interface CallListItem extends CallRecord {
  leadId: number;
  contactName: string;
  companyName: string;
  leadStatus: string;
  leadArchived: boolean;
}

export interface CallFilterOptions {
  outcomes: string[];
  leadStatuses: string[];
  /** Companies that have at least one call. */
  companies: { id: number; name: string }[];
}
