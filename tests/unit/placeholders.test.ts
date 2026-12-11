import { describe, expect, it } from 'vitest';
import {
  fillParts,
  fillTemplate,
  findPlaceholders,
  leadPlaceholderValues,
  missingPlaceholders,
} from '../../shared/utils/placeholders';

const lead = { contactName: 'Asha Verma', designation: '' };
const company = { name: 'Example Industries', industry: 'Manufacturing', website: '' };
const text = 'Hi {{contact_name}} ({{ designation }}) at {{company_name}}, {{industry}}: {{website}}';

describe('template placeholders', () => {
  it('fills what the lead has', () => {
    expect(fillTemplate(text, leadPlaceholderValues(lead, company))).toBe(
      'Hi Asha Verma ({{ designation }}) at Example Industries, Manufacturing: {{website}}',
    );
  });

  it('reports every placeholder that has no value, once', () => {
    const values = leadPlaceholderValues(lead, company);
    expect(missingPlaceholders(values, 'About {{website}}', text)).toEqual(['website', 'designation']);
    expect(missingPlaceholders(leadPlaceholderValues(lead, null), text)).toEqual([
      'designation',
      'company_name',
      'industry',
      'website',
    ]);
  });

  it('uses a value typed by hand, including for a placeholder the app does not know', () => {
    const values = { ...leadPlaceholderValues(lead, company), designation: 'Director', website: 'example.com', price: '10' };
    expect(fillTemplate(`${text} {{price}}`, values)).toBe(
      'Hi Asha Verma (Director) at Example Industries, Manufacturing: example.com 10',
    );
    expect(missingPlaceholders(values, text)).toEqual([]);
  });

  it('marks the missing parts so they can be highlighted', () => {
    expect(fillParts('A {{website}} B', {})).toEqual([
      { text: 'A ', missing: false },
      { text: '{{website}}', missing: true },
      { text: ' B', missing: false },
    ]);
  });

  it('inserts values as plain text', () => {
    expect(fillTemplate('{{contact_name}}', { contact_name: '$& {{company_name}}' })).toBe('$& {{company_name}}');
    expect(findPlaceholders('{{Contact_Name}} { {x} } {{}}')).toEqual(['contact_name']);
  });
});

describe('placeholder names that are also built-in object names', () => {
  // KI-19: remove ".fails" once these are treated like any other unknown placeholder.
  it.fails.each(['{{constructor}}', '{{__proto__}}'])('leaves %s as written', (text) => {
    expect(fillTemplate(text, {})).toBe(text);
  });
});
