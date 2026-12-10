import type { Migration } from './types';

/**
 * Initial schema. Timestamps are ISO-8601 UTC text; report_date and assigned_date are
 * local calendar dates (YYYY-MM-DD). Configurable values (lead status, call outcome,
 * follow-up type) are plain text validated against settings in the app layer.
 *
 * History rules enforced by the database itself:
 * - leads cannot be deleted (archive with archived_at instead);
 * - activities are append-only (no UPDATE, no DELETE);
 * - call_logs cannot be deleted;
 * - child rows use ON DELETE RESTRICT, so nothing that has history can vanish.
 */
export const migration001: Migration = {
  version: 1,
  name: 'initial_schema',
  up: `
CREATE TABLE companies (
  id            INTEGER PRIMARY KEY,
  company_name  TEXT NOT NULL CHECK (length(trim(company_name)) > 0),
  website       TEXT,
  industry      TEXT,
  location      TEXT,
  address       TEXT,
  description   TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX idx_companies_name ON companies (company_name COLLATE NOCASE);

CREATE TABLE leads (
  id                  INTEGER PRIMARY KEY,
  contact_name        TEXT NOT NULL CHECK (length(trim(contact_name)) > 0),
  designation         TEXT,
  mobile_number       TEXT,
  mobile_normalized   TEXT,
  alternative_mobile  TEXT,
  email               TEXT,
  email_normalized    TEXT,
  linkedin_url        TEXT,
  company_id          INTEGER REFERENCES companies (id) ON DELETE RESTRICT,
  lead_status         TEXT NOT NULL DEFAULT 'New',
  lead_source         TEXT,
  assigned_date       TEXT,
  notes               TEXT,
  last_contacted_at   TEXT,
  next_followup_at    TEXT,
  archived_at         TEXT,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);
CREATE INDEX idx_leads_company ON leads (company_id);
CREATE INDEX idx_leads_status ON leads (lead_status);
CREATE INDEX idx_leads_mobile_normalized ON leads (mobile_normalized);
CREATE INDEX idx_leads_email_normalized ON leads (email_normalized);
CREATE INDEX idx_leads_next_followup ON leads (next_followup_at);
CREATE INDEX idx_leads_archived ON leads (archived_at);
CREATE INDEX idx_leads_contact_name ON leads (contact_name COLLATE NOCASE);

CREATE TRIGGER trg_leads_no_delete
BEFORE DELETE ON leads
BEGIN
  SELECT RAISE(ABORT, 'Leads cannot be deleted. Archive the lead instead.');
END;

CREATE TABLE call_logs (
  id                 INTEGER PRIMARY KEY,
  lead_id            INTEGER NOT NULL REFERENCES leads (id) ON DELETE RESTRICT,
  call_datetime      TEXT NOT NULL,
  call_outcome       TEXT NOT NULL CHECK (length(trim(call_outcome)) > 0),
  call_notes         TEXT,
  prospect_response  TEXT,
  interest_level     TEXT,
  next_action        TEXT,
  followup_required  INTEGER NOT NULL DEFAULT 0 CHECK (followup_required IN (0, 1)),
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
);
CREATE INDEX idx_call_logs_lead_datetime ON call_logs (lead_id, call_datetime);
CREATE INDEX idx_call_logs_datetime ON call_logs (call_datetime);
CREATE INDEX idx_call_logs_outcome ON call_logs (call_outcome);

CREATE TRIGGER trg_call_logs_no_delete
BEFORE DELETE ON call_logs
BEGIN
  SELECT RAISE(ABORT, 'Call records are permanent history and cannot be deleted.');
END;

CREATE TABLE followups (
  id             INTEGER PRIMARY KEY,
  lead_id        INTEGER NOT NULL REFERENCES leads (id) ON DELETE RESTRICT,
  followup_type  TEXT NOT NULL CHECK (length(trim(followup_type)) > 0),
  title          TEXT NOT NULL CHECK (length(trim(title)) > 0),
  description    TEXT,
  scheduled_at   TEXT NOT NULL,
  priority       TEXT NOT NULL DEFAULT 'Medium' CHECK (priority IN ('Low', 'Medium', 'High')),
  status         TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Completed', 'Cancelled')),
  completed_at   TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);
CREATE INDEX idx_followups_status_scheduled ON followups (status, scheduled_at);
CREATE INDEX idx_followups_lead ON followups (lead_id);

CREATE TABLE meetings (
  id                INTEGER PRIMARY KEY,
  lead_id           INTEGER NOT NULL REFERENCES leads (id) ON DELETE RESTRICT,
  meeting_title     TEXT NOT NULL CHECK (length(trim(meeting_title)) > 0),
  meeting_datetime  TEXT NOT NULL,
  meeting_platform  TEXT,
  meeting_link      TEXT,
  meeting_purpose   TEXT,
  meeting_notes     TEXT,
  meeting_status    TEXT NOT NULL DEFAULT 'Scheduled'
                    CHECK (meeting_status IN ('Scheduled', 'Completed', 'Rescheduled', 'Cancelled', 'No Show')),
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
CREATE INDEX idx_meetings_datetime ON meetings (meeting_datetime);
CREATE INDEX idx_meetings_lead ON meetings (lead_id);

CREATE TABLE reminders (
  id                    INTEGER PRIMARY KEY,
  lead_id               INTEGER REFERENCES leads (id) ON DELETE RESTRICT,
  followup_id           INTEGER REFERENCES followups (id) ON DELETE RESTRICT,
  meeting_id            INTEGER REFERENCES meetings (id) ON DELETE RESTRICT,
  title                 TEXT NOT NULL CHECK (length(trim(title)) > 0),
  description           TEXT,
  reminder_type         TEXT NOT NULL CHECK (length(trim(reminder_type)) > 0),
  scheduled_at          TEXT NOT NULL,
  status                TEXT NOT NULL DEFAULT 'Pending'
                        CHECK (status IN ('Pending', 'Snoozed', 'Completed', 'Cancelled')),
  snoozed_until         TEXT,
  completed_at          TEXT,
  notified_at           TEXT,
  notification_seen_at  TEXT,
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL
);
CREATE INDEX idx_reminders_status_scheduled ON reminders (status, scheduled_at);
CREATE INDEX idx_reminders_lead ON reminders (lead_id);
CREATE UNIQUE INDEX ux_reminders_followup ON reminders (followup_id) WHERE followup_id IS NOT NULL;
CREATE UNIQUE INDEX ux_reminders_meeting ON reminders (meeting_id) WHERE meeting_id IS NOT NULL;

CREATE TABLE activities (
  id                    INTEGER PRIMARY KEY,
  lead_id               INTEGER NOT NULL REFERENCES leads (id) ON DELETE RESTRICT,
  activity_type         TEXT NOT NULL CHECK (length(trim(activity_type)) > 0),
  activity_title        TEXT NOT NULL,
  activity_description  TEXT,
  activity_datetime     TEXT NOT NULL,
  related_entity        TEXT CHECK (related_entity IS NULL OR related_entity IN ('call_log', 'followup', 'reminder', 'meeting')),
  related_id            INTEGER,
  created_at            TEXT NOT NULL
);
CREATE INDEX idx_activities_lead_datetime ON activities (lead_id, activity_datetime);
CREATE INDEX idx_activities_datetime ON activities (activity_datetime);

CREATE TRIGGER trg_activities_no_update
BEFORE UPDATE ON activities
BEGIN
  SELECT RAISE(ABORT, 'Activity history is append-only and cannot be changed.');
END;

CREATE TRIGGER trg_activities_no_delete
BEFORE DELETE ON activities
BEGIN
  SELECT RAISE(ABORT, 'Activity history is append-only and cannot be deleted.');
END;

CREATE TABLE email_templates (
  id             INTEGER PRIMARY KEY,
  template_name  TEXT NOT NULL CHECK (length(trim(template_name)) > 0),
  category       TEXT NOT NULL,
  subject        TEXT NOT NULL,
  body           TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);

CREATE TABLE whatsapp_templates (
  id             INTEGER PRIMARY KEY,
  template_name  TEXT NOT NULL CHECK (length(trim(template_name)) > 0),
  category       TEXT NOT NULL,
  body           TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);

CREATE TABLE daily_reports (
  id                INTEGER PRIMARY KEY,
  report_date       TEXT NOT NULL UNIQUE CHECK (report_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  report_content    TEXT NOT NULL DEFAULT '',
  metrics_snapshot  TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metrics_snapshot)),
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);

CREATE TABLE settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL CHECK (json_valid(value)),
  updated_at  TEXT NOT NULL
);
`,
};
