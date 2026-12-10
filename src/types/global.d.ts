import type { AppApi } from '@shared/types/api';

declare global {
  interface Window {
    /** Exposed by electron/preload. The renderer's only way to reach the main process. */
    readonly api: AppApi;
  }
}

export {};
