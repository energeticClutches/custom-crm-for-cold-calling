# Development Progress

## 2026-12-11 — Phase 5: calls and activity history

**Status:** built and checked by the builder. Not yet independently tested. KI-6 to KI-13 were fixed first (commit "Fix KI-6 to KI-13").

- Log a call from the lead profile, the phone button in the lead list, or the Calls page (which has a lead search). Captures date and time, outcome (from settings), notes, prospect response, interest level, next action and whether a follow-up is needed.
- Every attempt is a new record. Migration `003_call_logs_permanent` makes the database refuse to change a saved call (deleting was already refused).
- Saving updates the lead's last-contacted time (never backwards) and writes the timeline entry in the same transaction.
- Manual records for email, WhatsApp, LinkedIn and notes from the lead profile. Nothing is sent. All but notes count as contact.
- Calls page: filters by date range, outcome, company, contact and lead status; sorting; pagination; full details of a call.
- Archived leads cannot have calls or records added; their history stays visible.
- "Follow-up needed" is stored and shown. Nothing is scheduled from it until Phase 6.

### Checks run
- `npm run check` (type check, lint, tests): pass, 253/253 tests.
- `npm run test:electron`, `npm run pack`, `npm run pack:smoke`: pass, schema v3.
- Built app driven end to end with a temp data folder and synthetic data: pass, no console errors. Details in TESTING.md.

### Next step
Phase 6 (follow-ups and reminders), then an independent test of the bug fixes and Phases 5-6. Phase 6 should offer to create a follow-up when a call is saved with "Follow-up needed", and set `leads.next_followup_at`.

## 2026-12-11 — Phases 3 and 4: leads, companies, import and export

**Status:** built and checked by the builder. Not yet independently tested. KI-1 to KI-5 were fixed first (commit "Fix KI-1 to KI-5").

### Phase 3 — leads and companies
- Add, edit, view, archive and restore leads and companies. Nothing is hard-deleted. A company can be archived only when it has no active leads (migration `002_company_archive`).
- Lead list: search, sort on every column, combinable filters (status, industry, source, assigned date range, active/archived), pagination (25/50/100), multi-select, bulk status change with confirmation. Filters live in the address, so Back keeps them.
- Lead profile: contact and company header, status change, edit, archive; Timeline, Calls, Follow-ups, Reminders, Meetings, Communication and Notes sections. Sections for modules not built yet show an empty state with no controls.
- Duplicate detection on normalised mobile, normalised email, and company + contact name. Matches are shown and the user decides; nothing is ever merged automatically.
- Default lead statuses changed to the required list.
- Top bar: global lead search and quick-add.

### Phase 4 — import and export
- Import wizard for `.xlsx` and `.csv`: choose file, preview and map columns (headers matched automatically), check rows, choose what happens to duplicates (skip by default, import as new, or update, overall or per row), confirm, results with every row accounted for, and a saveable error report.
- Existing records change only when the user chooses "update". Updates never change a name, never move a lead between companies, never erase with an empty cell, append notes and are recorded in the lead's history. The whole import is one transaction.
- Export of the filtered list or the selected leads to CSV or Excel. Cell text that looks like a formula is neutralised.

### Checks run
- `npm run check` (type check, lint, tests): pass, 169/169 tests.
- `npm run test:electron`, `npm run pack`, `npm run pack:smoke`: pass.
- Built app driven end to end with a temp data folder and synthetic data: pass. Details in TESTING.md.

### Next step
Independent test of Phases 3-4, then Phase 5 (call logging). Phase 5 should set `leads.last_contacted_at`; Phase 6 should set `leads.next_followup_at`. The list and profile already show both.

## 2026-12-10/11 — Phases 1 and 2: scaffold, secure shell, UI components, database

**Status:** done. The user approved the plan in ARCHITECTURE.md on 2026-12-10 (including react-router, exceljs, papaparse and electron-vite).

### Phase 1 — scaffold and secure shell
- **better-sqlite3 inside Electron proven first.** 13.2.0 ships N-API prebuilds; the same binary loads in Node 24.16 and Electron 45.7.0 (ABI 150) in dev, in the built app and in the packaged exe. No Build Tools, no rebuild step. (`scripts/sqlite-probe.cjs`, `npm run test:electron`, `npm run pack:smoke`.)
- Tooling: `package.json` (exact versions), `tsconfig.base/node/web.json`, `electron.vite.config.ts`, `vitest.config.mts`, `eslint.config.mjs`, `electron-builder.yml` (NSIS per-user, keeps data on uninstall, `*.node` unpacked from asar, only the win32-x64 SQLite binary shipped, Electron fuses hardened).
- Main process (`electron/main`): data-folder resolution with the `AI_LEAD_DESK_DATA_DIR` override and a separate dev folder (`paths.ts`); local log file (`logger.ts`); secure window (`window.ts`: context isolation, no Node, sandbox, no pop-ups, no navigation, no permissions, DevTools off when packaged); build-time CSP (`csp.ts`); single-instance lock; friendly startup error dialog; headless smoke mode.
- IPC (`electron/ipc`): allow-listed registry with trusted-sender check, Zod validation of every payload, safe error results. Channels so far: `app:get-info`, `app:open-data-folder`, `settings:get-all`. Preload exposes only these as `window.api`.
- Renderer (`src`): hash router; app shell with fixed sidebar (Dashboard, My Leads, Calls, Follow-ups, Reminders, Meetings, Templates, Reports, Settings) and top bar (page title, app menu with Open data folder and About). Professional light theme (Tailwind v4, Segoe UI).
- Reusable components (`src/components/ui`): Button, Card, StatCard, DataTable (sortable, controlled or local sort, empty/loading states), TextField, TextAreaField, SelectField, DateField / TimeField / DateTimeField (native pickers) with `utils/datetime.ts` UTC conversion, Modal (native `<dialog>`), ConfirmDialog, Toast provider, StatusBadge (default tones, custom values neutral), EmptyState, LoadingState, ErrorState, Spinner. Plus `useAsync` hook, `services/api.ts` wrapper, ErrorBoundary.
- Pages for unbuilt modules show an honest "not available yet" message with no controls. Settings shows real app info and the configured lists from the database (read-only).

### Phase 2 — database
- `database/db.ts`: WAL, foreign keys (verified), busy timeout.
- `database/migrate.ts`: numbered migrations, one transaction each, `schema_migrations` table, safety copy (`VACUUM INTO`) before migrating an existing database, refuses newer-schema databases, foreign key check afterwards.
- `001_initial_schema`: all 11 tables from the schema doc plus indexes. Additions to the plan: `reminders.meeting_id` (unique when set), `activities.related_entity/related_id`, a few extra indexes. Database-level history rules: leads cannot be deleted (archive instead), call logs cannot be deleted, activities are append-only, all child keys `ON DELETE RESTRICT`.
- Repositories: settings (defaults inserted without overwriting, validated writes, damaged values fall back to defaults) and leads archive/unarchive.
- Test helper `tests/helpers/test-db.ts`: temporary migrated database per test, OS temp folder only.
- No seed data: tests use synthetic records; the app ships empty.

### Checks run
- `npm run typecheck`: pass. `npm run lint`: pass. `npm test`: 56/56 pass (10 files).
- `npm run test:electron`: SMOKE OK (built). `npm run pack` then `npm run pack:smoke`: SMOKE OK (packaged).
- Built app launched with a temp data folder and inspected over the DevTools protocol: all pages render, Settings reads from SQLite, About dialog works, `require`/`process` undefined in the page, `eval` blocked.
- `npm run dev` started with a temp data folder: renders from the Vite dev server.

### Not done / left for later phases
- `@playwright/test` not installed yet (Phase 10).
- Global search, notification bell and quick-add (Phases 3 and 6), app icon and installer verification (Phase 10). See KNOWN_ISSUES.md.

### Next step
Phase 3: leads and companies (create/edit form, list, profile, archive, normalisation and duplicate detection), following the IPC pattern in ARCHITECTURE.md section 7.

## 2026-12-10 — Phase 0: Environment inspection and project setup

**Status:** done.

### Environment found
- Windows 11 Home Single Language, 64-bit (build 26300); Intel i7-10750H; 15.8 GB RAM (about 2 GB free at the time of checking); 320 GB free on C:.
- Node.js 24.16.0, npm 11.13.0, Git 2.56.0, VS Code 1.130.0, Python 3.14.5.
- Visual Studio C++ Build Tools: not detected (turned out not to be needed).

### Created
- Project folder `C:\Users\abcd\Desktop\CRM`, empty folder structure from spec section 5.2, `git init`, documentation skeletons.
