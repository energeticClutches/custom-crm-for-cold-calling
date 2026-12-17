# Database Schema

> **Schema version 6.** Migrations: `001_initial_schema` (Phase 2), `002_company_archive` (Phase 3), `003_call_logs_permanent` (Phase 5), `004_reminder_delivery` (Phase 6) `005_import_batches` (V1.1) and `006_maintenance_deletes` (V1.1). The source of truth is [database/migrations](../database/migrations); this file summarises it.

## Conventions

- Engine: SQLite 3.54 via better-sqlite3 13.2. Every connection (`database/db.ts`) sets `journal_mode = WAL`, `synchronous = NORMAL`, `foreign_keys = ON` (verified, startup fails otherwise), `recursive_triggers = ON` (so `INSERT OR REPLACE` cannot bypass the delete triggers below) and `busy_timeout = 5000`.
- Primary keys: `INTEGER PRIMARY KEY`.
- Timestamps (`*_at`, `*_datetime`): ISO-8601 UTC text, e.g. `2026-12-10T18:00:00.000Z`. Shown in local time in the UI.
- Calendar dates (`assigned_date`, `report_date`): local `YYYY-MM-DD`.
- Booleans: `INTEGER` 0/1 with a CHECK.
- Configurable values (lead status, lead source, call outcome, follow-up type, reminder type, activity type, template category) are plain text validated in the app against settings or `shared/constants/domain.ts`, so custom values need no schema change.
- Fixed values from the spec have CHECK constraints: follow-up `priority` and `status`, reminder `status`, meeting `meeting_status`.
- All queries are parameterised (`db.prepare(...).run(?)`). Multi-statement changes use `db.transaction()`.
- Location: `<data folder>\ai-lead-desk.db`. The data folder is `%APPDATA%\AI Lead Desk` for the installed app, `%APPDATA%\AI Lead Desk Dev` for development runs, or `AI_LEAD_DESK_DATA_DIR` when set. Tests use temporary databases only.

## Migrations

- Files: `database/migrations/NNN_name.ts`, listed in order in `database/migrations/index.ts`. Never edit or reorder an applied migration; add a new one.
- Runner: `database/migrate.ts`. Applied versions are recorded in `schema_migrations (version, name, applied_at)`. Each migration and its record run in one transaction, so a failure leaves the database unchanged.
- Before applying migrations to a database that already has a schema, a consistent copy is written with `VACUUM INTO` to `<data folder>\backups\pre-migration-v<N>-<timestamp>.db`.
- A database whose schema version is newer than the app knows is refused (`SchemaTooNewError`) instead of being touched.
- After migrating, `PRAGMA foreign_key_check` must return no rows.

## History protection (enforced by the database)

| Rule | How |
|---|---|
| Leads are never hard-deleted by normal use | Trigger `trg_leads_no_delete` aborts any `DELETE FROM leads` unless the maintenance flag is set (see below). Normally: archive with `archived_at` (`database/repositories/leads.repository.ts`: `archiveLead`, `unarchiveLead`). |
| Every call attempt is a permanent record | Trigger `trg_call_logs_no_delete` (flag-guarded since migration 006) and `trg_call_logs_no_update` (migration 003, never lifted). Each attempt is a new row; a saved one cannot be changed, and cannot be deleted except by the delete and reset services. |
| Activity history is append-only | Trigger `trg_activities_no_update` (never lifted) and `trg_activities_no_delete` (flag-guarded since migration 006). |
| Nothing with history disappears | All child foreign keys use `ON DELETE RESTRICT` (a company with leads cannot be deleted, and so on). The delete and reset services remove children first, so no foreign key is ever bypassed. |
| One reminder per follow-up / meeting | Partial unique indexes `ux_reminders_followup`, `ux_reminders_meeting`, so editing or rescheduling updates the same reminder. |

### The maintenance flag (migration 006)

`maintenance_flag (id INTEGER PRIMARY KEY CHECK (id = 1), deleting INTEGER NOT NULL DEFAULT 0 CHECK (deleting IN (0, 1)))` holds exactly one row, `deleting = 0`. The three delete triggers (`trg_leads_no_delete`, `trg_call_logs_no_delete`, `trg_activities_no_delete`) carry `WHEN (SELECT deleting FROM maintenance_flag WHERE id = 1) IS NOT 1`, so they refuse the delete unless the flag is 1.

- Only `electron/services/deletion.service.ts` (delete selected leads, delete an upload's leads, delete all leads, reset the app) sets it. It sets it to 1 as the first statement of a transaction and back to 0 as the last, so the commit leaves it 0. A failure rolls the transaction back, which undoes the flag with everything else; a `finally` clears it again as a guard.
- Order of deletes inside the transaction: reminders, follow-ups, meetings, call_logs, activities, leads (then, for a reset only: companies, import_batches, daily_reports and the `import_batches` row in `sqlite_sequence`). Every deletion makes an automatic backup first (`<data folder>\backups\before-delete-*.db`, `before-delete-all-*.db`, `before-reset-*.db`) and does nothing if that fails.
- There is still no IPC channel that edits or deletes one call, activity, follow-up or reminder, and updating a saved call is refused even while the flag is set.
- A reset keeps `settings`, `email_templates`, `whatsapp_templates` and `schema_migrations`. Delete all leads additionally keeps `companies`, `import_batches` (their rows stay, with 0 leads left) and `daily_reports`.

## Tables

### companies
`id`, `company_name` (required, not blank), `website`, `industry`, `location`, `address`, `description`, `archived_at` (null = active, added by migration 002), `created_at`, `updated_at`. One company has many leads. Names are unique after normalisation (checked by the app, not the database).

### leads
`id`, `contact_name` (required, not blank), `designation`, `mobile_number`, `mobile_normalized`, `alternative_mobile`, `email`, `email_normalized`, `linkedin_url`, `company_id` -> companies (nullable), `lead_status` (default `New`), `lead_source`, `assigned_date`, `notes`, `last_contacted_at`, `next_followup_at`, `archived_at` (null = active), `created_at`, `updated_at`.
`mobile_normalized` (digits only, leading zeros removed, last 10 kept, at least 7) and `email_normalized` (lower case) are for duplicate detection (`shared/utils/normalize.ts`).

### import_batches
`id`, `file_name`, `imported_at`, `rows_read`, `leads_created`, `rows_merged`, `rows_skipped` (skipped plus failed rows); one row per import, added by migration 005. `leads.import_batch_id` -> import_batches (nullable, `ON DELETE SET NULL`, indexed) names the upload that created a lead; it is null for leads added by hand and for leads that existed before V1.1.

### call_logs
`id`, `lead_id` -> leads (required), `call_datetime`, `call_outcome` (required), `call_notes`, `prospect_response`, `interest_level`, `next_action`, `followup_required` (0/1), `created_at`, `updated_at`. Rows are never updated or deleted, so `updated_at` equals `created_at`. `interest_level` is `High`, `Medium`, `Low`, `None` or null.

### followups
`id`, `lead_id` -> leads (required), `followup_type` (required), `title` (required), `description`, `scheduled_at`, `priority` (`Low` / `Medium` / `High`, default `Medium`), `status` (`Pending` / `Completed` / `Cancelled`, default `Pending`), `completed_at`, `created_at`, `updated_at`.
Today / Tomorrow / Upcoming (after tomorrow) / Overdue (pending and past) are computed from `scheduled_at` against local day boundaries, not stored. `leads.next_followup_at` is kept equal to the lead's earliest pending `scheduled_at` by every follow-up change.

### meetings
`id`, `lead_id` -> leads (required), `meeting_title` (required), `meeting_datetime`, `meeting_platform`, `meeting_link`, `meeting_purpose`, `meeting_notes`, `meeting_status` (`Scheduled` / `Completed` / `Rescheduled` / `Cancelled` / `No Show`, default `Scheduled`), `created_at`, `updated_at`. Company and contact come from the linked lead.

### reminders
`id`, `lead_id` -> leads (nullable), `followup_id` -> followups (nullable, unique when set), `meeting_id` -> meetings (nullable, unique when set), `title` (required), `description`, `reminder_type` (required), `scheduled_at`, `status` (`Pending` / `Snoozed` / `Completed` / `Cancelled`, default `Pending`), `snoozed_until`, `completed_at`, `notified_at` (delivery recorded so a reminder alerts once), `notification_seen_at` (alert dismissed; never completes anything), `missed_at` (migration 004: became due while the app was closed), `created_at`, `updated_at`.
States are computed (`shared/utils/schedule.ts`): Completed and Cancelled are stored; otherwise the alert time is `snoozed_until` while Snoozed, else `scheduled_at`; before it the state is Upcoming (or Snoozed), after it Due, and Overdue from the next local day. Snoozing or rescheduling clears `notified_at`, `notification_seen_at` and `missed_at`, so the reminder alerts once more. Editing only the text keeps them. `meeting_id` was added to the original plan so meeting reminders follow the same one-reminder rule as follow-ups.

### activities
`id`, `lead_id` -> leads (required), `activity_type` (required; values in `ACTIVITY_TYPES`), `activity_title`, `activity_description`, `activity_datetime`, `related_entity` (`call_log` / `followup` / `reminder` / `meeting` or null), `related_id`, `created_at`. Append-only. `related_entity` / `related_id` were added so timeline entries can link to the record they describe.

### email_templates
`id`, `template_name` (required), `category`, `subject`, `body`, `created_at`, `updated_at`.

### whatsapp_templates
`id`, `template_name` (required), `category`, `body`, `created_at`, `updated_at`.

### daily_reports
`id`, `report_date` (unique, must look like `YYYY-MM-DD`), `report_content` (editable narrative, default empty), `metrics_snapshot` (valid JSON, default `{}`), `created_at`, `updated_at`.

### settings
`key` (primary key), `value` (valid JSON, CHECK `json_valid`), `updated_at`.
Defaults (`shared/constants/settings.ts`) are inserted with `INSERT OR IGNORE` on every start, so user changes are never overwritten and keys added by newer versions appear automatically. Each key has a Zod schema (`shared/schemas/settings.ts`); a stored value that fails validation is read as the default.

| Key | Default |
|---|---|
| date_format | `dd MMM yyyy` |
| time_format | `hh:mm a` |
| theme | `light` |
| notifications_enabled | `true` |
| notification_sound | `true` |
| lead_statuses | New, Not Contacted, Contacted, DNP, Interested, Follow-up Required, Meeting Scheduled, Discussion Ongoing, Not Interested, Converted, Not Reachable |
| lead_sources | Assigned, Referral, LinkedIn, Website, Event, Other |
| call_outcomes | Connected, DNP, Busy, Switched Off, Number Not Reachable, Wrong Number, Call Back Requested, Interested, Not Interested, Meeting Scheduled |
| followup_categories | Call, Email, WhatsApp, LinkedIn, Meeting, General task |
| reminder_default_snooze_minutes | `10` |
| reminder_lead_time_minutes | `0` |

### schema_migrations
`version` (primary key), `name`, `applied_at`.

## Indexes

companies(company_name NOCASE); leads(company_id), leads(lead_status), leads(mobile_normalized), leads(email_normalized), leads(next_followup_at), leads(archived_at), leads(contact_name NOCASE); call_logs(lead_id, call_datetime), call_logs(call_datetime), call_logs(call_outcome); followups(status, scheduled_at), followups(lead_id); meetings(meeting_datetime), meetings(lead_id); reminders(status, scheduled_at), reminders(status, notified_at), reminders(lead_id), unique reminders(followup_id) and reminders(meeting_id) where not null; activities(lead_id, activity_datetime), activities(activity_datetime).
