import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../../database/db';
import {
  createTemplate,
  duplicateTemplate,
  editTemplate,
  listTemplates,
  removeTemplate,
} from '../../electron/services/templates.service';
import { templateFieldsSchema, type TemplateFields } from '../../shared/schemas/template';
import { createTestDatabase, type TestDatabase } from '../helpers/test-db';

let t: TestDatabase;
let db: Db;
const NOW = new Date(2026, 11, 10, 10, 0);

const email: TemplateFields = {
  kind: 'email',
  name: 'First hello',
  category: 'Introduction',
  subject: 'Hello {{contact_name}}',
  body: 'Hi {{contact_name}}, I saw {{company_name}}.',
};
const whatsapp: TemplateFields = { ...email, kind: 'whatsapp', name: 'Quick ping', category: 'Collaboration', subject: '' };

const list = (kind: 'email' | 'whatsapp', search = '', category: '' | TemplateFields['category'] = '') =>
  listTemplates(db, { kind, search, category });

beforeEach(() => {
  t = createTestDatabase();
  db = t.db;
});
afterEach(() => t.cleanup());

describe('templates', () => {
  it.each([email, whatsapp])('creates, edits, duplicates and deletes a $kind template', (fields) => {
    const { id } = createTemplate(db, fields, NOW);
    expect(list(fields.kind)).toMatchObject([{ id, ...fields }]);

    editTemplate(db, id, { ...fields, name: 'Renamed', body: 'New text' }, NOW);
    expect(list(fields.kind)[0]).toMatchObject({ name: 'Renamed', body: 'New text' });

    const copy = duplicateTemplate(db, { kind: fields.kind, id }, NOW);
    expect(copy.id).not.toBe(id);
    expect(list(fields.kind).map((x) => x.name)).toEqual(['Renamed', 'Renamed (copy)']);

    removeTemplate(db, { kind: fields.kind, id });
    expect(list(fields.kind).map((x) => x.id)).toEqual([copy.id]);
    expect(() => removeTemplate(db, { kind: fields.kind, id })).toThrow('could not be found');
  });

  it('keeps email and WhatsApp apart, and searches and filters by category', () => {
    createTemplate(db, email, NOW);
    createTemplate(db, { ...email, name: 'Proposal', category: 'Collaboration', body: 'Partnership idea' }, NOW);
    createTemplate(db, whatsapp, NOW);
    expect(list('email').map((x) => x.name)).toEqual(['First hello', 'Proposal']);
    expect(list('whatsapp').map((x) => x.name)).toEqual(['Quick ping']);
    expect(list('email', 'PARTNERSHIP').map((x) => x.name)).toEqual(['Proposal']);
    expect(list('email', '', 'Introduction').map((x) => x.name)).toEqual(['First hello']);
    expect(list('whatsapp', 'proposal')).toEqual([]);
  });

  it('needs a name, a body, a known category, and a subject for email only', () => {
    expect(templateFieldsSchema.safeParse(email).success).toBe(true);
    expect(templateFieldsSchema.safeParse(whatsapp).success).toBe(true);
    expect(templateFieldsSchema.safeParse({ ...email, subject: ' ' }).success).toBe(false);
    expect(templateFieldsSchema.safeParse({ ...email, name: '' }).success).toBe(false);
    expect(templateFieldsSchema.safeParse({ ...email, body: '  ' }).success).toBe(false);
    expect(templateFieldsSchema.safeParse({ ...email, category: 'Spam' }).success).toBe(false);
  });

  it('keeps a long name within the limit when duplicated', () => {
    const { id } = createTemplate(db, { ...email, name: 'x'.repeat(120) }, NOW);
    duplicateTemplate(db, { kind: 'email', id }, NOW);
    expect(list('email').every((x) => x.name.length <= 120)).toBe(true);
  });
});
