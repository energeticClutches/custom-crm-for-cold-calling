import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveDataDir } from '../../electron/main/paths';

const userData = path.join('C:', 'Users', 'someone', 'AppData', 'Roaming', 'AI Lead Desk');
const cwd = path.join('C:', 'work');

describe('resolveDataDir', () => {
  it('uses AI_LEAD_DESK_DATA_DIR when set', () => {
    const custom = path.join('C:', 'temp', 'ald-test');
    expect(resolveDataDir({ envValue: custom, isPackaged: true, defaultUserData: userData, cwd })).toEqual({
      dir: path.resolve(custom),
      isCustom: true,
    });
  });

  it('resolves a relative override against the working directory', () => {
    const result = resolveDataDir({ envValue: 'tmp-data', isPackaged: false, defaultUserData: userData, cwd });
    expect(result.dir).toBe(path.resolve(cwd, 'tmp-data'));
  });

  it('ignores a blank override', () => {
    expect(resolveDataDir({ envValue: '   ', isPackaged: true, defaultUserData: userData, cwd }).dir).toBe(userData);
  });

  it('uses the userData folder for the installed app', () => {
    expect(resolveDataDir({ envValue: undefined, isPackaged: true, defaultUserData: userData, cwd })).toEqual({
      dir: userData,
      isCustom: false,
    });
  });

  it('keeps development runs away from the installed app data', () => {
    const result = resolveDataDir({ envValue: undefined, isPackaged: false, defaultUserData: userData, cwd });
    expect(result.dir).toBe(`${userData} Dev`);
    expect(result.dir).not.toBe(userData);
  });
});
