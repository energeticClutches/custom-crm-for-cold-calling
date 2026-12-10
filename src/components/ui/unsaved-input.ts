/**
 * Keeps track of typed input that has not been saved, so that leaving the page can ask
 * first. A router honours only one blocker, so every form and dialog registers here and
 * `LeaveGuard` does the asking.
 */

export interface UnsavedSource {
  /** Closes the dialog holding the input, once the user has agreed to discard it. */
  discard?: () => void;
}

const sources = new Set<UnsavedSource>();

/** Registers unsaved input. Returns a function that releases it. */
export function holdUnsavedInput(source: UnsavedSource): () => void {
  sources.add(source);
  return () => {
    sources.delete(source);
  };
}

/** Whether moving from one page to another would throw input away. */
export function wouldLoseInput(fromPath: string, toPath: string): boolean {
  return sources.size > 0 && fromPath !== toPath;
}

/** The user chose to discard: closes every dialog that was holding input. */
export function discardUnsavedInput(): void {
  const all = [...sources];
  sources.clear();
  for (const source of all) source.discard?.();
}
