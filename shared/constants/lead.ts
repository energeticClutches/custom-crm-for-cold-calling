/** Fixed values for the leads module. Statuses and sources are configurable and live in settings. */

export const PAGE_SIZES = [25, 50, 100] as const;

export const LEAD_SORT_KEYS = [
  'contactName',
  'companyName',
  'designation',
  'mobileNumber',
  'industry',
  'leadStatus',
  'lastContactedAt',
  'nextFollowupAt',
  'createdAt',
] as const;
export type LeadSortKey = (typeof LEAD_SORT_KEYS)[number];

export const ARCHIVE_FILTERS = ['active', 'archived', 'all'] as const;
export type ArchiveFilter = (typeof ARCHIVE_FILTERS)[number];

export const EXPORT_FORMATS = ['csv', 'xlsx'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const MAX_BULK_IDS = 20000;
export const MAX_IMPORT_ROWS = 10000;
export const MAX_IMPORT_COLUMNS = 100;
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
export const MAX_NOTES_LENGTH = 10000;

/**
 * Fields a spreadsheet column can be mapped to. `label` is also the export column
 * header, so an exported file maps itself when imported again. `aliases` are other
 * headings recognised automatically.
 */
export const IMPORT_FIELDS = [
  {
    key: 'contactName',
    label: 'Contact name',
    aliases: ['name', 'full name', 'contact', 'contact person', 'person name', 'lead name', 'prospect name'],
  },
  { key: 'designation', label: 'Designation', aliases: ['title', 'job title', 'position', 'role'] },
  {
    key: 'mobileNumber',
    label: 'Mobile number',
    aliases: ['mobile', 'mobile phone', 'phone', 'phone number', 'contact number', 'mobile no', 'phone no', 'contact no'],
  },
  {
    key: 'alternativeMobile',
    label: 'Alternative number',
    aliases: ['alternate number', 'alt number', 'alternative mobile', 'alternate mobile', 'phone 2', 'secondary phone', 'other number'],
  },
  { key: 'email', label: 'Email', aliases: ['email address', 'email id', 'e mail', 'mail'] },
  { key: 'linkedinUrl', label: 'LinkedIn URL', aliases: ['linkedin', 'linkedin profile', 'linkedin link', 'person linkedin url'] },
  {
    key: 'companyName',
    label: 'Company name',
    aliases: ['company', 'organisation', 'organization', 'account', 'firm', 'business name'],
  },
  { key: 'companyWebsite', label: 'Company website', aliases: ['website', 'web', 'url'] },
  { key: 'industry', label: 'Industry', aliases: ['sector'] },
  { key: 'location', label: 'Location', aliases: ['city', 'region'] },
  { key: 'address', label: 'Address', aliases: ['company address'] },
  { key: 'companyDescription', label: 'Company description', aliases: ['description', 'about company', 'about'] },
  { key: 'leadStatus', label: 'Status', aliases: ['lead status'] },
  { key: 'leadSource', label: 'Source', aliases: ['lead source'] },
  { key: 'assignedDate', label: 'Assigned date', aliases: ['date assigned', 'assigned on', 'assignment date'] },
  { key: 'notes', label: 'Notes', aliases: ['note', 'remarks', 'comments', 'comment'] },
] as const;

export type ImportFieldKey = (typeof IMPORT_FIELDS)[number]['key'];

export const DUPLICATE_ACTIONS = ['skip', 'create', 'update'] as const;
export type DuplicateAction = (typeof DUPLICATE_ACTIONS)[number];

export const DUPLICATE_REASON_LABELS = {
  mobile: 'Same phone number',
  email: 'Same email',
  company_contact: 'Same name at the same company',
} as const;
export type DuplicateReason = keyof typeof DUPLICATE_REASON_LABELS;
