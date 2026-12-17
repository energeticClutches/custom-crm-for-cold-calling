# Development Progress

## Version 1.1 (2026-12-17): summary

**Status:** all five steps of `docs/CHANGES_V1_1.md` are built and tested in the development build. The app version is now 1.1.0. Step 5 (`npm run dist`, `npm run pack:smoke`) is recorded in `docs/SESSION_LOG.md`.

Steps, in the order of `docs/CHANGES_V1_1.md` section 6:

1. **Import checker and upload tracking** (`leads-builder`): the layout checker in `electron/services/import/` finds the heading row and the column for each of ten kept fields (first and last name, company, designation, two phone numbers, LinkedIn URL, email, Remarks as notes), checks the cells as well as the headings, keeps two phone columns, splits two numbers in one cell, repairs spreadsheet damage to phone numbers, merges the same person on several rows, and shows its choices in the Map step. Migration 005 adds `import_batches` and `leads.import_batch_id`. Everything else in a sheet is ignored.
2. **Delete and reset** (`release-builder`): delete selected leads, the leads of one upload, all leads, and reset the app (keeps settings, lists and templates). Each makes an automatic backup first and stops if it fails. Migration 006 adds a maintenance flag, the only thing that lets the database remove calls and activities, set only inside the delete and reset transaction. Typed confirmation: `DELETE` and `RESET`, checked again in the main process. Uploads tab and Data card in Settings.
3. **Lists** (`leads-builder`): page sizes 100, 250, 500 and 1000 (default 100) in every paged list; the Leads list opens in sheet order (`sheetOrder`) with a line that says so and a way back; blank cells stay blank.
4. **Independent test and fix pass** (`phase-tester`, then `leads-builder`): 26 synthetic sheets and 11 bad files through the built app's import wizard, delete and reset, and the lists with 1000 rows. Fixed on the way: KI-25 (wrong column chosen for company and remarks), KI-26 (switchboard number kept over the direct dial), KI-27 (Excel link cells losing their address), KI-28 (Reminders page-size choice vanished), KI-29 ("Not set" shown for blank meeting platform). Fix pass: KI-30 (a number only in the second phone column becomes Mobile), KI-31 (several notes columns joined), KI-32 (phone extensions dropped with a warning), KI-33 (placeholders such as N/A become blank), KI-35a (sheets of a workbook). Details in `KNOWN_ISSUES.md` (Resolved).
5. **Guides** (`docs-writer`): `README.md`, `docs/USER_GUIDE.md`, `docs/INSTALLATION.md` (backups folder, troubleshooting), a note at the top of `docs/WALKTHROUGH.md` (the screenshots and video still show version 1.0), and this section.

### Checks run
- `npm run check` (type check, lint, tests) after the fix pass: 48 files, 613 tests pass.
- Playwright end-to-end specs: all 47 tests passed in the testing round before the fix pass (import through the wizard, sheets, delete and reset, lists); after the fix pass the four affected specs passed. `npm run test:electron` passed in the testing round.
- Lists with 1000 synthetic leads: 0.4 to 1.4 s to show a page, worst frame 17 to 55 ms while scrolling, no long tasks.
- 10,000 rows import in about 2 to 3 s; 10,001 rows are refused.

### Open (see `KNOWN_ISSUES.md`)
- KI-34 (low): two different people sharing one mailbox in one file are listed as duplicates; the default "Skip them" drops the second.
- KI-35 (b, c) (low): the 10,000-row limit counts blank rows inside the span; a sheet with no heading row cannot have company or title found.
- Not done on purpose: no AI. Remarks are stored as notes only.
- Not run: the 1.1 installer (`npm run dist`), the installer checks, and the unpacked and packaged app smoke tests for 1.1.

## 2026-12-17 - Version 1.1, step 3: lists

**Status:** built and checked by the builder (`leads-builder`). Not yet independently tested; not committed by the builder.

- **Page sizes** are 100, 250, 500 and 1000 everywhere a list pages (Leads, Companies, Calls, Follow-ups, Reminders including the notification centre, Meetings, Activity records); the default is 100 (`PAGE_SIZES`, `DEFAULT_PAGE_SIZE`, `toPageSize` in `shared/constants/lead.ts`). The shared `pageSize` schema now allows 1 to 1000. A saved size that is no longer offered (25, 50, anything else) falls back to 100. Fixed small limits that are not a user choice are unchanged (dashboard top 5, global search, lead picker, a lead's own follow-ups, meetings and reminders).
- **Lead order = file order.** New sort key `sheetOrder` (`leads.id` ascending) is the default of the Leads list. A line above the table says which order is shown and offers "Back to sheet order" (after sorting by a column) or "Show last row first" / "Show first row first" (reverses the sheet order). Clicking a column heading still sorts by that column. Exports follow the same sort. Calls and the other lists keep their order.
- **Blank values are blank:** the lead details page and the detail dialogs no longer print "Not set" for an empty value (dates keep "Not set" there, the lists keep "Never" and "None" for the two date columns).
- **1000 rows:** the list is one count query and one page query, no query per row. `DataTable` rows are memoised and `useDateFormats` returns a stable object, so ticking one box no longer redraws the page (265 ms to 6 ms of script with 1000 rows).
- Tests: `tests/integration/lead-order.test.ts` (11), a case in `ipc-handlers.test.ts`, and `tests/e2e/lists.spec.ts` (150-row file in order, second upload, hand-added lead last, blanks, sort and way back, bad saved sizes, then 1000 rows: select all, bulk status change, delete 500).

## 2026-12-11 — KI-20 to KI-22 fixed, installer rebuilt

Restore accepts read-only backup files and a leftover working file can no longer stop the app starting; a failed restore never brings back old data; a rename that would merge two groups of leads is refused. `npm run check` (397/397), `test:e2e`, `dist` and `pack:smoke` pass. The new installer has **not been run**; that still needs the user's OK.

## 2026-12-11 — Phases 9 and 10: settings, backup, installer

**Status:** built and checked by the builder. Not yet independently tested. The installer has been built but **not run**: that needs the user's OK. KI-16 to KI-19 were fixed first (commit "Fix KI-16 to KI-19").

- **Settings:** date and time format, Windows notifications and sound, reminder preferences (how early follow-up reminders alert; default snooze, now preselected in the snooze dialog), and the lists of lead statuses, lead sources, call outcomes and follow-up categories (add, rename, remove). `New`, `Interested`, `Converted` and the ten standard call outcomes are locked. No theme choice: there is no dark theme.
- **Backup:** to a folder the user picks, one checked file, never overwriting an earlier one.
- **Restore:** checks a copy of the chosen file, shows what it holds, asks, saves the current data to `backups/pre-restore-*.db`, swaps, reopens and checks; puts the previous data back if anything fails. Also recovers if the app stops mid-restore.
- **Errors:** page errors go to the local log; a crashed window offers Reload; database problems (disk full, busy, damaged) get plain messages.
- **Release:** original app icon (`scripts/make-icon.mjs`), version 1.0.0, installer `release/AI Lead Desk Setup 1.0.0.exe` (unsigned), Playwright end-to-end test.

### Checks run
- `npm run check` (type check, lint, tests): pass, 376/376.
- `npm run test:e2e`: pass. Full workflow from the specification with a real close, wait and reopen, then backup and restore.
- `npm run test:electron`, `npm run dist`, `npm run pack:smoke`: pass.
- Packaged exe driven with a temp data folder: version 1.0.0, data survives a restart, quits when closed, no network requests, no errors in the log.
- **Not run:** the installer and uninstaller (checklist in TESTING.md).

### Next step
Independent test of Phases 9-10, run the installer checks with the user's OK, then the final audit and guides.

## 2026-12-11 — Phase 8: dashboard and reports

**Status:** built and checked by the builder. Not yet independently tested (nor is Phase 7).

- **Dashboard:** the twelve cards from the spec, each counted by the same query as the list it opens. Sections: today's activity, today's follow-ups, upcoming meetings, overdue tasks (follow-ups and standalone reminders), recent interactions, lead status distribution, calls over the last 14 days.
- **Reports:** Today, Yesterday, This week (Monday start), This month, Custom range (up to five years). Twelve figures with "How these are counted", and charts for calls over time, follow-up completion, meeting activity (by day, week or month), lead status distribution and conversion.
- **End of day:** date, summary written from the figures (no AI), activity counts, pending activities, upcoming follow-ups. Only the summary can be edited; it is saved in `daily_reports` and changes no record. Leaving the page or changing the date with unsaved text asks first.
- **Output:** Copy, CSV, Excel (through the existing export code, formula and phone protection included) and a print layout without navigation.
- **Activity records** page (Reports tab): calls, messages, meetings and notes across all leads; the email and LinkedIn cards open it.
- New list filters used by the cards: Leads "Contacted" (renamed by the final audit, which also added "Had a DNP call", "Follow-up pending", "Follow-up overdue" and "Meeting scheduled"), Calls "Successful connections only", Follow-ups "All pending" tab.
- No database migration (schema stays v4). Counting rules: ARCHITECTURE.md section 7.

### Checks run
- `npm run check` (type check, lint, tests): pass, 336/336, including figures checked against a hand-counted data set.
- `npm run build`, `npm run test:electron`: pass.
- Built app driven over the DevTools protocol, temp data folder, synthetic data, dialogs, clipboard, notifications and printing faked: every card matches its list; periods, copy, exports, EOD editing and the print layout pass.
- Not run: `npm run pack` / `pack:smoke` (no dependency or build configuration change).

### Next step
Independent test of Phases 7-8, then Phase 9.

## 2026-12-11 — Phase 7: meetings and templates

**Status:** built and checked by the builder. Not yet independently tested. KI-14 and KI-15 were fixed first (commit "Fix KI-14 and KI-15").

- **Meetings:** schedule from the Meetings page or a lead's profile, view, edit, reschedule, and mark Completed, Cancelled or No Show. Title, date and time, platform, link, purpose, notes and status; company and contact come from the linked lead. Views Upcoming, Awaiting outcome (time passed, no outcome yet), Closed and All, with search, status filter and pagination.
- **Meeting reminders:** none, at the meeting time, or 10 minutes, 30 minutes (default), 1 hour or 1 day before, through the existing reminder service (one per meeting). Rescheduling moves it; an outcome or cancellation finishes it.
- Moving a scheduled meeting marks it Rescheduled. A future meeting cannot be marked Completed or No Show. A completed meeting counts as contact. Changes are written to the lead's timeline. Meetings are never deleted.
- **Templates:** email (name, category, subject, body) and WhatsApp (name, category, body): create, edit, duplicate, delete (asks first), search, filter by category.
- **Preview and copy:** pick a lead to fill `{{contact_name}}`, `{{company_name}}`, `{{designation}}`, `{{industry}}` and `{{website}}`. Missing values are listed and highlighted, any value can be typed over, and the subject or message is copied to the clipboard. Nothing is sent.
- No database migration: the tables already existed (schema stays v4).

### Checks run
- `npm run check` (type check, lint, tests): pass, 317/317 tests.
- `npm run build`, `npm run test:electron`: pass.
- Built app driven over the DevTools protocol with a temp data folder and synthetic data, clipboard and Windows notifications faked: meetings, templates, KI-14 and KI-15 pass. Details in TESTING.md.
- Not run: `npm run pack` / `pack:smoke` (no dependency or build configuration change).

### Next step
Phase 8 (dashboard and reports), then an independent test of Phases 7-8.

## 2026-12-11 — Phase 6: follow-ups and reminders

**Status:** built and checked by the builder. Not yet independently tested (nor is Phase 5).

- **Follow-ups** (Call, Email, WhatsApp, LinkedIn, Meeting, General task, from settings): add, edit, complete, snooze, reschedule, cancel. Views Today, Tomorrow, Upcoming (after tomorrow), Overdue, Completed and All, with counts, search, type and priority filters and pagination. Shown with lead, company, type, time, priority, status and reminder state.
- **One reminder per follow-up**, optional ("Remind me at this time"). Editing or rescheduling updates the same reminder; turning it off cancels it; completing or cancelling the follow-up finishes it. Rescheduling from the reminder moves the follow-up too.
- **Standalone reminders** (Call, Email, WhatsApp, Meeting, General task, Custom), with or without a lead.
- **Quick schedules** 1 h, 2 h, tomorrow, 3 days, 1 week, 15 days, 1 month, 2 months, or any date and time. **Snooze** 10 min, 30 min, 1 h, tomorrow (same time), or a chosen time; it keeps the original time and alerts again at the new one.
- **Reminder engine** in the main process (`electron/services/reminder-engine.ts`): checks every 15 s and wakes exactly at the next due time while the app runs, open or minimised. Each reminder alerts once (`notified_at`). Closing the window quits the app: no tray, service or scheduled task.
- **Alerts:** a Windows notification (up to three at once, then a summary; clicking restores the window and opens the lead), an in-app alert card (Open lead, Mark completed, Snooze, Dismiss) and a taskbar flash when minimised. Windows notifications follow the `notifications_enabled` and `notification_sound` settings; in-app alerts always appear.
- **Missed reminders:** on start, reminders that fell due while the app was closed are marked missed (migration `004_reminder_delivery` adds `reminders.missed_at`), announced once inside the app, and kept with their original times in the Missed tab until completed, snoozed, rescheduled or cancelled. Dismissing never completes.
- **Notification bell** in the top bar: badge counts due and missed reminders not yet handled; the panel is the notification centre (Due, Missed, Upcoming, Completed; search and category filter; actions; opens leads). The Reminders page has the same plus Cancelled and All.
- **Lead profile:** the Follow-ups and Reminders tabs list the lead's items with their actions and add buttons. The lead's **Next follow-up** is its earliest pending follow-up (overdue included), updated in the same transaction as every change. Follow-up and reminder changes are written to the timeline.
- **After a call** marked "Follow-up needed", the app offers Add follow-up (title from the next action, type Call), Add reminder, or Not now.
- **Times:** stored in UTC, shown in local time; quick choices use local calendar arithmetic (calendar months, DST-safe days); past, far-future (over 5 years) and impossible dates are refused.

### Checks run
- `npm run check`: pass, 283/283 tests (scenarios A-H on an injected clock, schedule maths, notifier, IPC).
- `npm run test:electron`, `npm run pack`, `npm run pack:smoke`: pass, schema v4.
- Built app driven over the DevTools protocol with temp data folders and synthetic data: call to follow-up flow, alert while minimised, snooze from the alert, missed after close and reopen, complete. No console errors. Details in TESTING.md.

### Next step
Independent test of the KI-6 to KI-13 fixes and Phases 5-6, then Phase 7. Phase 7 can give meetings their reminder with `attachReminder(db, { meetingId }, ...)`, `moveLinkedReminder` and `finishLinkedReminder` in `electron/services/reminders.service.ts`; the engine, alerts and notification centre already handle any reminder.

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
