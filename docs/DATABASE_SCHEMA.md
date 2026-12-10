# Database Schema — planned

> **Not implemented.** This is the planned SQLite schema derived from the specification. Column types, constraints and indexes will be finalised in the Phase 2 migration and this file updated to match the real migration files.

## Conventions (planned)

- Engine: SQLite via better-sqlite3, WAL journal mode, `PRAGMA foreign_keys = ON`.
- Primary keys: `INTEGER PRIMARY KEY` (rowid).
- Timestamps: ISO-8601 UTC text (`2026-12-10T18:00:00.000Z`), converted to local time in the UI.
- Booleans: `INTEGER` 0/1.
- Configurable values (statuses, outcomes, categories) stored as text and validated against the settings lists, so custom values do not need schema changes.
- Schema changes only through numbered migrations in `database/migrations/`, tracked in a `schema_migrations` table. A backup is taken before any migration that alters existing data.
- Location: `%APPDATA%\AI Lead Desk\ai-lead-desk.db` (Electron `app.getPath('userData')`). Tests use a separate temporary database.

## Tables

### companies
id, company_name, website, industry, location, address, description, created_at, updated_at.
One company has many leads.

### leads
id, contact_name, designation, mobile_number, alternative_mobile, email, linkedin_url, company_id → companies, lead_status, lead_source, assigned_date, created_at, updated_at, last_contacted_at, next_followup_at, notes, archived_at (nullable).
Planned extra columns for duplicate detection: `mobile_normalized`, `email_normalized` (indexed).

### call_logs
id, lead_id → leads, call_datetime, call_outcome, call_notes, prospect_response, interest_level, next_action, followup_required, created_at, updated_at.
One row per attempt; rows are never overwritten.

### followups
id, lead_id → leads, followup_type, title, description, scheduled_at, priority, status, completed_at, created_at, updated_at.

### reminders
id, lead_id (nullable), followup_id (nullable, unique when set, so one follow-up has at most one reminder), title, description, reminder_type, scheduled_at, status, snoozed_until, completed_at, notification_seen_at, created_at, updated_at.
Planned addition: `notified_at` to record delivery and stop repeat alerts.

### meetings
id, lead_id → leads, meeting_title, meeting_datetime, meeting_platform, meeting_link, meeting_purpose, meeting_notes, meeting_status, created_at, updated_at.

### activities
id, lead_id → leads, activity_type (Call, Email, WhatsApp, LinkedIn, Meeting, Note, Status Change, Follow-up), activity_title, activity_description, activity_datetime, created_at.
Append-only history; never reconstructed from the current lead status.

### email_templates
id, template_name, category, subject, body, created_at, updated_at.

### whatsapp_templates
id, template_name, category, body, created_at, updated_at.

### daily_reports
id, report_date (unique, local `YYYY-MM-DD`), report_content, metrics_snapshot (JSON), created_at, updated_at.

### settings
key (primary key), value (JSON), updated_at. Holds date/time format, theme, notification preferences, lead statuses, call outcomes, follow-up categories and other preferences.

## Planned indexes

leads(company_id), leads(lead_status), leads(mobile_normalized), leads(email_normalized), leads(next_followup_at); call_logs(lead_id, call_datetime), call_logs(call_datetime); followups(status, scheduled_at); reminders(status, scheduled_at); meetings(meeting_datetime); activities(lead_id, activity_datetime), activities(activity_datetime).
