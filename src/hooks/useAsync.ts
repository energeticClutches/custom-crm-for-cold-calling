import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../services/api';

export interface AsyncState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

interface Settled<T> {
  version: number;
  data: T | null;
  error: string | null;
}

/**
 * Runs an async loader on mount and on reload(), tracking loading and a safe error
 * message. The loader must be a stable function (module-level or useCallback).
 * Previous data stays visible while a reload is in flight.
 */
export function useAsync<T>(loader: () => Promise<T>): AsyncState<T> {
  const [version, setVersion] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);

  useEffect(() => {
    let cancelled = false;
    loader().then(
      (data) => {
        if (!cancelled) setSettled({ version, data, error: null });
      },
      (err: unknown) => {
        if (!cancelled) setSettled((prev) => ({ version, data: prev?.data ?? null, error: errorMessage(err) }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [loader, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const loading = settled?.version !== version;
  return {
    data: settled?.data ?? null,
    error: loading ? null : (settled?.error ?? null),
    loading,
    reload,
  };
}
