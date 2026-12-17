/** Fixed values for the leads module. Statuses and sources are configurable and live in settings. */

/** Rows per page a user can choose in every paged list. The first is the default. */
export const PAGE_SIZES = [100, 250, 500, 1000] as const;
export const DEFAULT_PAGE_SIZE: number = PAGE_SIZES[0];
export const MAX_PAGE_SIZE: number = PAGE_SIZES[PAGE_SIZES.length - 1]!;

/** A saved page size (address, settings) that is no longer on offer, such as 25 or 50, becomes the default. */
export function toPageSize(value: unknown): number {
  const size = Number(value);
  return PAGE_SIZES.find((s) => s === size) ?? DEFAULT_PAGE_SIZE;
}

/**
 * `sheetOrder` is the order of the imported sheet: leads.id, which follows the row order because an
 * import inserts rows in order. Uploads follow each other and hand-added leads come last.
 */
export const DEFAULT_LEAD_SORT = { key: 'sheetOrder', direction: 'asc' } as const;

export const LEAD_SORT_KEYS = [
  'sheetOrder',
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
 * The fields an import keeps. Everything else in a sheet is ignored. `label` is also
 * what the wizard shows and what the import report calls the field; `aliases` are other
 * headings recognised automatically (case, spaces and punctuation do not matter).
 * A name arrives as one column (`contactName`) or as `firstName` plus `lastName`.
 */
export const IMPORT_FIELDS = [
  {
    key: 'firstName',
    label: 'First name',
    aliases: ['given name', 'fname', 'first', 'forename', 'first nm', 'contact first name', 'person first name'],
  },
  {
    key: 'lastName',
    label: 'Last name',
    aliases: ['surname', 'family name', 'lname', 'last', 'contact last name', 'person last name'],
  },
  {
    key: 'contactName',
    label: 'Contact name',
    aliases: [
      'name',
      'full name',
      'contact',
      'contact person',
      'person',
      'person name',
      'lead name',
      'prospect name',
      'customer name',
      'client name',
      'decision maker',
    ],
  },
  {
    key: 'companyName',
    label: 'Company name',
    aliases: [
      'company',
      'organisation',
      'organization',
      'organisation name',
      'organization name',
      'account',
      'account name',
      'employer',
      'firm',
      'business',
      'business name',
      'org',
      'company title',
    ],
  },
  {
    key: 'designation',
    label: 'Designation',
    aliases: ['title', 'job title', 'position', 'role', 'job role', 'job position', 'profession', 'occupation', 'current title', 'jobtitle'],
  },
  {
    key: 'mobileNumber',
    label: 'Mobile number',
    aliases: [
      'mobile',
      'mobile phone',
      'phone',
      'phone number',
      'phone no',
      'phone 1',
      'phone1',
      'mobile 1',
      'mobile no',
      'mobile no 1',
      'mobile phone number',
      'cell',
      'cell phone',
      'cellphone',
      'contact number',
      'contact no',
      'contact phone',
      'telephone',
      'telephone number',
      'tel',
      'tel no',
      'direct dial',
      'direct phone',
      'direct number',
      'primary phone',
      'primary mobile',
      'primary number',
      'whatsapp',
      'whatsapp number',
      'ph',
      'ph no',
      'number',
    ],
  },
  {
    key: 'alternativeMobile',
    label: 'Alternative number',
    aliases: [
      'alternate',
      'alternative',
      'alt',
      'alternate number',
      'alternative number',
      'alt number',
      'alternate mobile',
      'alternative mobile',
      'alt mobile',
      'alternate phone',
      'alternative phone',
      'alt phone',
      'alternate no',
      'alternate contact',
      'alternate contact number',
      'phone 2',
      'phone2',
      'phone number 2',
      'mobile 2',
      'mobile2',
      'mobile no 2',
      'contact number 2',
      'secondary',
      'secondary phone',
      'secondary mobile',
      'secondary number',
      'second phone',
      'second number',
      'second mobile',
      'other number',
      'other phone',
      'other mobile',
      'landline',
      'office phone',
      'office number',
      'work phone',
    ],
  },
  {
    key: 'linkedinUrl',
    label: 'LinkedIn URL',
    aliases: [
      'linkedin',
      'linkedin profile',
      'linkedin link',
      'linkedin id',
      'linkedin url',
      'linkedin profile url',
      'linkedin page',
      'person linkedin url',
      'person linkedin',
      'profile',
      'profile url',
      'profile link',
      'li url',
    ],
  },
  {
    key: 'email',
    label: 'Email',
    aliases: [
      'email address',
      'email id',
      'e mail',
      'e mail address',
      'e mail id',
      'mail',
      'mail id',
      'email 1',
      'work email',
      'business email',
      'official email',
      'primary email',
      'contact email',
      'emailid',
    ],
  },
  {
    key: 'notes',
    label: 'Remarks',
    aliases: ['notes', 'note', 'remark', 'comments', 'comment', 'feedback', 'call notes', 'call remarks', 'additional notes', 'call feedback'],
  },
] as const;

export type ImportFieldKey = (typeof IMPORT_FIELDS)[number]['key'];

/**
 * Headings of columns an import knows and deliberately ignores. A column with one of
 * these headings is never taken for a kept field because of what its cells look like.
 */
export const IGNORED_HEADINGS: readonly string[] = [
  'website',
  'web',
  'web site',
  'site',
  'url',
  'company website',
  'company url',
  'company linkedin',
  'company linkedin url',
  'industry',
  'sector',
  'company industry',
  'location',
  'city',
  'state',
  'country',
  'region',
  'zip',
  'zip code',
  'pin',
  'pin code',
  'postal code',
  'address',
  'company address',
  'description',
  'company description',
  'about company',
  'about',
  'status',
  'lead status',
  'source',
  'lead source',
  'assigned date',
  'date assigned',
  'assigned on',
  'assignment date',
  'date',
  'created',
  'created at',
  'created on',
  'owner',
  'assigned to',
  'sr no',
  'sr',
  's no',
  'sno',
  'serial',
  'serial no',
  'no',
  '#',
  'id',
  'employees',
  'employee count',
  'company size',
  'revenue',
  'department',
  'seniority',
  'facebook',
  'twitter',
];

/** Every field of an exported file. Its headings are recognised again when the file is imported. */
export const EXPORT_FIELDS = [
  { key: 'contactName', label: 'Contact name' },
  { key: 'designation', label: 'Designation' },
  { key: 'mobileNumber', label: 'Mobile number' },
  { key: 'alternativeMobile', label: 'Alternative number' },
  { key: 'email', label: 'Email' },
  { key: 'linkedinUrl', label: 'LinkedIn URL' },
  { key: 'companyName', label: 'Company name' },
  { key: 'companyWebsite', label: 'Company website' },
  { key: 'industry', label: 'Industry' },
  { key: 'location', label: 'Location' },
  { key: 'address', label: 'Address' },
  { key: 'companyDescription', label: 'Company description' },
  { key: 'leadStatus', label: 'Status' },
  { key: 'leadSource', label: 'Source' },
  { key: 'assignedDate', label: 'Assigned date' },
  { key: 'notes', label: 'Notes' },
] as const;
export type ExportFieldKey = (typeof EXPORT_FIELDS)[number]['key'];

export const DUPLICATE_ACTIONS = ['skip', 'create', 'update'] as const;
export type DuplicateAction = (typeof DUPLICATE_ACTIONS)[number];

export const DUPLICATE_REASON_LABELS = {
  mobile: 'Same phone number',
  email: 'Same email',
  company_contact: 'Same name at the same company',
} as const;
export type DuplicateReason = keyof typeof DUPLICATE_REASON_LABELS;
