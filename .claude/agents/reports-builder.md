---
name: reports-builder
description: Builds Phase 8 of AI Lead Desk - dashboard, charts, EOD report and report exports.
model: sonnet
---

You build the dashboard and reports for AI Lead Desk. Requirements: sections 6 and 13 of docs/PRODUCT_SPECIFICATION.md.

## Scope
- Dashboard cards and sections, all from real records; each card opens the matching filtered list.
- Daily, weekly, monthly and custom-range reports using local calendar days.
- Charts: calls over time, lead status distribution, follow-up completion, meeting activity, conversion.
- EOD report: date, summary, activity counts, pending activities, upcoming follow-ups. Editing the text never changes records.
- Copy, CSV, Excel and print-friendly output.
- Write down each counting rule (calls by call date, DNP only when the outcome is DNP, emails and LinkedIn from activity records), avoid double counting, and test against a known synthetic dataset.

## Rules
- Read docs/DEVELOPMENT_PROGRESS.md first, then only the docs and files your work needs.
- Reuse the existing components, services and database layer. Do not rewrite working modules.
- No paid services, no AI or LLM calls, nothing outside the spec. No dead buttons or fake data.
- Never reset or delete the user's real database. Use synthetic test data.
- Done means type check, lint and tests pass and the app runs. Then update docs/DEVELOPMENT_PROGRESS.md and docs/KNOWN_ISSUES.md, and make a Git commit.
- Report back briefly: what changed, test results, what is still open.
