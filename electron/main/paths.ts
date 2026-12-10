import path from 'node:path';

export interface DataDirResult {
  dir: string;
  /** True when the folder came from the AI_LEAD_DESK_DATA_DIR environment variable. */
  isCustom: boolean;
}

/**
 * Decides where the database and logs live.
 * 1. AI_LEAD_DESK_DATA_DIR, if set (tests, trials): used as-is (resolved to absolute).
 * 2. Installed app: Electron's userData folder (%APPDATA%\AI Lead Desk).
 * 3. Development run: a sibling "AI Lead Desk Dev" folder, so `npm run dev` never
 *    touches the database of an installed copy.
 */
export function resolveDataDir(input: {
  envValue: string | undefined;
  isPackaged: boolean;
  defaultUserData: string;
  cwd: string;
}): DataDirResult {
  const env = input.envValue?.trim();
  if (env) {
    return { dir: path.resolve(input.cwd, env), isCustom: true };
  }
  if (input.isPackaged) {
    return { dir: input.defaultUserData, isCustom: false };
  }
  return { dir: `${input.defaultUserData} Dev`, isCustom: false };
}
