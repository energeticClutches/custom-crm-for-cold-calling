import { describe, expect, it } from 'vitest';
import { SchemaTooNewError } from '../../database/migrate';
import { dataFolderErrorMessage, databaseErrorMessage } from '../../electron/main/startup-errors';

describe('startup error messages', () => {
  it('tell the user to update the app for a newer database', () => {
    const message = databaseErrorMessage(new SchemaTooNewError(99, 1), 'C:\\data\\logs\\main.log');
    expect(message).toContain('newer version');
    expect(message).toContain('Update the app');
    expect(message).toContain('Your data has not been changed');
    expect(message).toContain('C:\\data\\logs\\main.log');
  });

  it('stay generic for other database errors', () => {
    const message = databaseErrorMessage(new Error('SQLITE_CORRUPT: at Database.prepare'), 'main.log');
    expect(message).toContain('The database could not be opened');
    expect(message).not.toMatch(/SQLITE|prepare/);
  });

  it('name the unusable folder and how to fix it', () => {
    expect(dataFolderErrorMessage({ dir: 'C:\\x\\file.txt', isCustom: true })).toMatch(
      /C:\\x\\file\.txt[\s\S]*AI_LEAD_DESK_DATA_DIR/,
    );
    expect(dataFolderErrorMessage({ dir: 'C:\\y', isCustom: false })).toContain('permission');
  });
});
