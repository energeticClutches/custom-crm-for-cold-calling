import { z } from 'zod';
import {
  ARCHIVE_FILTERS,
  EXPORT_FORMATS,
  LEAD_SORT_KEYS,
  MAX_BULK_IDS,
  MAX_NOTES_LENGTH,
  MAX_PAGE_SIZE,
} from '../constants/lead';

/** Validation shared by the lead and company forms, the importer and the IPC layer. */

export const text = (max: number) => z.string().trim().max(max, `Use ${max} characters or fewer`);

export function isValidPhone(value: string): boolean {
  const digits = value.replace(/\D/g, '').length;
  return /^[\s(]*\+?[\d\s().-]+$/.test(value) && digits >= 7 && digits <= 15;
}

const phone = text(40).refine((v) => v === '' || isValidPhone(v), 'Enter one phone number with 7 to 15 digits');

const email = text(254).refine((v) => v === '' || z.email().safeParse(v).success, 'Enter a valid email address');

/** True for a real calendar date written as yyyy-MM-dd. */
export function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export const dateOrEmpty = z.string().refine((v) => v === '' || isCalendarDate(v), 'Enter a valid date');

export const companyDetailShape = {
  website: text(300),
  industry: text(120),
  location: text(200),
  address: text(500),
  description: text(2000),
};

export const companyInputSchema = z.strictObject({
  name: text(200).min(1, 'Company name is required'),
  ...companyDetailShape,
});
export type CompanyInput = z.infer<typeof companyInputSchema>;

/**
 * The company part of the lead form. `id` is set when the user picked an existing
 * company, so edits to its details are intended. An empty name means "no company".
 */
const leadCompanySchema = z
  .strictObject({
    id: z.number().int().positive().nullable(),
    name: text(200),
    ...companyDetailShape,
  })
  .refine(
    (c) => c.name !== '' || [c.website, c.industry, c.location, c.address, c.description].every((v) => v === ''),
    { message: 'Enter the company name, or clear the other company fields', path: ['name'] },
  );

export const leadInputSchema = z.strictObject({
  contactName: text(120).min(1, 'Contact name is required'),
  designation: text(120),
  mobileNumber: phone,
  alternativeMobile: phone,
  email,
  linkedinUrl: text(300),
  leadStatus: text(60).min(1, 'Choose a status'),
  leadSource: text(60),
  assignedDate: dateOrEmpty,
  notes: text(MAX_NOTES_LENGTH),
  company: leadCompanySchema,
});
export type LeadInput = z.infer<typeof leadInputSchema>;

export const id = z.number().int().positive();
export const page = z.number().int().min(1).max(100000);
export const pageSize = z.number().int().min(1).max(MAX_PAGE_SIZE);

export const leadFilterSchema = z.strictObject({
  search: z.string().max(200),
  status: z.string().max(60),
  source: z.string().max(60),
  industry: z.string().max(120),
  assignedFrom: dateOrEmpty,
  assignedTo: dateOrEmpty,
  show: z.enum(ARCHIVE_FILTERS),
  /** Only leads that have been contacted at least once. */
  contacted: z.boolean().optional(),
  /** Only leads with at least one DNP call. */
  dnp: z.boolean().optional(),
  /** Only leads with a pending follow-up. */
  followupPending: z.boolean().optional(),
  /** Only leads with a pending follow-up whose time has passed. */
  overdue: z.boolean().optional(),
  /** Only leads with a meeting still to be held or awaiting its outcome. */
  meetingOpen: z.boolean().optional(),
});
export type LeadFilter = z.infer<typeof leadFilterSchema>;

export const leadSortSchema = z.strictObject({
  key: z.enum(LEAD_SORT_KEYS),
  direction: z.enum(['asc', 'desc']),
});
export type LeadSort = z.infer<typeof leadSortSchema>;

export const leadListQuerySchema = z.strictObject({
  filter: leadFilterSchema,
  sort: leadSortSchema,
  page,
  pageSize,
});
export type LeadListQuery = z.infer<typeof leadListQuerySchema>;

export const idSchema = z.strictObject({ id });
export const createLeadSchema = z.strictObject({ lead: leadInputSchema, allowDuplicate: z.boolean() });
export const updateLeadSchema = z.strictObject({ id, lead: leadInputSchema, allowDuplicate: z.boolean() });
export const setArchivedSchema = z.strictObject({ id, archived: z.boolean() });
export const setStatusSchema = z.strictObject({
  ids: z.array(id).min(1, 'Select at least one lead').max(MAX_BULK_IDS),
  status: text(60).min(1, 'Choose a status'),
});

/** Exports the selected ids, or every lead matching the filter when ids is null. */
export const exportLeadsSchema = z.strictObject({
  format: z.enum(EXPORT_FORMATS),
  ids: z.array(id).min(1).max(MAX_BULK_IDS).nullable(),
  filter: leadFilterSchema,
  sort: leadSortSchema,
});
export type ExportLeadsInput = z.infer<typeof exportLeadsSchema>;

export const companyListQuerySchema = z.strictObject({
  search: z.string().max(200),
  show: z.enum(ARCHIVE_FILTERS),
  page,
  pageSize,
});
export type CompanyListQuery = z.infer<typeof companyListQuerySchema>;

export const updateCompanySchema = z.strictObject({ id, company: companyInputSchema });
