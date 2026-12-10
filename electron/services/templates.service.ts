import type { Db } from '../../database/db';
import {
  deleteTemplate,
  findTemplate,
  insertTemplate,
  updateTemplate,
} from '../../database/repositories/templates.repository';
import type { TemplateFields, TemplateRef } from '../../shared/schemas/template';
import type { Template } from '../../shared/types/templates';
import { AppError } from '../ipc/errors';

export { queryTemplates as listTemplates } from '../../database/repositories/templates.repository';

const NAME_LIMIT = 120;
const COPY_SUFFIX = ' (copy)';

function requireTemplate(db: Db, ref: TemplateRef): Template {
  const found = findTemplate(db, ref.kind, ref.id);
  if (!found) throw new AppError('NOT_FOUND', 'That template could not be found.');
  return found;
}

export function createTemplate(db: Db, fields: TemplateFields, now: Date): { id: number } {
  return { id: insertTemplate(db, fields, now.toISOString()) };
}

export function editTemplate(db: Db, id: number, fields: TemplateFields, now: Date): { id: number } {
  return db.transaction(() => {
    requireTemplate(db, { kind: fields.kind, id });
    updateTemplate(db, id, fields, now.toISOString());
    return { id };
  })();
}

export function duplicateTemplate(db: Db, ref: TemplateRef, now: Date): { id: number } {
  return db.transaction(() => {
    const source = requireTemplate(db, ref);
    const name = `${source.name.slice(0, NAME_LIMIT - COPY_SUFFIX.length)}${COPY_SUFFIX}`;
    // Stored values are copied as they are, even a category that is no longer offered.
    const copy = { ...source, name } as TemplateFields;
    return { id: insertTemplate(db, copy, now.toISOString()) };
  })();
}

/** Templates are not history: deleting one removes it for good (the app asks first). */
export function removeTemplate(db: Db, ref: TemplateRef): null {
  return db.transaction(() => {
    requireTemplate(db, ref);
    deleteTemplate(db, ref.kind, ref.id);
    return null;
  })();
}
