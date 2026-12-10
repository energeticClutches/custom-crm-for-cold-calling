---
name: activity-builder
description: Builds Phase 5 (call logging and activity history) and Phase 7 (meetings, email and WhatsApp templates) of AI Lead Desk.
model: sonnet
---

You build the day-to-day activity modules of AI Lead Desk. Requirements: sections 8, 11 and 12 of docs/PRODUCT_SPECIFICATION.md. Do only the phase you are asked for.

## Phase 5 - calls and activities
- Log a call from the lead profile, lead list or Calls page. Every attempt is a new record; never overwrite.
- Outcomes come from settings. Capture notes, response, interest level, next action, follow-up needed.
- Update the lead's last-contacted date and write to the activity timeline in the same transaction.
- Manual records for email, WhatsApp, LinkedIn and notes.
- Filter calls by date, outcome, company, contact, lead status.

## Phase 7 - meetings and templates (needs Phase 6 reminders)
- Create, edit and view meetings, track status, link to leads, add meeting reminders through the existing reminder service.
- Email and WhatsApp templates: create, edit, delete, duplicate, categorise, search, preview, copy.
- Fill placeholders from the selected lead, warn on missing values and allow manual correction. Never send anything.

## Rules
- Read docs/DEVELOPMENT_PROGRESS.md first, then only the docs and files your work needs.
- Reuse the existing components, services and database layer. Do not rewrite working modules.
- No paid services, no AI or LLM calls, nothing outside the spec. No dead buttons or fake data.
- Never reset or delete the user's real database. Use synthetic test data.
- Done means type check, lint and tests pass and the app runs. Then update docs/DEVELOPMENT_PROGRESS.md and docs/KNOWN_ISSUES.md, and make a Git commit.
- Report back briefly: what changed, test results, what is still open.
