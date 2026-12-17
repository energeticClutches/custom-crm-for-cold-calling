import { z } from 'zod';
import { MAX_BULK_IDS } from '../constants/lead';

/** Words the user types to confirm the two largest deletions. Checked again in the main process. */
export const DELETE_ALL_WORD = 'DELETE';
export const RESET_WORD = 'RESET';

const id = z.number().int().positive();

/** The leads a delete or its preview applies to. */
export const leadIdsSchema = z.strictObject({
  ids: z.array(id).min(1, 'Select at least one lead').max(MAX_BULK_IDS),
});
export const uploadRefSchema = z.strictObject({ batchId: id });
export const deleteAllLeadsSchema = z.strictObject({
  confirm: z.literal(DELETE_ALL_WORD),
});
export const resetAppSchema = z.strictObject({
  confirm: z.literal(RESET_WORD),
});

export type LeadIdsInput = z.infer<typeof leadIdsSchema>;
export type UploadRefInput = z.infer<typeof uploadRefSchema>;
