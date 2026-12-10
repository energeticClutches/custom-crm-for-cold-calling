import type { ApiErrorCode } from '../../shared/types/api';

/** An error whose message is safe to show to the user. */
export class AppError extends Error {
  constructor(
    public readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
