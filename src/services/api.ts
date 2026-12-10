import type { ApiError, ApiResult } from '@shared/types/api';

/** Thrown by unwrap() so pages can show the safe message from the main process. */
export class ApiCallError extends Error {
  readonly code: ApiError['code'];
  readonly fieldErrors: Record<string, string>;

  constructor(error: ApiError) {
    super(error.message);
    this.name = 'ApiCallError';
    this.code = error.code;
    this.fieldErrors = error.fieldErrors ?? {};
  }
}

export async function unwrap<T>(call: Promise<ApiResult<T>>): Promise<T> {
  const result = await call;
  if (!result.ok) throw new ApiCallError(result.error);
  return result.data;
}

/** A user-facing message for any error, never a stack trace. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiCallError) return err.message;
  return 'Something went wrong. Please try again.';
}

export const api = {
  app: {
    getInfo: () => unwrap(window.api.app.getInfo()),
    openDataFolder: () => unwrap(window.api.app.openDataFolder()),
  },
  settings: {
    getAll: () => unwrap(window.api.settings.getAll()),
  },
};
