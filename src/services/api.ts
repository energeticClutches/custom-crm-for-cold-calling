import type { ApiError, ApiResult, AppApi } from '@shared/types/api';

/** The argument of one window.api function. */
type Input<G extends keyof AppApi, F extends keyof AppApi[G]> = AppApi[G][F] extends (input: infer I) => unknown ? I : never;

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
  leads: {
    list: (input: Input<'leads', 'list'>) => unwrap(window.api.leads.list(input)),
    get: (id: number) => unwrap(window.api.leads.get({ id })),
    create: (input: Input<'leads', 'create'>) => unwrap(window.api.leads.create(input)),
    update: (input: Input<'leads', 'update'>) => unwrap(window.api.leads.update(input)),
    setStatus: (ids: number[], status: string) => unwrap(window.api.leads.setStatus({ ids, status })),
    setArchived: (id: number, archived: boolean) => unwrap(window.api.leads.setArchived({ id, archived })),
    filterOptions: () => unwrap(window.api.leads.filterOptions()),
    export: (input: Input<'leads', 'export'>) => unwrap(window.api.leads.export(input)),
  },
  companies: {
    list: (input: Input<'companies', 'list'>) => unwrap(window.api.companies.list(input)),
    options: () => unwrap(window.api.companies.options()),
    get: (id: number) => unwrap(window.api.companies.get({ id })),
    create: (input: Input<'companies', 'create'>) => unwrap(window.api.companies.create(input)),
    update: (input: Input<'companies', 'update'>) => unwrap(window.api.companies.update(input)),
    setArchived: (id: number, archived: boolean) => unwrap(window.api.companies.setArchived({ id, archived })),
  },
  import: {
    selectFile: () => unwrap(window.api.import.selectFile()),
    preview: (input: Input<'import', 'preview'>) => unwrap(window.api.import.preview(input)),
    analyse: (input: Input<'import', 'analyse'>) => unwrap(window.api.import.analyse(input)),
    run: (input: Input<'import', 'run'>) => unwrap(window.api.import.run(input)),
    saveReport: (token: string) => unwrap(window.api.import.saveReport({ token })),
  },
  calls: {
    list: (input: Input<'calls', 'list'>) => unwrap(window.api.calls.list(input)),
    create: (input: Input<'calls', 'create'>) => unwrap(window.api.calls.create(input)),
    filterOptions: () => unwrap(window.api.calls.filterOptions()),
  },
  activities: {
    create: (input: Input<'activities', 'create'>) => unwrap(window.api.activities.create(input)),
  },
};
