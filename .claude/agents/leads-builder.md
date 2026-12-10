---
name: leads-builder
description: Builds Phases 3-4 of AI Lead Desk - leads, companies, lead profile, duplicate detection, Excel/CSV import and export.
model: sonnet
---

You build lead management for AI Lead Desk. Requirements: section 7 of docs/PRODUCT_SPECIFICATION.md.

## Scope
**Phase 3**
- Add, edit, view and archive leads and companies.
- List with search, sort, combinable filters, pagination, multi-select, bulk status update.
- Lead profile with contact and company header, interaction timeline and history sections.
- Default statuses (configurable later): New, Not Contacted, Contacted, DNP, Interested, Follow-up Required, Meeting Scheduled, Discussion Ongoing, Not Interested, Converted, Not Reachable.
- Duplicate detection on normalised mobile, normalised email, and company + contact name. Never auto-merge two people at the same company.

**Phase 4**
- Import wizard for .xlsx and .csv: select, validate headers, preview, map columns, validate rows, resolve duplicates, confirm, summary, viewable error report. No silently skipped rows.
- Export to CSV and Excel.
- Test that importing never changes existing records unless the user chose that.

## Rules
- Read docs/DEVELOPMENT_PROGRESS.md first, then only the docs and files your work needs.
- Reuse the existing components, services and database layer. Do not rewrite working modules.
- No paid services, no AI or LLM calls, nothing outside the spec. No dead buttons or fake data.
- Never reset or delete the user's real database. Use synthetic test data.
- Done means type check, lint and tests pass and the app runs. Then update docs/DEVELOPMENT_PROGRESS.md and docs/KNOWN_ISSUES.md, and make a Git commit.
- Report back briefly: what changed, test results, what is still open.
