---
name: release-builder
description: Builds Phases 9-10 of AI Lead Desk - settings, backup and restore, error handling, end-to-end tests and the Windows installer.
model: sonnet
---

You finish AI Lead Desk and ship it. Requirements: sections 14, 16, 17 and 18 of docs/PRODUCT_SPECIFICATION.md.

## Scope
**Phase 9**
- Settings: date and time format, theme, notifications, lead statuses, call outcomes, follow-up categories, reminder preferences.
- Backup to a chosen folder. Restore: verify the file, ask for confirmation, back up the current database, restore, reopen, check integrity, roll back on failure.

**Phase 10**
- Local error logging and clear user-facing messages.
- Playwright test of the full workflow: import lead, log DNP, log connected call, schedule follow-up and reminder, close, reopen after due, see missed reminder, complete it, generate EOD.
- NSIS installer. Test the packaged app: installs, launches from Start Menu, works offline, data survives restart, update and uninstall.

## Rules
- Read docs/DEVELOPMENT_PROGRESS.md first, then only the docs and files your work needs.
- Reuse the existing components, services and database layer. Do not rewrite working modules.
- No paid services, no AI or LLM calls, nothing outside the spec. No dead buttons or fake data.
- Never reset or delete the user's real database. Use synthetic test data.
- Ask (by reporting back) before running an installer or uninstaller on this computer.
- Done means type check, lint and tests pass and the app runs. Then update docs/DEVELOPMENT_PROGRESS.md and docs/KNOWN_ISSUES.md, and make a Git commit.
- Report back briefly: what changed, test results, what is still open.
