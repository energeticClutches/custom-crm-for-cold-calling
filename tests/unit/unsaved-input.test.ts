import { describe, expect, it, vi } from 'vitest';
import { discardUnsavedInput, holdUnsavedInput, wouldLoseInput } from '../../src/components/ui/unsaved-input';

describe('unsaved input', () => {
  it('asks only when something is typed and the page would change', () => {
    expect(wouldLoseInput('/leads/1', '/leads/2')).toBe(false);
    const release = holdUnsavedInput({});
    expect(wouldLoseInput('/leads/1', '/leads/2')).toBe(true);
    expect(wouldLoseInput('/reminders', '/reminders')).toBe(false);
    release();
    expect(wouldLoseInput('/leads/1', '/leads/2')).toBe(false);
  });

  it('can lose input on a change of address within the same page', () => {
    const release = holdUnsavedInput({ keptAt: (path, search) => path === '/reports/eod' && search === '?date=2026-12-10' });
    expect(wouldLoseInput('/reports/eod', '/reports/eod', '?date=2026-12-10')).toBe(false);
    expect(wouldLoseInput('/reports/eod', '/reports/eod', '')).toBe(true);
    expect(wouldLoseInput('/reports/eod', '/reports', '?date=2026-12-10')).toBe(true);
    release();
  });

  it('closes every dialog holding input once the user agrees to discard it', () => {
    const first = vi.fn();
    const second = vi.fn();
    holdUnsavedInput({ discard: first });
    holdUnsavedInput({ discard: second });
    discardUnsavedInput();
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
    expect(wouldLoseInput('/a', '/b')).toBe(false);
  });
});
