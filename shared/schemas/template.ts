import { z } from 'zod';
import { TEMPLATE_CATEGORIES, TEMPLATE_KINDS } from '../constants/domain';
import { id, text } from './lead';

/** Validation for email and WhatsApp templates. */

export const templateFieldsSchema = z
  .strictObject({
    kind: z.enum(TEMPLATE_KINDS),
    name: text(120).min(1, 'Enter a name'),
    category: z.enum(TEMPLATE_CATEGORIES, 'Choose a category'),
    /** Email only; WhatsApp messages have none. */
    subject: text(300),
    body: text(10_000).min(1, 'Write the message'),
  })
  .superRefine((t, ctx) => {
    if (t.kind === 'email' && !t.subject) {
      ctx.addIssue({ code: 'custom', path: ['subject'], message: 'Enter a subject' });
    }
  });
export type TemplateFields = z.infer<typeof templateFieldsSchema>;

export const templateRefSchema = z.strictObject({ kind: z.enum(TEMPLATE_KINDS), id });
export type TemplateRef = z.infer<typeof templateRefSchema>;

export const updateTemplateSchema = z.strictObject({ id, template: templateFieldsSchema });
export type UpdateTemplateInput = z.infer<typeof updateTemplateSchema>;

export const templateListQuerySchema = z.strictObject({
  kind: z.enum(TEMPLATE_KINDS),
  search: z.string().max(200),
  category: z.enum(['', ...TEMPLATE_CATEGORIES]),
});
export type TemplateListQuery = z.infer<typeof templateListQuerySchema>;

export const clipboardTextSchema = z.strictObject({ text: z.string().min(1).max(20_000) });
