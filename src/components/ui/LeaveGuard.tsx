import { useCallback } from 'react';
import { useBlocker } from 'react-router';
import { ConfirmDialog } from './ConfirmDialog';
import { discardUnsavedInput, wouldLoseInput } from './unsaved-input';

/**
 * Asks before a change of page throws away what has been typed, however the change was
 * started (a link, the Back button, or clicking a reminder notification). Mounted once,
 * in the app layout.
 */
export function LeaveGuard() {
  const blocker = useBlocker(
    useCallback(
      ({
        currentLocation,
        nextLocation,
      }: {
        currentLocation: { pathname: string };
        nextLocation: { pathname: string; search: string };
      }) => wouldLoseInput(currentLocation.pathname, nextLocation.pathname, nextLocation.search),
      [],
    ),
  );

  return (
    <ConfirmDialog
      open={blocker.state === 'blocked'}
      title="Discard what you have entered?"
      message="It has not been saved. Leaving this page throws it away."
      confirmLabel="Discard and leave"
      cancelLabel="Keep editing"
      tone="danger"
      onConfirm={() => {
        discardUnsavedInput();
        blocker.proceed?.();
      }}
      onCancel={() => blocker.reset?.()}
    />
  );
}
