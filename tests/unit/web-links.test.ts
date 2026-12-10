import { describe, expect, it } from 'vitest';
import { toWebUrl } from '../../src/utils/format';

/** Website and LinkedIn values become links only when they are web addresses. */
describe('turning saved text into a link', () => {
  it.each([
    ['https://www.linkedin.com/in/test-person', 'https://www.linkedin.com/in/test-person'],
    ['http://example.com', 'http://example.com'],
    ['  example.com  ', 'https://example.com'],
    ['linkedin.com/in/test-person', 'https://linkedin.com/in/test-person'],
  ])('links %s', (value, url) => {
    expect(toWebUrl(value)).toBe(url);
  });

  it.each([
    'javascript:alert(1)',
    'file:///C:/Windows/System32/calc.exe',
    'data:text/html,<b>x</b>',
    'mailto:test@example.com',
    'test@example.com',
    'not a website',
    'example',
    '',
  ])('leaves %j as plain text', (value) => {
    expect(toWebUrl(value)).toBeNull();
  });
});
