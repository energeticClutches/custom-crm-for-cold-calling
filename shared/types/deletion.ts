/** What a deletion removes (or, in a preview, will remove). Deleting a lead removes all of these linked to it. */
export interface DeletionCounts {
  leads: number;
  calls: number;
  followups: number;
  reminders: number;
  meetings: number;
  /** The activity history of those leads (shown in the lead's timeline). */
  activities: number;
}

/** A reset removes everything below as well. */
export interface ResetCounts extends DeletionCounts {
  companies: number;
  /** Upload history: one entry per imported file. */
  uploads: number;
  /** Saved end-of-day summaries. */
  savedReports: number;
}

export interface DeletionResult<C = DeletionCounts> {
  removed: C;
  /** The automatic backup made just before anything was deleted. */
  backupPath: string;
}
