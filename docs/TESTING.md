# Testing

## Keeping tests away from real data

**The real database is never used by tests.** Three mechanisms make sure of that:

1. **`AI_LEAD_DESK_DATA_DIR`** environment variable. When set, the app stores its database, logs and backups in that folder instead of `%APPDATA%\AI Lead Desk`. Use it whenever you launch the app for testing:

   ```powershell
   # PowerShell
   $env:AI_LEAD_DESK_DATA_DIR = "$env:TEMP\ald-trial"; npm run dev
   ```
   ```bash
   # Git Bash
   AI_LEAD_DESK_DATA_DIR="$(mktemp -d)" npm run dev
   ```
   Settings > Application shows the folder in use and marks it "(set by AI_LEAD_DESK_DATA_DIR)". A relative path is resolved against the current folder.

2. **Development runs have their own folder.** Without the variable, `npm run dev` and `npm start` use `%APPDATA%\AI Lead Desk Dev`, never the installed app's `%APPDATA%\AI Lead Desk`.

3. **Vitest uses temporary databases.** `tests/helpers/test-db.ts` `createTestDatabase()` creates a migrated database in a new folder under the OS temp directory (it refuses any other location) and `cleanup()` deletes it. Fixtures are synthetic (`Test Person`, `example.com`).

## Commands

| Command | What it does |
|---|---|
| `npm run typecheck` | TypeScript for main/preload/database/shared/tests and for the renderer |
| `npm run lint` | ESLint (also blocks Node/Electron/database imports in renderer code) |
| `npm test` | Vitest unit and integration tests (system Node; same better-sqlite3 binary as Electron) |
| `npm run check` | All three above |
| `npm run test:electron` | After `npm run build`: starts the built app inside Electron in headless smoke mode with a temp data folder; it opens the database, runs migrations, writes `smoke-result.json` and quits. The script checks all 12 tables exist and the temp folder was used. |
| `npm run pack:smoke` | Same check against the packaged `release\win-unpacked\AI Lead Desk.exe` (run `npm run pack` first) |
| `node_modules\electron\dist\electron.exe scripts\sqlite-probe.cjs` | Minimal proof that better-sqlite3 loads in Electron's main process |

If Electron starts as plain Node from your shell, `ELECTRON_RUN_AS_NODE` is set; unset it for that command. The smoke script removes it automatically.

Smoke mode is controlled by `AI_LEAD_DESK_SMOKE_TEST=1` (see `electron/main/index.ts`); it is only meant for these scripts.

## Current tests (Phases 1-2)

**Unit (`tests/unit`)**
- `sort.test.ts`: table sorting (numbers, natural text, dates, empty values always last, stable, no mutation).
- `datetime.test.ts`: local input <-> UTC ISO conversion, leap day, invalid dates.
- `csp.test.ts`: production CSP has only `'self'`, no eval, no remote hosts; dev CSP adds only the localhost needs.
- `paths.test.ts`: data folder selection (override, relative override, blank override, installed, dev).
- `ipc-registry.test.ts`: allow-list enforcement, duplicate registration, untrusted sender / sub-frame rejection, payload validation, extra arguments, safe error messages, missing-handler report.
- `security-config.test.ts`: static checks of the window's webPreferences, navigation and pop-up blocking, preload exposing exactly the allow-listed channels, CSP placeholder.
- `settings-schema.test.ts`: defaults valid, spec call outcomes present, invalid values rejected.

**Integration (`tests/integration`, temporary SQLite files)**
- `migrations.test.ts`: all tables and indexes created, idempotent re-run, WAL and foreign keys on, data survives reopen, failed migration fully rolled back, safety copy before migrating existing data (and none for a fresh file), newer-schema database refused, out-of-order list rejected.
- `history-rules.test.ts`: leads cannot be deleted; archive/unarchive keeps history; call logs permanent; activities append-only; foreign keys enforced; company with leads cannot be deleted; one reminder per follow-up; CHECK constraints; one EOD report per day; transaction rollback; parameters are data, not SQL.
- `settings.test.ts`: defaults written once, user values never overwritten, missing keys added, validation before save, damaged values fall back to defaults, non-JSON rejected by the database.

## Results

**2026-12-11 (Phases 1-2):**
- `npm run typecheck`: pass.
- `npm run lint`: pass, 0 warnings.
- `npm test`: 10 files, 56 tests, all pass.
- `npm run test:electron`: `SMOKE OK (built): Electron 45.7.0, ABI 150, SQLite 3.54.1, schema v1, 12 tables, packaged=false`.
- `npm run pack:smoke`: `SMOKE OK (packaged): Electron 45.7.0, ABI 150, SQLite 3.54.1, schema v1, 12 tables, packaged=true`.
- Manual run of the built app with a temp data folder, driven over the Chrome DevTools protocol: window opens on Dashboard; all 9 sidebar pages render; Settings shows app info and the default lists from the database; app menu > About opens the dialog with version and data folder; in the page `require`, `process` and `module` are undefined, `window.api` has only `app` and `settings`, `eval` is blocked by the CSP.
- `npm run dev` started with a temp data folder: Vite dev server and Electron start, the Dashboard renders from the dev server, database created (schema 0 -> 1).

**2026-12-11, independent test of Phases 1-2 (commit `53d79bb`):**

All runs used temporary data folders. `%APPDATA%\AI Lead Desk` and `%APPDATA%\AI Lead Desk Dev` did not exist before or after.

| Item | Result |
|---|---|
| Type check, lint, original 56 tests | PASS |
| `test:electron`, `pack`, `pack:smoke`, SQLite probe | PASS |
| Built app: 9 pages, "not available yet" states, unknown route, app menu, About (Close, X, Escape), Enter on sidebar link, no console errors | PASS |
| Open data folder (clicked; Explorer opened it); failure shows a toast | PASS |
| Settings load error shows a safe message, details in log | PASS |
| Runtime security: no Node globals, only `window.api`, eval / inline / remote scripts, remote fetch, image and frame blocked, pop-ups and navigation blocked, notification and location permission denied, web preferences as documented | PASS |
| IPC: bad payloads and extra arguments rejected, foreign page / sub-frame / missing sender rejected, on all 3 channels | PASS |
| Fresh database created; settings changes, missing key, damaged value and synthetic records after restart and after a forced kill | PASS |
| Second instance exits; closing the window ends the process; no horizontal overflow at 1024x680 | PASS |
| Upgrade of an existing database: safety copy, rollback on failure (tests only; there is no second migration to run in the app) | PASS |
| Corrupt or newer-version database: file left unchanged, error box shown | PASS (message wording: KI-3) |
| Unusable data folder | FAIL (KI-4) |
| History rules with plain DELETE / UPDATE / upsert | PASS |
| History rules with `INSERT OR REPLACE` | FAIL (KI-1) |
| `npm run dev` with temp data folder | PASS |
| UI components, rendered in the running dev app: table sort / empty / loading / row click, form field labels and errors, badges, states, toasts (timing, limit of 5), confirm dialog | PASS |
| Non-dismissible dialog stays open on Escape | FAIL (KI-2) |
| Packaged app: starts twice on the same data, no DevTools, fuses as documented, only `win32-x64` SQLite binary, no tests/docs/databases in the archive | PASS |
| Installer (`npm run dist`) | NOT TESTED (Phase 10) |
| Web link opening in the system browser (covered with a fake in tests only), choosing values in the native date/time pickers, the renderer error boundary | NOT TESTED |

New tests: `tests/unit/window-security.test.ts`, `tests/integration/ipc-handlers.test.ts`, `tests/integration/restart-upgrade.test.ts`, `tests/integration/history-replace.test.ts`. `npm test` now: 14 files, 75 pass, 3 expected failures (KI-1). Type check and lint pass.

## Phases 3-4

**New tests**
- `unit/normalize.test.ts`, `unit/duplicates.test.ts`: phone, email and name normalisation; the three match rules; colleagues at one company are not duplicates.
- `integration/leads.test.ts`: create, edit, company linking and renaming rules, duplicate warnings, status changes and history, archive, search, filters, sort, pagination, companies.
- `integration/import.test.ts`: CSV and Excel reading, column mapping, row validation, **importing changes no existing record unless the user chose update**, never merging a different person, rollback on failure, every row accounted for, error report.
- `integration/export.test.ts`: CSV and Excel content, formula neutralisation.
- `unit/startup-errors.test.ts` (KI-3, KI-4).

**Results, 2026-12-11 (builder's own checks):**
- `npm run check`: pass, 169/169 tests.
- `npm run test:electron` and `npm run pack:smoke`: SMOKE OK, schema v2.
- Built app with a temp data folder, driven over the DevTools protocol with synthetic data and the native file dialogs replaced in the main process: add, validation, duplicate warnings (form and quick-add), save as separate lead, edit, unsaved-changes prompt, status change, archive and restore, history sections, CSV import (45 rows with errors, blanks and duplicates), two-sheet Excel import with update, error report, pagination, sort, search, combined filters, bulk status change, CSV and Excel export, cancelled dialogs, damaged file, companies, global search by keyboard. All pass, no console errors.
- Spreadsheet libraries loaded from a copy of the packaged `app.asar` and round-tripped a workbook.
- 10,000-row import timed with a temporary test: check 0.4 s, import 1.8 s, search afterwards 13 ms.

**Not tested:** the real Windows open/save dialogs (replaced in the runs above), import and export clicked through inside the packaged exe, opening exported files in Microsoft Excel, opening web links in a browser.

**2026-12-11, independent test of the KI-1 to KI-5 fixes and Phases 3-4 (commits `e630886`, `c50ab03`, `f7e0bc9`):**

Every launch used a temporary data folder and synthetic data. `%APPDATA%\AI Lead Desk Dev` was not changed; `%APPDATA%\AI Lead Desk` does not exist. Native Windows file dialogs were used for real (driven by window messages), not replaced.

| Item | Result |
|---|---|
| Type check, lint, builder's 169 tests; `test:electron`, `pack`, `pack:smoke` | PASS |
| KI-1 (tests), KI-2 (Escape x4 on a busy dialog), KI-3 and KI-4 (real error boxes), KI-5 (Cancel focused) | PASS |
| Version 1 database upgraded by the app: safety copy written, data intact | PASS |
| Empty states; pages of unbuilt modules; Settings | PASS |
| Lead form: required and invalid input, edit, unsaved-changes prompt, status change, archive and restore, profile tabs, missing lead | PASS |
| Companies: add, duplicate name refused, search, archive and restore, archive refused while leads are active | PASS (restoring a lead: KI-11) |
| Duplicates: phone, email, name + company warned; colleague not warned; nothing merged; save as separate lead leaves the first untouched | PASS |
| Quick add; top bar search by keyboard | PASS |
| Lead list: combined filters, pagination, selection across pages, bulk update changes exactly the selection, selection cleared on filter change, Back keeps filters, sorting | PASS |
| Lead list search box while typing | FAIL (KI-6) |
| Search for accented names in lower case | FAIL (KI-10) |
| Import, packaged exe, real open dialog: CSV and two-sheet Excel; odd, blank and repeated headings; empty rows; numeric phone cells; Hindi, Chinese and accented text; bad values; every row accounted for | PASS |
| Empty, headings-only, damaged, unmatched-quote and no-name-column files | PASS |
| Duplicate choices compared against database snapshots: skip and import-as-new change no existing record; update changes only the intended fields; a different name is never updated | PASS |
| Import update: notes, confirmation count | FAIL (KI-8, KI-9, KI-12) |
| Error report saved through the real save dialog | PASS |
| Export, packaged exe, real save dialog: CSV and Excel, filtered and selected; cancel; overwrite declined; locked file gives a readable message | PASS |
| Exported files opened in Microsoft Excel: no formula from `=`, `@` or `+SUM` text; non-ASCII correct; `.xlsx` re-saved by Excel imports correctly | PASS |
| Phone numbers in the CSV export opened in Excel | FAIL (KI-7) |
| Website and LinkedIn links open in the default browser (local test page received both); `javascript:` and `file:` values stay plain text | PASS |
| Data identical after restart (packaged and built app) | PASS |
| Installer (Phase 10), `npm run dev`, 10,000-row timing, native date picker, window sizes other than the default | NOT TESTED |

New tests: `tests/unit/web-links.test.ts`, `tests/integration/leads-independent.test.ts`. `npm test` now: 22 files, 188 pass, 6 expected failures (KI-7 to KI-12). Type check and lint pass.

## KI-6 to KI-13 and Phase 5

**New tests**
- `integration/calls.test.ts`: every captured field; each attempt a separate record; the database refusing UPDATE, upsert, REPLACE and DELETE on calls; upgrade of a version 2 database; last-contacted rules; all-or-nothing saving; outcomes from settings; manual records; each filter, local-day boundaries, sorting and pagination.
- `unit/search-state.test.ts` (KI-6). KI-7 to KI-12 are now ordinary passing tests.

**Results, 2026-12-11 (builder's own checks):**
- `npm run check`: pass, 253/253 tests.
- `npm run test:electron` and `npm run pack:smoke`: SMOKE OK, schema v3.
- Built app over the DevTools protocol, temp data folder, synthetic data, native dialogs replaced in the main process:
  - KI-6: uneven and steady typing keeps every character (the previous code failed the same run). KI-13: Save and Cancel clickable under an error notification.
  - Calls: log from the Calls page, lead list and profile; validation; future time refused; Escape and discard; manual records and profile tabs; archived lead; each filter; call details; restart. No console errors.
- Microsoft Excel (automation, synthetic files): 29 phone and formula values shown as written; app export, re-saved by Excel, imports with all numbers unchanged.

**Not tested:** Phase 5 screens in the packaged exe (smoke test only), `npm run dev`, choosing values in the native date and time pickers, a large call history.

## Phase 6: follow-ups and reminders

**New tests** (all on an injected clock, no real waiting)
- `integration/reminder-scenarios.test.ts`: the required scenarios A-H, run against a real database file with the real reminder engine; "closed" is the engine not running and a restart reopens the same file. Also: one reminder per follow-up through edits, turning a reminder off and on, no re-alert after editing a title, the lead's next follow-up, refused past times, unknown types, archived leads and finished follow-ups, the Today/Tomorrow/Upcoming/Overdue views by local day, timeline entries, and the engine waking exactly at the next due time.
- `unit/schedule.test.ts`: calendar months at month ends and in leap years, DST (run in `Europe/London`), every quick schedule and snooze option, invalid and far-future dates, reminder states.
- `unit/reminder-notifier.test.ts`: Windows and in-app alerts while minimised (B) and focused (A), clicking a notification restores the window and opens the lead, the limit of three notifications, notifications off or unsupported, missed reminders in-app only; static checks that closing quits and nothing registers a login item, service or scheduled task (C).
- `integration/ipc-handlers.test.ts`: the new channels are registered, reject junk and validate times. `unit/security-config.test.ts`: the preload may listen only on the fixed push channel and passes the payload alone.

| Scenario | Result |
|---|---|
| A. Due while open: alerts once | PASS (engine and notifier tests) |
| B. Due while minimised: alerts | PASS (notifier test; and the built app, below) |
| C. Due while closed: no alert | PASS (no alert at any time; static checks) |
| D. Reopen: shown as missed with the original time | PASS (tests and the built app) |
| E. Snoozed: alerts again at the new time, once | PASS |
| F. Rescheduled: the old time no longer fires | PASS |
| G. Completed: never alerts again, across a restart | PASS |
| H. Two months ahead (31 Dec + 2 months = 28 Feb): survives restarts, alerts on time | PASS |

**Results, 2026-12-11 (builder's own checks):**
- `npm run check`: pass, 283/283 tests. `npm run test:electron`, `npm run pack`, `npm run pack:smoke`: SMOKE OK, schema v4.
- Built app over the DevTools protocol, temp data folders, synthetic data:
  - Log a call with "Follow-up needed": the offer appears; "Add follow-up" opens with the next action as title; "Tomorrow" fills the time; saved; the lead's Next follow-up, its Follow-ups tab and the Follow-ups page (Tomorrow) show it.
  - A reminder due in 70 s with the window minimised (checked with `IsIconic`): the in-app alert event arrived on time while minimised (one Windows notification with "TEST synthetic reminder" text was raised, no failure logged); after restoring, the alert card and bell badge (1) were shown; snoozing 10 minutes from the card removed it and kept the original time.
  - Notification centre has Due, Missed, Upcoming, Completed.
  - A reminder due 40 s after quitting: on reopening, the "1 reminder missed" notice, bell badge 1, "View missed" opens the Missed tab with the original time; dismissing keeps it; Mark completed completes the follow-up and clears the badge; the timeline shows the entries. No console errors.

**Not tested:** that the Windows notification was actually visible on screen (only that Electron raised it without error), clicking a real Windows notification, notifications in the packaged exe (smoke test only), sleep and resume of the computer, `npm run dev`.

**2026-12-11, independent test of the KI-6 to KI-13 fixes and Phases 5-6 (commits `ba6e96c`, `f500355`, `49a1a7e` to `8005db3`):**

Every launch used a temporary data folder and synthetic data; no file dialog was opened. In the built app, Windows notifications were intercepted in the main process (recorded, never displayed), so the checks cover what the app asks Windows to show, not what appears on screen.

| Item | Result |
|---|---|
| Type check, lint, builder's 283 tests; `test:electron`, `pack`, `pack:smoke` | PASS |
| KI-6 (uneven typing in the lead search) and KI-13 (form buttons clickable under a notification), built app | PASS |
| KI-7 to KI-12 | PASS (automated tests only; the earlier expected failures now pass and were not weakened). Excel not reopened |
| Empty states: Calls, Follow-ups, Reminders, notification centre | PASS |
| Log a call, follow-up offer, prefilled title; empty, past and over-5-years input refused; future call time refused | PASS |
| Saved calls unchanged after status change, archive, restore and restarts; database refuses UPDATE, DELETE and REPLACE | PASS |
| Follow-up and reminder in step through reschedule, edit, snooze, edit while snoozed, reminder off and on, complete from the bell, reschedule and cancel from the Reminders page, cancel and complete the follow-up | PASS |
| Lead "next follow-up" equals the earliest pending follow-up after every step above; never two reminders for one follow-up | PASS |
| Real timers: three reminders alerted once each, within 0.1 s; rescheduled, completed, cancelled and switched-off ones stayed silent | PASS |
| Alert card: dismiss keeps it due, snooze, complete | PASS |
| Minimised: alert raised; the notification's click handler restores the window and opens the lead | PASS (click event simulated) |
| Closing the window ends the process; reminders due while closed are missed with original times, with no Windows notification; unchanged after a second restart; dismiss, complete, snooze, reschedule, cancel from Missed | PASS |
| Notification click while a Log call dialog has unsaved text | FAIL (KI-14) |
| `reminders:event`: `window.api.events` has only `onReminderEvent`, the page callback gets the payload alone, no `ipcRenderer`, `require` or `process`; no new `ipcMain` listener; junk input to reminder channels refused | PASS |
| Native date and time field typed from the keyboard; half-typed value refused | PASS |
| 20,003 calls: Calls page and filter under 0.2 s; profile of a lead with 10,000 calls opens in 2.4 s | PASS |
| Packaged exe: log a call from the lead list and profile, manual note, validation, call details, restart, missed reminder | PASS |
| `npm run dev` (`electron-vite dev`) with a temp data folder: pages load, no console errors | PASS |
| Clicking a real Windows notification, or seeing it on screen; sleep and resume; choosing from the calendar pop-up; installer | NOT TESTED |

New tests: `tests/integration/reminders-independent.test.ts` (6). `npm test` now: 28 files, 289 pass. Type check and lint pass.

## KI-14, KI-15 and Phase 7

New tests: `meetings.test.ts`, `templates.test.ts`, `snooze-rules.test.ts`, `placeholders.test.ts`, `unsaved-input.test.ts`. `npm test`: 33 files, 317 pass. Type check and lint pass.

Built app driven over the DevTools protocol, temp data folder, synthetic data, window off-screen, clipboard and Windows notifications replaced by fakes:

| Check | Result |
| --- | --- |
| Meeting: schedule, view, reschedule, edit, listed on the lead profile, alert at its time, mark completed | PASS |
| Templates: create (email and WhatsApp), duplicate, delete, search, fill from a lead, missing value flagged, typed correction, copy subject and message | PASS |
| KI-14: notification click with a half-filled Log call or Quick add asks; Keep editing keeps the text; Discard opens the lead | PASS |
| KI-14: lead edit form (link and Back), call and template dialogs (Back), meeting dialog (Cancel) ask; an untouched dialog and a saved Quick add do not | PASS |
| KI-15: no Snooze before a reminder is due; offered and works once due | PASS |
| Real Windows clipboard and notifications; packaged build | NOT TESTED |

## Phase 8

New tests: `reports.test.ts` (figures against a hand-counted data set with day-boundary cases, cards against their lists, EOD, exports) and `periods.test.ts`. `npm test`: 35 files, 336 pass. Type check and lint pass; `npm run test:electron` passes.

Built app driven over the DevTools protocol, temp data folder, synthetic data, window off-screen, file dialogs, clipboard, notifications and printing replaced by fakes:

| Check | Result |
| --- | --- |
| All twelve cards show the expected number and open a list with that many rows | PASS |
| Report periods, charts, backwards custom range explained | PASS |
| Copy, CSV and Excel for the period report and the EOD report | PASS |
| EOD: generated text, edit, asks before leaving, changing tab or date, save, text returns, figures unchanged | PASS |
| Print layout hides navigation and the editor | PASS |
| Real print dialog, real file dialogs, opening the exports in Excel, packaged build | NOT TESTED |

The only console message was React Router's warning caused by the test script changing the address directly.

## Independent test of KI-14, KI-15 and Phases 7-8

Tested at `6190eb5` on 2026-12-11. New tests: `reports-independent.test.ts` with a second hand-counted data set (`tests/helpers/report-dataset.ts`: records on the first and last millisecond of days, weeks and months, an archived lead, calls that also have timeline entries). `npm run check`: 350 pass, 3 expected fail (KI-18, KI-19). `npm run build`, `test:electron`, `pack`, `pack:smoke` pass.

Built app driven over the DevTools protocol, temp data folder, window off-screen, file dialogs, clipboard, notifications and printing faked:

| Check | Result |
| --- | --- |
| Figures for today, yesterday, this week, this month and a past month match the hand count (screen, charts' totals, export) | PASS |
| All twelve cards match the hand count and open a list with that many rows | PASS |
| Backwards and over-long custom ranges explained | PASS |
| Period and EOD exports (CSV, Excel) opened in Microsoft Excel: values right, typed "=1+1" is not run as a formula | PASS |
| EOD: saving text changes no other table; text survives a restart; asks before leaving or changing date | PASS |
| EOD: unsaved text kept or asked about when clicking the "End of day" tab on an earlier day | FAIL (KI-16) |
| EOD generated wording for an earlier day | FAIL (KI-18) |
| Templates: empty state, required fields, missing values flagged and copied as written, duplicate, delete asks | PASS |
| Template preview asks before losing typed values: Close | PASS |
| Template preview asks before losing typed values: Change lead | FAIL (KI-17) |
| Meeting: one reminder that follows reschedule, edited time and lead time, "No reminder" and cancel; alerts once | PASS |
| Meeting, reschedule and template dialogs ask on Cancel or Back; Log call asks on Back (KI-14) | PASS |
| KI-15 snooze rule | PASS (automated tests only) |
| Print layout hides navigation and buttons | PASS |
| Templates, meetings and EOD summary still there after restart; logging a call updates the cards | PASS |
| Packaged exe starts on a temp data folder and shows Dashboard, Meetings, Templates, Reports, End of day, Activity records with no console errors | PASS |
| Real print and file dialogs, real clipboard and Windows notification, installer | NOT TESTED |

## Phases 9 and 10

Automated: `tests/integration/backup.test.ts` (backup, restore round trip, rollback, damaged and foreign files, older and newer schema, interrupted restore) and `settings-lists.test.ts` (locked names, add, rename, remove).

**End-to-end:** `npm run test:e2e` builds the app and runs `tests/e2e/workflow.spec.ts` (about 2 minutes, because it waits for a real reminder to fall due while the app is closed). It uses a temp data folder; `tests/e2e/bootstrap.cjs` fakes the file dialogs, notifications, clipboard and folder opening, keeps the window off screen and refuses to start without `AI_LEAD_DESK_DATA_DIR`. Steps: import, DNP call, connected call, follow-up with reminder, close, reopen, missed reminder, complete, end-of-day report, KI-16, KI-17, backup, restore, refusal of a non-backup file, restart.

**Not covered:** the real Windows file, folder and print dialogs; a real Windows notification from the installed app.

## Installer checks (not run yet; need the user's OK)

Installer: `release/AI Lead Desk Setup 1.0.0.exe` (rebuild with `npm run dist`). It is unsigned, so Windows SmartScreen will warn: More info, then Run anyway. Use synthetic data only.

1. Installs for the current user without asking for administrator rights; the folder can be chosen.
2. Start Menu and desktop shortcuts appear with the app icon; the app launches from the Start Menu.
3. Settings shows Version 1.0.0, "Installed app", data folder `%APPDATA%\AI Lead Desk`.
4. With the network off: add a lead, log a call, set a reminder a few minutes ahead.
5. Minimise: the Windows notification appears with the app's name, and clicking it opens the lead.
6. Close the app: no `AI Lead Desk` process stays in Task Manager. Nothing new in Startup apps or Task Scheduler.
7. Reopen: the data is there; a reminder that fell due meanwhile is shown as missed.
8. Back up and restore through the real folder and file dialogs; try Print on a report.
9. Update: run the installer again over the installed app (or a build with a higher version): data is kept.
10. Uninstall from Windows Settings: the program and shortcuts go, `%APPDATA%\AI Lead Desk` stays. Reinstall: the data is back.

## Independent test of KI-16 to KI-19 and Phases 9-10

Tested at `c0ffc1a` on 2026-12-11. New tests: `restore-independent.test.ts` and `settings-effects-independent.test.ts`. `npm run check`: 391 pass, 2 expected fail (KI-20, KI-21). `npm run test:e2e`, `test:electron`, `pack`, `pack:smoke` pass.

Built app driven with Playwright, temp data folder, file dialogs, clipboard and notifications faked, window off-screen:

| Check | Result |
| --- | --- |
| KI-16 and KI-17 (end-to-end test), KI-18 and KI-19 (automated tests) | PASS |
| Backup: saved and checked, repeated backups get new names, cancel does nothing, unwritable folder explained | PASS |
| Restore refuses text, empty, damaged, cut-short, other-program, newer-version files and the live database; data unchanged | PASS |
| Restore of a good backup: counts shown, cancel changes nothing, automatic pre-restore copy holds the replaced data | PASS |
| Restore of schema 1 and schema 3 backups (made by stripping a current one) | PASS |
| Restore that really fails (database held open by another program): message, data unchanged, saving still works | PASS |
| After restore: saving works, a new reminder alerts, data survives restart | PASS |
| Restore of a read-only backup file | FAIL (KI-20) |
| Rollback with a leftover file from an earlier restore (automated, simulated failure) | FAIL (KI-21) |
| Built-in statuses and outcomes cannot be renamed, removed or taken as a new name; blank and duplicate names refused | PASS |
| Rename status and source: leads, timeline, filters follow; dashboard cards unchanged | PASS |
| Remove a value in use: asks, leads keep it, filters still offer it, lead stays editable | PASS |
| Rename a custom call outcome: saved calls keep the old name and stay filterable | PASS |
| Removing the "Call" follow-up category: follow-up after a call preselects another and saves | PASS |
| Rename onto a removed name still in use | FAIL (KI-22) |
| Import with locked names in other capitals; renamed or removed statuses refused | PASS |
| Date and time formats on My Leads, Calls and Dashboard; kept after restart | PASS |
| Reminder lead time of 1 hour: new follow-up's reminder is 1 hour early, earlier ones unchanged | PASS |
| Window crash: message shown, Reload brings the app back, Close the app quits, data kept | PASS |
| Unpacked packaged app: all pages, add status and lead, change date format, kept after restart | PASS |
| Installer and uninstaller, real file, folder and print dialogs, real Windows notification, backup and restore in the packaged exe, the "page could not be displayed" screen | NOT TESTED |

## Final audit (qa-auditor)

Audited at `1fceac4` on 2026-12-11 against section 19 of the specification, the user's own list and KI-20 to KI-22. Earlier rounds were not repeated. New tests: `tests/e2e/audit.spec.ts` (built app, temp data folder, dialogs, clipboard, notifications and printing faked, window off-screen) and `tests/integration/lead-flag-filters.test.ts`.

| Area | Check | Result |
| --- | --- | --- |
| Launch | Built app starts with a temp data folder; packaged smoke | PASS |
| Electron security | contextIsolation on, nodeIntegration off, sandbox on, no webview; no `require`, `process` or `ipcRenderer` in the page; `window.api` frozen; CSP `default-src 'self'` without `unsafe-eval`; a remote script is blocked; `window.open` and navigating to a website do nothing; malformed IPC input refused with a plain message | PASS |
| Offline | No request left the app during the whole audit run | PASS |
| Leads | Create four leads; duplicate by mobile in another format is detected and not saved | PASS |
| Bulk status update | Two leads set to Not Interested at once; status filter lists exactly them | PASS |
| Lead filters (user's list) | Status covers Not Interested, Converted, Meeting Scheduled. DNP, follow-up pending, follow-up overdue and meeting scheduled were missing; added (see fixes). All combine with each other and with status, in the page and in the database | FAIL, fixed, PASS |
| Calls and DNP | DNP, Connected and Interested calls; two DNP calls kept as two records | PASS |
| Follow-ups | LinkedIn follow-up with reminder counted as pending on the dashboard | PASS |
| Meetings | Completed meeting recorded; outcome refused before the meeting time with a clear message; upcoming meeting counted as scheduled | PASS |
| Activities | LinkedIn and email records counted on the dashboard and in the activity report | PASS |
| Dashboard | Cards equal the records (total 4, calls 4, DNP 2, pending 1, overdue 0, meetings 1, LinkedIn 1, email 1, contacted 4). "DNP calls" opens Calls filtered to the 2 DNP calls; "LinkedIn activities" opens the activity list filtered to LinkedIn | PASS |
| EOD | Day metrics: 4 new leads, 4 calls, 2 DNP, 2 connected, 1 email, 1 LinkedIn, 1 meeting completed; nothing counted twice | PASS |
| Print-friendly reports | Print button on Reports calls the print function (real print dialog not opened) | PASS |
| KI-20 | Restore from a read-only backup in the built app: succeeds, no working copy left, app restarts with the restored data | PASS |
| KI-21 | Code reviewed: rollback only puts back a database this restore moved aside; covered by `restore-independent.test.ts` | PASS |
| KI-22 | Renaming a status to a removed name still on leads (other capitals) is refused with a "merge" message | PASS |
| Restart | Data, follow-up and dashboard figures survive restore and restart | PASS |
| Full workflow (spec section 17) | `workflow.spec.ts`: import, DNP and connected call, follow-up, close, reopen after due, missed reminder, complete, EOD, backup, restore (after the fixes) | PASS |
| Tests | `npm run check` (398 pass), `npm run test:e2e` (2 pass), `npm run dist`, `pack:smoke` after the fixes | PASS |
| Installer and uninstaller, clean-machine install, Start Menu, real Windows notification and print dialog | Not run, by instruction | NOT TESTED |
| Documentation | User guide is a stub (18 lines); `docs-writer` has not run yet | FAIL (pending) |

## Independent test of Version 1.1 (2026-12-17)

All with synthetic files in temporary folders, the built app, `AI_LEAD_DESK_DATA_DIR` set to a temporary folder (`tests/e2e/app.ts` refuses anything else) and the file dialogs faked. Nothing outside the project and the temporary folders was opened.

| Area | Check | Result |
|---|---|---|
| Import | 26 sheets (and 11 unusable files) through the wizard, every saved lead compared field by field (`import-sheets.spec.ts`): old nine columns with notes in unheaded columns, sales-database export, Phone 1/2/Alternate, Full Name, banner and blank rows, messy headings, no heading row, 22 phone formats, same person on several rows, CSV with BOM/semicolon/accents/non-Latin/quotes/line breaks (also Windows-1252 and UTF-16), two-sheet workbooks, link cells, CRM export, camelCase, local-style headings, two emails and HQ phone, blanks and placeholders | PASS after KI-25, KI-26, KI-27 were fixed; KI-30 to KI-35 open |
| Import limits | 10,000 rows (CSV and xlsx) import in order, all fields right, in about 2-3 s; 10,001 refused with the limit message; empty, headings-only, text renamed .xlsx, binary renamed .csv, 150 columns, over 10 MB, .xls, .txt each refused with a plain message | PASS |
| Import again | The same file again changes nothing; "Update" fills a blank alternative number and a blank email only | PASS |
| Delete selected / one upload / all / reset | Counts in the dialog equal what is removed; a backup is made first and holds the old data; restoring it returns leads, calls, follow-ups, reminders and meetings; wrong words keep the button disabled; deleting the last lead of the last page shows the remaining page | PASS |
| Reminders of deleted leads | A reminder 22 s away for a deleted lead never alerts; the same for a kept lead does (one notification) | PASS |
| Single call | `window.api.calls` has only create, list and filterOptions; the call dialog has no delete or edit; the Delete key does nothing | PASS |
| Reset | Settings (including a new status) and templates survive; import, call, dashboard, reports and end of day work straight after | PASS |
| Lists | 100 by default, 100/250/500/1000 on Leads, Calls, Follow-ups, Reminders, Meetings; file order across pages and sizes; sorting by name and back to sheet order; blank cells blank | PASS after KI-28 and KI-29 |
| 1000 rows | Leads 0.4 s, Calls 0.4-0.5 s, Reminders 0.5 s, Follow-ups 1.2 s, Meetings 1.4 s to show; worst frame while scrolling 17-55 ms, no long tasks | PASS |
| Not tested | Real Windows file dialogs and print dialog (by the rules); the installed app and installer | NOT TESTED |

Tests added: `tests/unit/import-qa.test.ts` (9), `tests/e2e/import-sheets.spec.ts` with `import-sheets.ts` (38 tests; case 15 is expected to fail until KI-33 is fixed), `tests/e2e/delete-reset-qa.spec.ts` (2), `tests/e2e/lists-qa.spec.ts` (2). `npm run check`: 47 files, 576 tests pass. All 47 Playwright tests pass, and so does `npm run test:electron`.
