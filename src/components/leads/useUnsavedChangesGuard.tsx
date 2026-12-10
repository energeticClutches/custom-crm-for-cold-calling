import { useCallback, useRef, type ReactNode } from 'react';
import { useBlocker } from 'react-router';
import { ConfirmDialog } from '../ui';

/**
 * Asks before leaving a page that has unsaved input. Render `dialog`, and call
 * allowLeave() just before navigating away after a successful save.
 */
export function useUnsavedChangesGuard(dirty: boolean): { allowLeave: () => void; dialog: ReactNode } {
  const saved = useRef(false);
  const blocker = useBlocker(
    useCallback(
      ({ currentLocation, nextLocation }: { currentLocation: { pathname: string }; nextLocation: { pathname: string } }) =>
        dirty && !saved.current && currentLocation.pathname !== nextLocation.pathname,
      [dirty],
    ),
  );
  const allowLeave = useCallback(() => {
    saved.current = true;
  }, []);

  return {
    allowLeave,
    dialog: (
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="Discard your changes?"
        message="What you have typed has not been saved."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={() => blocker.proceed?.()}
        onCancel={() => blocker.reset?.()}
      />
    ),
  };
}
