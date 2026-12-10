import type { ExportFormat } from '../../shared/constants/lead';

/**
 * Native file dialogs. Paths are chosen here, in the main process, by the user; the
 * renderer can never supply one.
 */
export interface FileDialogs {
  /** Returns the chosen file, or null if cancelled. */
  chooseImportFile(): Promise<string | null>;
  chooseSaveFile(options: { title: string; defaultName: string; format: ExportFormat }): Promise<string | null>;
}
