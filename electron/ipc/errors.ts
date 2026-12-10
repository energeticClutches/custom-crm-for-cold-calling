import type { ApiErrorCode } from '../../shared/types/api';

/** An error whose message is safe to show to the user. `cause` is logged, never shown. */
export class AppError extends Error {
  constructor(
    public readonly code: ApiErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'AppError';
  }
}
