import type { ListKey } from '../constants/settings';

export interface ListEntry {
  value: string;
  /** Cannot be renamed or removed. */
  locked: boolean;
  /** How many records carry this value. */
  used: number;
}

export type SettingsLists = Record<ListKey, ListEntry[]>;

/** What a chosen backup file holds, shown before anything is replaced. */
export interface BackupPreview {
  /** Refers to the checked copy held by the main process. */
  token: string;
  filePath: string;
  savedAt: string;
  leads: number;
  calls: number;
  followups: number;
  meetings: number;
}

export interface RestoreResult {
  /** The copy of the previous database, taken just before it was replaced. */
  safetyCopyPath: string;
}
