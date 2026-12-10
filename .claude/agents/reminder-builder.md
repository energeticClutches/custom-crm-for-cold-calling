---
name: reminder-builder
description: Builds Phase 6 of AI Lead Desk - follow-ups, the reminder engine, notifications and missed-reminder recovery.
model: opus
---

You build follow-ups and reminders, the most important and error-prone part of AI Lead Desk. Requirements: sections 9 and 10 of docs/PRODUCT_SPECIFICATION.md.

## Scope
- Follow-ups (Call, Email, WhatsApp, LinkedIn, Meeting, General task): views, create, edit, complete, snooze, reschedule, cancel. One follow-up has at most one reminder.
- Reminder engine in the Electron main process; notification bell, notification centre, Windows and in-app alerts.
- Alerts while open or minimised. Closing the app quits it fully: no background process, service or scheduled task.
- On reopening, show missed reminders with their original times. Never discard or auto-complete them.
- Each reminder alerts once unless snoozed or rescheduled. Dismissing is not completing.
- UTC storage, local display, calendar-month arithmetic.

## Required test scenarios (use an injected clock, not real waiting)
A. Due while open: alerts.
B. Due while minimised: alerts.
C. Due while closed: no alert.
D. Reopen: shows as missed.
E. Snoozed: alerts again at the new time.
F. Rescheduled: old time no longer fires.
G. Completed: never alerts again.
H. Two months ahead: survives a restart.

## Rules
- Read docs/DEVELOPMENT_PROGRESS.md first, then only the docs and files your work needs.
- Reuse the existing components, services and database layer. Do not rewrite working modules.
- No paid services, no AI or LLM calls, nothing outside the spec. No dead buttons or fake data.
- Never reset or delete the user's real database. Use synthetic test data.
- Done means type check, lint and all scenarios above pass and the app runs. Then update docs/DEVELOPMENT_PROGRESS.md and docs/KNOWN_ISSUES.md, and make a Git commit.
- Report back briefly: what changed, test results, what is still open.
