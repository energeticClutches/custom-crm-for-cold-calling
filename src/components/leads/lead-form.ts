import { leadInputSchema, type LeadInput } from '@shared/schemas/lead';
import { format } from 'date-fns';

/** A blank lead form. New leads default to "New" and today's date. */
export function emptyLead(statuses: readonly string[]): LeadInput {
  return {
    contactName: '',
    designation: '',
    mobileNumber: '',
    alternativeMobile: '',
    email: '',
    linkedinUrl: '',
    leadStatus: statuses.includes('New') ? 'New' : (statuses[0] ?? 'New'),
    leadSource: '',
    assignedDate: format(new Date(), 'yyyy-MM-dd'),
    notes: '',
    company: { id: null, name: '', website: '', industry: '', location: '', address: '', description: '' },
  };
}

/** Checks the form with the same rules the main process applies. Errors are keyed like "company.name". */
export function validateLead(value: LeadInput): { data: LeadInput | null; errors: Record<string, string> } {
  const result = leadInputSchema.safeParse(value);
  if (result.success) return { data: result.data, errors: {} };
  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) errors[issue.path.join('.')] ??= issue.message;
  return { data: null, errors };
}
