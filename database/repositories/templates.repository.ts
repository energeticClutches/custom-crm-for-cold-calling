import type { TemplateKind } from '../../shared/constants/domain';
import type { TemplateFields, TemplateListQuery } from '../../shared/schemas/template';
import type { Template } from '../../shared/types/templates';
import { escapeLike, foldCase, type Db } from '../db';

/** SQL for templates. Email and WhatsApp templates live in their own tables; only email has a subject. */

const TABLES: Record<TemplateKind, string> = { email: 'email_templates', whatsapp: 'whatsapp_templates' };

const columns = (kind: TemplateKind) =>
  `id, '${kind}' AS kind, template_name AS name, category, ${kind === 'email' ? 'subject' : "''"} AS subject,
   body, updated_at AS updatedAt`;

export function queryTemplates(db: Db, query: TemplateListQuery): Template[] {
  const { kind } = query;
  const parts: string[] = [];
  const params: Record<string, unknown> = {};
  if (query.category) {
    parts.push('category = @category');
    params['category'] = query.category;
  }
  const search = query.search.trim();
  if (search) {
    const fields = ['template_name', 'category', 'body', ...(kind === 'email' ? ['subject'] : [])];
    parts.push(`(${fields.map((f) => `fold_case(${f}) LIKE @search ESCAPE '\\'`).join(' OR ')})`);
    params['search'] = `%${escapeLike(foldCase(search))}%`;
  }
  const where = parts.length ? ` WHERE ${parts.join(' AND ')}` : '';
  return db
    .prepare(`SELECT ${columns(kind)} FROM ${TABLES[kind]}${where} ORDER BY fold_case(template_name), id`)
    .all(params) as Template[];
}

export function findTemplate(db: Db, kind: TemplateKind, id: number): Template | undefined {
  return db.prepare(`SELECT ${columns(kind)} FROM ${TABLES[kind]} WHERE id = ?`).get(id) as Template | undefined;
}

/** The columns that are written; WhatsApp templates have no subject. */
function stored(t: TemplateFields): [column: string, value: string][] {
  const common: [string, string][] = [
    ['template_name', t.name],
    ['category', t.category],
    ['body', t.body],
  ];
  return t.kind === 'email' ? [...common, ['subject', t.subject]] : common;
}

export function insertTemplate(db: Db, t: TemplateFields, now: string): number {
  const columnsAndValues: [string, string][] = [...stored(t), ['created_at', now], ['updated_at', now]];
  return Number(
    db
      .prepare(
        `INSERT INTO ${TABLES[t.kind]} (${columnsAndValues.map(([c]) => c).join(', ')})
         VALUES (${columnsAndValues.map(() => '?').join(', ')})`,
      )
      .run(...columnsAndValues.map(([, v]) => v)).lastInsertRowid,
  );
}

export function updateTemplate(db: Db, id: number, t: TemplateFields, now: string): void {
  const columnsAndValues: [string, string][] = [...stored(t), ['updated_at', now]];
  db.prepare(`UPDATE ${TABLES[t.kind]} SET ${columnsAndValues.map(([c]) => `${c} = ?`).join(', ')} WHERE id = ?`).run(
    ...columnsAndValues.map(([, v]) => v),
    id,
  );
}

export function deleteTemplate(db: Db, kind: TemplateKind, id: number): void {
  db.prepare(`DELETE FROM ${TABLES[kind]} WHERE id = ?`).run(id);
}
