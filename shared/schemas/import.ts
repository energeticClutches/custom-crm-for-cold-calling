import { z } from 'zod';
import { DUPLICATE_ACTIONS, IMPORT_FIELDS, MAX_IMPORT_COLUMNS, MAX_IMPORT_ROWS, type ImportFieldKey } from '../constants/lead';

const token = z.string().min(1).max(100);
const sheet = z.number().int().min(0).max(1000);
const column = z.number().int().min(0).max(MAX_IMPORT_COLUMNS - 1).optional();

/** Which spreadsheet column (0-based) feeds each lead field. */
export const columnMappingSchema = z.strictObject(
  Object.fromEntries(IMPORT_FIELDS.map((f) => [f.key, column])) as Record<ImportFieldKey, typeof column>,
);
export type ColumnMapping = z.infer<typeof columnMappingSchema>;

export const importPreviewSchema = z.strictObject({ token, sheet });
export const importAnalyseSchema = z.strictObject({ token, sheet, mapping: columnMappingSchema });

/** A choice for one duplicate row. `leadId` names the lead to update. */
export const rowDecisionSchema = z.strictObject({
  rowNumber: z.number().int().positive(),
  action: z.enum(DUPLICATE_ACTIONS),
  leadId: z.number().int().positive().nullable(),
});
export type RowDecision = z.infer<typeof rowDecisionSchema>;

export const importRunSchema = z.strictObject({
  token,
  sheet,
  mapping: columnMappingSchema,
  /** Applied to duplicate rows that have no decision of their own. */
  duplicateAction: z.enum(DUPLICATE_ACTIONS),
  decisions: z.array(rowDecisionSchema).max(MAX_IMPORT_ROWS * 2),
});
export type ImportRunInput = z.infer<typeof importRunSchema>;

export const importTokenSchema = z.strictObject({ token });
