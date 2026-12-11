import { useCallback, useEffect, useRef } from 'react';
import { holdUnsavedInput, type UnsavedSource } from './unsaved-input';

/**
 * While `dirty`, leaving the page asks first. Returns a function that releases the input
 * straight away: call it just before navigating after a successful save.
 */
export function useUnsavedInput(dirty: boolean, discard?: () => void, keptAt?: UnsavedSource['keptAt']): () => void {
  const latestDiscard = useRef(discard);
  const latestKeptAt = useRef(keptAt);
  const release = useRef<(() => void) | null>(null);
  useEffect(() => {
    latestDiscard.current = discard;
    latestKeptAt.current = keptAt;
  });
  const addressDecides = keptAt !== undefined;
  useEffect(() => {
    if (!dirty) return;
    const done = holdUnsavedInput({
      discard: () => latestDiscard.current?.(),
      keptAt: addressDecides ? (path, search) => latestKeptAt.current?.(path, search) ?? false : undefined,
    });
    release.current = done;
    return done;
  }, [dirty, addressDecides]);
  return useCallback(() => release.current?.(), []);
}
