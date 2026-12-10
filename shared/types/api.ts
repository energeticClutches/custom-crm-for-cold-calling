import type { Settings } from '../schemas/settings';

export interface AppInfo {
  name: string;
  version: string;
  electronVersion: string;
  chromeVersion: string;
  nodeVersion: string;
  sqliteVersion: string;
  dataFolder: string;
  databasePath: string;
  isCustomDataFolder: boolean;
  isPackaged: boolean;
  schemaVersion: number;
}

export type ApiErrorCode = 'VALIDATION' | 'NOT_FOUND' | 'CONFLICT' | 'FORBIDDEN' | 'INTERNAL';

export interface ApiError {
  code: ApiErrorCode;
  /** Safe, human-readable message. Never a stack trace. */
  message: string;
  /** Field-level validation messages, keyed by field path. */
  fieldErrors?: Record<string, string>;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

/** The only surface the renderer can reach. Exposed as window.api by the preload script. */
export interface AppApi {
  app: {
    getInfo(): Promise<ApiResult<AppInfo>>;
    openDataFolder(): Promise<ApiResult<null>>;
  };
  settings: {
    getAll(): Promise<ApiResult<Settings>>;
  };
}
