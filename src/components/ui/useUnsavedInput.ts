import { useCallback, useEffect, useRef } from 'react';
import { holdUnsavedInput } from './unsaved-input';

/**
 * While `dirty`, leaving the page asks first. Returns a function that releases the input
 * straight away: call it just before navigating after a successful save.
 */
export function useUnsavedInput(dirty: boolean, discard?: () => void): () => void {
  const latestDiscard = useRef(discard);
  const release = useRef<(() => void) | null>(null);
  useEffect(() => {
    latestDiscard.current = discard;
  });
  useEffect(() => {
    if (!dirty) return;
    const done = holdUnsavedInput({ discard: () => latestDiscard.current?.() });
    release.current = done;
    return done;
  }, [dirty]);
  return useCallback(() => release.current?.(), []);
}
