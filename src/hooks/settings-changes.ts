import { useEffect } from 'react';

/** Tells everything on screen that shows a setting (such as dates) that settings changed. */
const listeners = new Set<() => void>();

export function announceSettingsChange(): void {
  for (const listener of [...listeners]) listener();
}

export function useSettingsChanges(reload: () => void): void {
  useEffect(() => {
    listeners.add(reload);
    return () => {
      listeners.delete(reload);
    };
  }, [reload]);
}
