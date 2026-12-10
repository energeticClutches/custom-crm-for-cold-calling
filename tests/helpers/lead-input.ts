import type { LeadInput } from '../../shared/schemas/lead';

type Overrides = Partial<Omit<LeadInput, 'company'>> & { company?: Partial<LeadInput['company']> };

/** A complete, synthetic lead form value. */
export function leadInput(overrides: Overrides = {}): LeadInput {
  const { company, ...rest } = overrides;
  return {
    contactName: 'Asha Verma',
    designation: '',
    mobileNumber: '',
    alternativeMobile: '',
    email: '',
    linkedinUrl: '',
    leadStatus: 'New',
    leadSource: '',
    assignedDate: '',
    notes: '',
    ...rest,
    company: {
      id: null,
      name: '',
      website: '',
      industry: '',
      location: '',
      address: '',
      description: '',
      ...company,
    },
  };
}
