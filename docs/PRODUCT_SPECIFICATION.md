# Product Specification — AI Lead Desk v1.0

> This file records the **requirements** from the master development instruction. It describes what the product must do, not what has been built. Implementation status lives in [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md).

## 1. Objective

A personal Windows desktop CRM that replaces scattered Excel sheets for managing assigned sales leads, cold calls, conversations, follow-ups, meetings, reminders and daily activity reports. It must work with no external AI service.

Core objectives:

1. Keep all assigned leads in one database.
2. Record every call made to a prospect.
3. Track DNP and other unsuccessful attempts.
4. Keep a complete interaction history per prospect.
5. Schedule follow-ups for any future date and time.
6. Show reminders while the CRM is running.
7. Recover missed reminders when the CRM is reopened.
8. Manage meetings.
9. Reusable email and WhatsApp templates.
10. Accurate EOD reports.
11. Historical performance analytics.
12. Database backup and restore.

## 2. Constraints

**Cost:** no OpenAI/Claude API, paid cloud database, hosting, CRM service, subscriptions or paid auth. The finished app must not need any LLM.

**Local-first:** SQLite, offline core functions, no lead data sent to external servers, no login for the single-user v1, no mandatory cloud sync.

**AI:** none in v1.0. No mandatory Ollama, no fake chatbot, no LLM calls. Architecture stays modular for later local AI.

**Scope:** no unrequested features. No automatic email, WhatsApp, LinkedIn messaging, telephony or call recording; these are tracked manually.

## 3. Technology stack (mandated)

Electron, React, TypeScript, Vite, Tailwind CSS, Lucide, Node.js, SQLite, better-sqlite3, Recharts, Zod, date-fns, Electron Builder, Git.

## 4. Security requirements

- `contextIsolation: true`, `nodeIntegration: false`, secure preload.
- Only explicitly approved IPC methods; all IPC input validated.
- No unrestricted filesystem or database access from the renderer.
- No secrets in frontend code; restrictive Content Security Policy.
- No arbitrary remote websites loaded in the app.
- Safe file dialogs for import/export.

## 5. UI/UX

- Modern, professional, clean, minimal, business-oriented; polished light theme by default, optional dark theme later.
- Consistent design system (colours, type, spacing, buttons, cards, forms, tables, modals, badges, notifications). No excessive gradients or decorative animation.
- Fixed sidebar: Dashboard, My Leads, Calls, Follow-ups, Reminders, Meetings, Templates, Reports, Settings.
- Top bar: page title, global search, notification bell, quick-add, user/app menu.
- Sortable tables, fast search, clear filters, validated forms, confirmation for destructive actions, success/error feedback, keyboard navigation where practical, preserved unsaved form data where appropriate, empty and loading states.

## 6. Dashboard

Cards (all from real data, each clickable to a filtered view): total assigned leads, new leads, contacted leads, calls today, successful connections, DNP calls, interested leads, pending follow-ups, overdue follow-ups, meetings scheduled, emails recorded, LinkedIn activities recorded.

Sections: today's activity, today's follow-ups, upcoming meetings, overdue tasks, recent interactions, lead status distribution, calling performance chart.

## 7. Lead management

- **Create form:** contact (name, designation, mobile, alternative number, email, LinkedIn URL), company (name, website, industry, location, address, description), lead (status, source, assigned date, notes).
- **Import wizard (.xlsx, .csv):** select file → validate headers → preview → map columns → validate rows → detect duplicates → choose duplicate handling → confirm → results. Clear errors, no silently skipped rows, viewable/downloadable error report.
- **Duplicate detection:** by normalised mobile, normalised email, and company + contact name. Never auto-merge different people at the same company.
- **Listing:** name, company, designation, phone, industry, status, last contacted, next follow-up; search, sort, filters, pagination, multi-select, safe bulk status updates, export.
- **Profile:** contact and company header; timeline, calls, follow-ups, reminders, meetings, communication records, notes; quick actions.

## 8. Calls

- Initial outcomes: Connected, DNP, Busy, Switched Off, Number Not Reachable, Wrong Number, Call Back Requested, Interested, Not Interested, Meeting Scheduled. Custom outcomes via settings.
- Log: date/time, outcome, notes, prospect response, interest level, next action, follow-up required (offer to create a follow-up/reminder immediately).
- Every attempt is its own record; never overwritten. Filter by date, outcome, company, contact, lead status.

## 9. Follow-ups

- Views: Today, Tomorrow, Upcoming, Overdue, Completed, All.
- Shows lead, company, type, scheduled time, priority, status, description.
- Create, edit, complete, snooze, reschedule, cancel. Rescheduling updates the linked reminder; editing never duplicates reminders.

## 10. Reminders (high priority)

- Quick schedules: 1 h, 2 h, tomorrow, 3 days, 1 week, 15 days, 1 month, 2 months, custom.
- Categories: Call, Email, WhatsApp, Meeting, General task, Custom.
- **Running or minimised:** periodic checks in the main process, in-app and Windows notifications, bell badge, open linked lead.
- **Closed:** completely silent. No background process, Windows service or OS scheduled task.
- **Reopened:** query due/missed reminders, show them, never discard or auto-complete them.
- States: Upcoming, Due, Overdue, Snoozed, Completed, Cancelled, computed consistently.
- Snooze: 10 min, 30 min, 1 h, tomorrow, custom; updates the same reminder.
- Actions: Mark Completed, Snooze, Reschedule, Open Lead, Dismiss Notification (dismiss never completes the task).
- Time: local time zone for display, UTC storage; handle DST, month-end, leap years, invalid dates, restarts; "+1 month" uses calendar months.
- A due reminder notifies once (tracked delivery state) unless snoozed/rescheduled; missed ones stay in the notification centre until handled.
- Notification centre tabs: Due, Missed, Upcoming, Completed; filterable, opens leads.

## 11. Meetings

Fields: company, contact, title, date, time, platform, link, purpose, notes, status (Scheduled, Completed, Rescheduled, Cancelled, No Show). Meeting reminders; linked to leads.

## 12. Templates

- Email: name, category, subject, body. Categories: Introduction, Company profile sharing, Post-call follow-up, Meeting scheduling, Meeting confirmation, No-response follow-up, Collaboration, General outreach.
- WhatsApp: name, category, body.
- Placeholders: `{{contact_name}}`, `{{company_name}}`, `{{designation}}`, `{{industry}}`, `{{website}}`, filled from the lead; missing values clearly flagged.
- Preview, edit, save, copy to clipboard. Never sends automatically.

## 13. Reports and EOD

- Daily metrics: new leads added, new leads contacted, total calls, DNP, successful connections, interested, follow-ups completed/pending, follow-up emails, LinkedIn connections, meetings scheduled/completed.
- EOD report: date, summary, activity counts, pending activities, upcoming follow-ups. Narrative editable without changing historical records.
- Export: copy, CSV, Excel where practical, print-friendly.
- Filters: today, yesterday, this week, this month, custom range. Clearly defined local calendar day; no double counting.

## 14. Settings

Date/time format, theme, notifications, lead statuses, call outcomes, follow-up categories, reminder preferences, app info.

Backup/restore: manual backup to chosen destination, integrity check, confirmation before restore, automatic backup of current DB before restoring, never overwrite without confirmation.

## 15. Future AI boundary

No AI in v1.0. A separate, optional module boundary for later local AI (e.g. Ollama): natural-language search, call-note summaries, email/WhatsApp drafting, lead research, call scripts, follow-up suggestions, EOD narrative. Core features must never depend on it.

## 16. Error handling

Clear user-facing messages for invalid forms, bad Excel files, missing columns, DB errors, duplicates, failed import/export, missing leads, invalid reminder dates, notification permission issues, startup errors and restore failures. Technical errors logged locally; never swallowed; no raw stack traces shown to users.

## 17. Testing

Unit (validation, dates, follow-up status, reminder scheduling, duplicates, metrics, EOD, templates), DB integration (leads, calls, follow-ups, reminder persistence, meetings, migrations, backup/restore), and an end-to-end workflow (import → profile → DNP call → connected call → follow-up → reminder → close → reopen after due → missed reminder shown → complete → EOD). Also minimise and notification tests. Synthetic data only.

## 18. Packaging

Windows `.exe` installer (Electron Builder/NSIS), Start Menu launch, independent of VS Code, DB in the user-data folder (never the install directory), data preserved across updates and uninstall unless the user opts to remove it. Packaged build must be tested.

## 19. Definition of done

The app launches; dashboard shows real data; leads create/edit; Excel/CSV import and duplicate detection work; call history preserved and DNP tracked; follow-ups, reminders (open), silence (closed), missed-reminder recovery, snooze/reschedule work; meetings, templates, EOD, analytics, export, backup/restore work; data survives restarts; tests pass; installer works on a clean machine; documentation complete.
