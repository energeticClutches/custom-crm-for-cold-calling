import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  companyOptions,
  createCompany,
  getCompanyDetail,
  listCompanies,
  setCompanyArchived,
  updateCompany,
} from '../../electron/services/companies.service';
import {
  createLead,
  getFilterOptions,
  getLeadDetail,
  listLeads,
  setLeadArchived,
  setLeadStatus,
  updateLead,
} from '../../electron/services/leads.service';
import { setSetting } from '../../database/repositories/settings.repository';
import type { LeadFilter, LeadListQuery } from '../../shared/schemas/lead';
import { leadInput } from '../helpers/lead-input';
import { createTestDatabase, type TestDatabase } from '../helpers/test-db';

let t: TestDatabase;
beforeEach(() => {
  t = createTestDatabase();
});
afterEach(() => t.cleanup());

function add(input: ReturnType<typeof leadInput>, allowDuplicate = false): number {
  const result = createLead(t.db, input, { allowDuplicate });
  if (result.status !== 'saved') throw new Error('Unexpected duplicate');
  return result.id;
}

const noFilter: LeadFilter = {
  search: '',
  status: '',
  source: '',
  industry: '',
  assignedFrom: '',
  assignedTo: '',
  show: 'active',
};
const list = (filter: Partial<LeadFilter> = {}, query: Partial<Omit<LeadListQuery, 'filter'>> = {}) =>
  listLeads(t.db, {
    filter: { ...noFilter, ...filter },
    sort: { key: 'contactName', direction: 'asc' },
    page: 1,
    pageSize: 25,
    ...query,
  });
const names = (filter: Partial<LeadFilter> = {}, query: Partial<Omit<LeadListQuery, 'filter'>> = {}) =>
  list(filter, query).items.map((l) => l.contactName);
const count = (table: string) => (t.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

describe('creating and editing leads', () => {
  it('saves every field, the company and a history entry', () => {
    const id = add(
      leadInput({
        designation: 'Purchase Head',
        mobileNumber: '+91 90000 00001',
        alternativeMobile: '9000000002',
        email: 'Asha@Example.com',
        linkedinUrl: 'linkedin.com/in/example',
        leadStatus: 'Contacted',
        leadSource: 'Referral',
        assignedDate: '2026-12-01',
        notes: 'Prefers mornings',
        company: { name: 'Example Industries', website: 'www.example.com', industry: 'Steel', location: 'Pune', address: '1 Road', description: 'Maker' },
      }),
    );
    const detail = getLeadDetail(t.db, id);
    expect(detail.lead).toMatchObject({
      contactName: 'Asha Verma',
      email: 'Asha@Example.com',
      leadStatus: 'Contacted',
      assignedDate: '2026-12-01',
    });
    expect(detail.company).toMatchObject({ name: 'Example Industries', industry: 'Steel', location: 'Pune' });
    expect(detail.activities.map((a) => a.title)).toEqual(['Lead added']);
    expect(t.db.prepare('SELECT mobile_normalized, email_normalized FROM leads').get()).toEqual({
      mobile_normalized: '9000000001',
      email_normalized: 'asha@example.com',
    });
  });

  it('warns about a duplicate and saves it only when told to, without touching the first', () => {
    const first = add(leadInput({ mobileNumber: '9000000001' }));
    const before = getLeadDetail(t.db, first);
    const second = leadInput({ contactName: 'Someone Else', mobileNumber: '+91 90000 00001' });

    const warned = createLead(t.db, second, { allowDuplicate: false });
    expect(warned).toMatchObject({ status: 'duplicates', matches: [{ leadId: first, reasons: ['mobile'], sameName: false }] });
    expect(count('leads')).toBe(1);

    expect(createLead(t.db, second, { allowDuplicate: true }).status).toBe('saved');
    expect(count('leads')).toBe(2);
    expect(getLeadDetail(t.db, first)).toEqual(before);
  });

  it('keeps two people at one company as two leads sharing the company', () => {
    add(leadInput({ company: { name: 'Example Industries' } }));
    add(leadInput({ contactName: 'Rohan Mehta', company: { name: 'example industries' } }));
    expect(count('leads')).toBe(2);
    expect(count('companies')).toBe(1);
  });

  it('only fills blank company details when a company is named, and saves edits when it was picked', () => {
    const id = add(leadInput({ company: { name: 'Example Industries', industry: 'Steel' } }));
    add(leadInput({ contactName: 'Second', company: { name: 'Example Industries', industry: 'Changed', location: 'Pune' } }));
    const company = getLeadDetail(t.db, id).company!;
    expect(company).toMatchObject({ industry: 'Steel', location: 'Pune' });

    updateLead(t.db, id, leadInput({ company: { id: company.id, name: 'Example Industries', industry: 'Alloys' } }), {
      allowDuplicate: false,
    });
    expect(getLeadDetail(t.db, id).company).toMatchObject({ id: company.id, industry: 'Alloys', location: '' });
  });

  it('does not rename a company when someone new is added with its name typed differently', () => {
    const id = add(leadInput({ company: { name: 'Example Industries' } }));
    const company = getLeadDetail(t.db, id).company!;
    const second = add(leadInput({ contactName: 'Second', company: { id: company.id, name: 'example industries' } }));
    expect(getLeadDetail(t.db, second).company).toMatchObject({ id: company.id, name: 'Example Industries' });

    const other = add(leadInput({ contactName: 'Third' }));
    updateLead(t.db, other, leadInput({ contactName: 'Third', company: { id: company.id, name: 'EXAMPLE INDUSTRIES' } }), {
      allowDuplicate: false,
    });
    expect(getLeadDetail(t.db, other).company?.name).toBe('Example Industries');
  });

  it('lets a lead already at a company correct how its name is written', () => {
    const id = add(leadInput({ company: { name: 'example industries' } }));
    const company = getLeadDetail(t.db, id).company!;
    updateLead(t.db, id, leadInput({ company: { id: company.id, name: 'Example Industries' } }), { allowDuplicate: false });
    expect(getLeadDetail(t.db, id).company).toMatchObject({ id: company.id, name: 'Example Industries' });
  });

  it('moves a lead to another company without renaming the old one', () => {
    const id = add(leadInput({ company: { name: 'Old Co' } }));
    const old = getLeadDetail(t.db, id).company!;
    updateLead(t.db, id, leadInput({ company: { id: old.id, name: 'New Co' } }), { allowDuplicate: false });
    expect(getLeadDetail(t.db, id).company?.name).toBe('New Co');
    expect(getCompanyDetail(t.db, old.id).company.name).toBe('Old Co');
  });

  it('records a status change made in the edit form', () => {
    const id = add(leadInput());
    updateLead(t.db, id, leadInput({ leadStatus: 'Interested' }), { allowDuplicate: false });
    expect(getLeadDetail(t.db, id).activities[0]).toMatchObject({ title: 'Status changed to Interested', description: 'Was: New' });
  });

  it('does not warn about duplicates when only unrelated fields are edited', () => {
    const a = add(leadInput({ mobileNumber: '9000000001' }));
    add(leadInput({ contactName: 'Shares Number', mobileNumber: '9000000001' }), true);
    const edited = updateLead(t.db, a, leadInput({ mobileNumber: '9000000001', notes: 'x' }), { allowDuplicate: false });
    expect(edited.status).toBe('saved');
  });

  it('warns when an edit makes a lead match another one', () => {
    add(leadInput({ email: 'taken@example.com' }));
    const id = add(leadInput({ contactName: 'Other' }));
    const result = updateLead(t.db, id, leadInput({ contactName: 'Other', email: 'taken@example.com' }), { allowDuplicate: false });
    expect(result.status).toBe('duplicates');
    expect(getLeadDetail(t.db, id).lead.email).toBe('');
  });

  it('rejects unknown statuses and missing leads, saving nothing', () => {
    expect(() => createLead(t.db, leadInput({ leadStatus: 'Bogus' }), { allowDuplicate: false })).toThrow(/not one of/);
    expect(count('leads')).toBe(0);
    expect(() => getLeadDetail(t.db, 999)).toThrow(/could not be found/);
    expect(() => updateLead(t.db, 999, leadInput(), { allowDuplicate: false })).toThrow(/could not be found/);
  });

  it('lets a lead keep a status that was later removed from settings', () => {
    const id = add(leadInput({ leadStatus: 'DNP' }));
    setSetting(t.db, 'lead_statuses', ['New']);
    expect(updateLead(t.db, id, leadInput({ leadStatus: 'DNP', notes: 'x' }), { allowDuplicate: false }).status).toBe('saved');
    expect(getFilterOptions(t.db).statuses).toEqual(['New', 'DNP']);
  });
});

describe('status updates and archiving', () => {
  it('updates many leads, recording each change once', () => {
    const a = add(leadInput({ contactName: 'A' }));
    const b = add(leadInput({ contactName: 'B', leadStatus: 'Contacted' }));
    add(leadInput({ contactName: 'C' }));
    expect(setLeadStatus(t.db, [a, b, a], 'Contacted')).toEqual({ updated: 1, unchanged: 1 });
    expect(names({ status: 'Contacted' })).toEqual(['A', 'B']);
    expect(names({ status: 'New' })).toEqual(['C']);
    expect(getLeadDetail(t.db, a).activities).toHaveLength(2);
    expect(getLeadDetail(t.db, b).activities).toHaveLength(1);
  });

  it('changes nothing if any lead in a bulk update is missing or the status is unknown', () => {
    const a = add(leadInput({ contactName: 'A' }));
    expect(() => setLeadStatus(t.db, [a, 999], 'Contacted')).toThrow();
    expect(() => setLeadStatus(t.db, [a], 'Bogus')).toThrow();
    expect(getLeadDetail(t.db, a).lead.leadStatus).toBe('New');
  });

  it('hides archived leads from the active list and restores them', () => {
    const id = add(leadInput());
    setLeadArchived(t.db, id, true);
    expect(names()).toEqual([]);
    expect(names({ show: 'archived' })).toEqual(['Asha Verma']);
    expect(names({ show: 'all' })).toEqual(['Asha Verma']);
    setLeadArchived(t.db, id, false);
    expect(names()).toEqual(['Asha Verma']);
    expect(getLeadDetail(t.db, id).activities.map((a) => a.title)).toEqual(['Lead restored', 'Lead archived', 'Lead added']);
  });
});

describe('listing leads', () => {
  beforeEach(() => {
    add(leadInput({ contactName: 'Asha Verma', designation: 'Buyer', mobileNumber: '+91 90000 00001', leadStatus: 'Interested', leadSource: 'Referral', assignedDate: '2026-12-01', company: { name: 'Zenith Steel', industry: 'Steel' } }));
    add(leadInput({ contactName: 'bharat Rao', email: 'bharat@example.com', leadStatus: 'New', leadSource: 'Website', assignedDate: '2026-12-05', company: { name: 'Apex Foods', industry: 'Food' } }));
    add(leadInput({ contactName: 'Chitra 100% Nair', leadStatus: 'Interested', assignedDate: '2026-12-09' }));
  });

  it('searches names, companies, emails and phone numbers in any format', () => {
    expect(names({ search: 'asha' })).toEqual(['Asha Verma']);
    expect(names({ search: 'apex' })).toEqual(['bharat Rao']);
    expect(names({ search: 'bharat@' })).toEqual(['bharat Rao']);
    expect(names({ search: '09000000001' })).toEqual(['Asha Verma']);
    expect(names({ search: '90000-00001' })).toEqual(['Asha Verma']);
  });

  it('treats search text literally', () => {
    expect(names({ search: '100%' })).toEqual(['Chitra 100% Nair']);
    expect(names({ search: '%' })).toEqual(['Chitra 100% Nair']);
    expect(names({ search: '_' })).toEqual([]);
    expect(names({ search: "'; DROP TABLE leads; --" })).toEqual([]);
  });

  it('combines filters', () => {
    expect(names({ status: 'Interested' })).toEqual(['Asha Verma', 'Chitra 100% Nair']);
    expect(names({ status: 'Interested', industry: 'steel' })).toEqual(['Asha Verma']);
    expect(names({ status: 'Interested', source: 'Website' })).toEqual([]);
    expect(names({ assignedFrom: '2026-12-02', assignedTo: '2026-12-09' })).toEqual(['bharat Rao', 'Chitra 100% Nair']);
    expect(names({ assignedFrom: '2026-12-02', status: 'Interested', search: 'nair' })).toEqual(['Chitra 100% Nair']);
  });

  it('sorts both ways, ignoring case, with blanks last', () => {
    expect(names({}, { sort: { key: 'contactName', direction: 'desc' } })).toEqual(['Chitra 100% Nair', 'bharat Rao', 'Asha Verma']);
    expect(names({}, { sort: { key: 'companyName', direction: 'asc' } })).toEqual(['bharat Rao', 'Asha Verma', 'Chitra 100% Nair']);
    expect(names({}, { sort: { key: 'companyName', direction: 'desc' } })).toEqual(['Asha Verma', 'bharat Rao', 'Chitra 100% Nair']);
  });

  it('pages through results and clamps a page that no longer exists', () => {
    expect(list({}, { pageSize: 2 })).toMatchObject({ total: 3, page: 1 });
    expect(names({}, { pageSize: 2, page: 2 })).toEqual(['Chitra 100% Nair']);
    expect(list({}, { pageSize: 2, page: 9 }).page).toBe(2);
    expect(list({ search: 'nobody' }, { page: 3 })).toMatchObject({ total: 0, page: 1, items: [] });
  });

  it('offers the industries in use as filter choices', () => {
    expect(getFilterOptions(t.db).industries).toEqual(['Food', 'Steel']);
  });
});

describe('companies', () => {
  const company = (name: string) => ({ name, website: '', industry: '', location: '', address: '', description: '' });

  it('can be added, edited and listed with their lead counts', () => {
    const { id } = createCompany(t.db, company('Example Industries'));
    updateCompany(t.db, id, { ...company('Example Industries Ltd'), location: 'Pune' });
    add(leadInput({ company: { id, name: 'Example Industries Ltd', location: 'Pune' } }));
    const page = listCompanies(t.db, { search: 'pune', show: 'active', page: 1, pageSize: 25 });
    expect(page.items).toMatchObject([{ name: 'Example Industries Ltd', activeLeads: 1 }]);
    expect(getCompanyDetail(t.db, id).leads.map((l) => l.contactName)).toEqual(['Asha Verma']);
  });

  it('cannot share a name', () => {
    createCompany(t.db, company('Example Industries'));
    const other = createCompany(t.db, company('Other'));
    expect(() => createCompany(t.db, company('EXAMPLE industries.'))).toThrow(/already exists/);
    expect(() => updateCompany(t.db, other.id, company('Example Industries'))).toThrow(/already exists/);
  });

  it('can be archived only once they have no active leads', () => {
    const lead = add(leadInput({ company: { name: 'Example Industries' } }));
    const id = getLeadDetail(t.db, lead).company!.id;
    expect(() => setCompanyArchived(t.db, id, true)).toThrow(/1 active lead/);
    setLeadArchived(t.db, lead, true);
    setCompanyArchived(t.db, id, true);
    expect(companyOptions(t.db)).toEqual([]);
    expect(listCompanies(t.db, { search: '', show: 'archived', page: 1, pageSize: 25 }).total).toBe(1);
    expect(getLeadDetail(t.db, lead).company?.archived).toBe(true);
    setCompanyArchived(t.db, id, false);
    expect(companyOptions(t.db)).toHaveLength(1);
  });
});
