/**
 * State of a search box whose value is stored elsewhere (the address bar) and comes back
 * a little later. A value we sent ourselves must never replace what has been typed since.
 */
export interface SearchState {
  /** What the box shows. */
  text: string;
  /** The stored value last seen. */
  value: string;
  /** Sent to the owner and not yet seen coming back, oldest first. */
  sent: readonly string[];
}

export const initialSearch = (value: string): SearchState => ({ text: value, value, sent: [] });

export const typeText = (state: SearchState, text: string): SearchState => ({ ...state, text });

/** The text still to be sent, or null if the owner already has it or has been sent it. */
export function unreported(state: SearchState): string | null {
  const latest = state.sent.at(-1) ?? state.value;
  return state.text === latest ? null : state.text;
}

export const reportText = (state: SearchState, text: string): SearchState => ({
  ...state,
  sent: [...state.sent, text],
});

/** The stored value changed: either one of ours arriving, or a change made somewhere else. */
export function receiveValue(state: SearchState, value: string): SearchState {
  const index = state.sent.indexOf(value);
  if (index >= 0) return { text: state.text, value, sent: state.sent.slice(index + 1) };
  return initialSearch(value);
}
