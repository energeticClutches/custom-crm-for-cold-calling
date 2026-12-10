import { describe, expect, it } from 'vitest';
import { buildCsp } from '../../electron/main/csp';

function directives(csp: string): Map<string, string[]> {
  return new Map(
    csp.split(';').map((part) => {
      const [name = '', ...values] = part.trim().split(/\s+/);
      return [name, values];
    }),
  );
}

describe('Content Security Policy', () => {
  it('production policy allows only bundled scripts and no remote content', () => {
    const csp = directives(buildCsp({ dev: false }));
    expect(csp.get('default-src')).toEqual(["'self'"]);
    expect(csp.get('script-src')).toEqual(["'self'"]);
    expect(csp.get('connect-src')).toEqual(["'self'"]);
    expect(csp.get('object-src')).toEqual(["'none'"]);
    expect(csp.get('frame-src')).toEqual(["'none'"]);
    expect(csp.get('base-uri')).toEqual(["'none'"]);
    expect(csp.get('form-action')).toEqual(["'none'"]);
    const all = buildCsp({ dev: false });
    expect(all).not.toContain('unsafe-eval');
    expect(all).not.toMatch(/https?:/);
    expect(all).not.toContain('*');
  });

  it('development policy only adds what the local dev server needs', () => {
    const csp = directives(buildCsp({ dev: true }));
    expect(csp.get('script-src')).toEqual(["'self'", "'unsafe-inline'"]);
    expect(csp.get('connect-src')).toEqual(["'self'", 'ws://localhost:*', 'ws://127.0.0.1:*']);
    expect(buildCsp({ dev: true })).not.toContain('unsafe-eval');
  });
});
