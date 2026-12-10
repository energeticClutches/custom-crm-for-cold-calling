import type { LeadValues, LeadWithCompanyRow } from '../../database/repositories/leads.repository';
import type { LeadInput } from '../../shared/schemas/lead';
import type { DuplicateMatch, Lead, LeadListItem } from '../../shared/types/leads';
import { normalizeEmail, normalizePhone } from '../../shared/utils/normalize';
import type { DuplicateHit, DuplicateKeys } from './duplicates';

/** Conversions between database rows and the shapes used by forms and the UI. */

export function toListItem(row: LeadWithCompanyRow): LeadListItem {
  return {
    id: row.id,
    contactName: row.contact_name,
    designation: row.designation ?? '',
    mobileNumber: row.mobile_number ?? '',
    email: row.email ?? '',
    companyId: row.company_id,
    companyName: row.company_name ?? '',
    industry: row.company_industry ?? '',
    leadStatus: row.lead_status,
    lastContactedAt: row.last_contacted_at,
    nextFollowupAt: row.next_followup_at,
    archived: row.archived_at !== null,
  };
}

export function toLead(row: LeadWithCompanyRow): Lead {
  return {
    id: row.id,
    contactName: row.contact_name,
    designation: row.designation ?? '',
    mobileNumber: row.mobile_number ?? '',
    alternativeMobile: row.alternative_mobile ?? '',
    email: row.email ?? '',
    linkedinUrl: row.linkedin_url ?? '',
    leadStatus: row.lead_status,
    leadSource: row.lead_source ?? '',
    assignedDate: row.assigned_date ?? '',
    notes: row.notes ?? '',
    lastContactedAt: row.last_contacted_at,
    nextFollowupAt: row.next_followup_at,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toLeadValues(input: LeadInput, companyId: number | null): LeadValues {
  return {
    contact_name: input.contactName,
    designation: input.designation || null,
    mobile_number: input.mobileNumber || null,
    mobile_normalized: normalizePhone(input.mobileNumber),
    alternative_mobile: input.alternativeMobile || null,
    email: input.email || null,
    email_normalized: normalizeEmail(input.email),
    linkedin_url: input.linkedinUrl || null,
    company_id: companyId,
    lead_status: input.leadStatus,
    lead_source: input.leadSource || null,
    assigned_date: input.assignedDate || null,
    notes: input.notes || null,
  };
}

export function keysOfRow(row: LeadWithCompanyRow): DuplicateKeys {
  return {
    contactName: row.contact_name,
    companyName: row.company_name ?? '',
    mobileNumber: row.mobile_number ?? '',
    alternativeMobile: row.alternative_mobile ?? '',
    email: row.email ?? '',
  };
}

export function keysOfInput(input: LeadInput): DuplicateKeys {
  return {
    contactName: input.contactName,
    companyName: input.company.name,
    mobileNumber: input.mobileNumber,
    alternativeMobile: input.alternativeMobile,
    email: input.email,
  };
}

export function toDuplicateMatch(hit: DuplicateHit<LeadWithCompanyRow>): DuplicateMatch {
  const row = hit.ref;
  return {
    leadId: row.id,
    contactName: row.contact_name,
    companyName: row.company_name ?? '',
    designation: row.designation ?? '',
    mobileNumber: row.mobile_number ?? '',
    email: row.email ?? '',
    archived: row.archived_at !== null,
    reasons: hit.reasons,
    sameName: hit.sameName,
  };
}
