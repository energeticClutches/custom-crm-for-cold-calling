import { SchemaTooNewError } from '../../database/migrate';
import { DATA_DIR_ENV } from '../../shared/constants/app';
import type { DataDirResult } from './paths';

/** Messages shown to the user when the app cannot start. Never include a stack trace. */
export function databaseErrorMessage(err: unknown, logFile: string): string {
  const problem =
    err instanceof SchemaTooNewError
      ? // This error's own message tells the user what to do (update the app).
        err.message
      : 'The database could not be opened.';
  return `${problem}\n\nYour data has not been changed.\n\nDetails were written to:\n${logFile}`;
}

export function dataFolderErrorMessage(dataDir: DataDirResult): string {
  const advice = dataDir.isCustom
    ? `This location was set with the ${DATA_DIR_ENV} environment variable. Point it at a folder you can write to, or remove it.`
    : 'Check that this location is a folder (not a file), that you have permission to write to it, and that the disk is not full.';
  return `The folder for your data could not be created or opened:\n${dataDir.dir}\n\n${advice}`;
}
