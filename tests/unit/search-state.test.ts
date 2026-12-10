import { describe, expect, it } from 'vitest';
import {
  initialSearch,
  receiveValue,
  reportText,
  typeText,
  unreported,
  type SearchState,
} from '../../src/pages/Leads/search-state';

const report = (state: SearchState) => reportText(state, unreported(state)!);

describe('search box state (KI-6)', () => {
  it('keeps what was typed while an earlier search was coming back', () => {
    let state = report(typeText(initialSearch(''), 'Bul'));
    state = typeText(state, 'Bulk L');
    state = receiveValue(state, 'Bul');
    expect(state.text).toBe('Bulk L');
    expect(unreported(state)).toBe('Bulk L');
  });

  it('copes with two searches in flight', () => {
    let state = report(typeText(initialSearch(''), 'Bu'));
    state = report(typeText(state, 'Bulk'));
    state = typeText(state, 'Bulk 1');
    state = receiveValue(state, 'Bu');
    state = receiveValue(state, 'Bulk');
    expect(state.text).toBe('Bulk 1');
  });

  it('does not send the same text twice while waiting', () => {
    expect(unreported(report(typeText(initialSearch(''), 'a')))).toBeNull();
  });

  it('sends a change back to the stored text', () => {
    let state = report(typeText(initialSearch('ab'), 'abc'));
    state = typeText(state, 'ab');
    expect(unreported(state)).toBe('ab');
  });

  it('takes a value set from outside, such as Clear filters or the top bar search', () => {
    const typed = receiveValue(report(typeText(initialSearch(''), 'asha')), 'asha');
    expect(receiveValue(typed, '').text).toBe('');
    expect(receiveValue(typed, 'rohan')).toEqual(initialSearch('rohan'));
  });
});
