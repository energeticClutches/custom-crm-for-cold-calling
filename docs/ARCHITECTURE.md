# Architecture and Implementation Plan

> **Status: approved by the user on 2026-12-10**, including the extra dependencies react-router, exceljs, papaparse and electron-vite. Phases 1 and 2 are implemented; section 7 records what was decided while building them. Later phases are still plans.

## 1. Environment (inspected 2026-12-10)

| Item | Found |
|---|---|
| OS | Windows 11 Home Single Language, 64-bit, build 26300 |
| CPU / RAM | Intel i7-10750H / 15.8 GB (about 2.2 GB free when checked) |
| Disk | 320 GB free on C: |
| Node.js / npm | 24.16.0 / 11.13.0 |
| Git | 2.56.0 |
| VS Code | 1.130.0 |
| Python | 3.14.5 (used by node-gyp if a native rebuild is needed) |
| MSVC C++ Build Tools | **Not found** |
| Project folder | `C:\Users\abcd\Desktop\CRM` (new, was empty) |

## 2. Process architecture

```text
┌───────────────────────────── Electron main process (Node) ─────────────────────────────┐
│ lifecycle.ts  window.ts  notifications.ts                                              │
│ ipc/*.ipc.ts  ──► Zod-validate input ──► services (business logic) ──► repositories  │
│ reminder scheduler (setInterval while app runs)                     │                  │
│                                                            database/db.ts (better-sqlite3)
│                                                            migrations, %APPDATA% db file │
└──────────────▲─────────────────────────────────────────────────────────────────────────┘
               │ ipcRenderer.invoke on a fixed allow-list of channels
┌──────────────┴──────── preload/index.ts (contextBridge) ──────────────┐
│ window.api.leads.create(...), window.api.reminders.snooze(...), ...   │
└──────────────▲────────────────────────────────────────────────────────┘
               │ typed API, no Node, no fs, no SQL
┌──────────────┴──────── React renderer (Vite) ─────────────────────────┐
│ pages/  components/  layouts/  hooks/  services/ (thin wrappers over window.api) │
└───────────────────────────────────────────────────────────────────────┘
shared/  ← types, Zod schemas, constants imported by main, preload and renderer
```

**Key decisions**

1. **All database access stays in the main process.** The renderer only calls named functions exposed by the preload script. Each IPC handler validates its payload with the same Zod schema the form uses (from `shared/schemas`).
2. **Layering in main:** IPC handler → service (business rules, transactions, activity logging) → repository (parameterised SQL). Services are plain TypeScript functions that take a `db` handle, so they can be unit/integration tested without Electron.
3. **Reminder engine** runs in the main process on a 30-second interval while the app is open (including minimised/tray). On startup it runs once immediately to collect reminders that became due while the app was closed and marks them "missed" in the notification centre. Delivery is recorded (`notified_at`) so each reminder alerts once. When the window closes the app quits fully: no background process, no service, no OS scheduled task.
4. **Time:** stored as UTC ISO strings; displayed in local time. Date arithmetic uses date-fns (`addMonths` for calendar months, so Jan 31 + 1 month → Feb 28/29). Reports use local calendar-day boundaries converted to UTC ranges.
5. **History is append-only:** every call, status change, email/WhatsApp/LinkedIn record and follow-up writes an `activities` row inside the same transaction as the main change.
6. **Security:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` for the renderer, strict CSP (`default-src 'self'`), navigation and `window.open` blocked, external links opened only via `shell.openExternal` after an http(s) check. File import/export via `dialog.showOpenDialog`/`showSaveDialog` in main only.
7. **Data location:** `app.getPath('userData')` (`%APPDATA%\AI Lead Desk\`). Never in the install directory. NSIS uninstaller keeps data by default.
8. **Future AI boundary:** an `AiProvider` interface in `shared/` with a `NoopAiProvider` in v1. Not wired into any core flow. A later Ollama provider can be added in its own folder without touching leads, calls, reminders or reports.

**Additions to the section 5.2 structure** (section 7 lists what exists now):
- `electron/services/` for main-process business logic (reminder engine, metrics, import, backup).
- `electron/repositories/` for SQL per table (or keep inside `database/` if preferred).
- `shared/ai/` for the future AI interface.
- Config files at the root in Phase 1: `package.json`, `tsconfig*.json`, `electron.vite.config.ts` (replaces `vite.config.ts`, see below), `electron-builder.yml`, `eslint.config.js`, `.gitignore`.

## 3. Dependencies (approved; installed versions in section 7)

All compatible with Node 24.16.0. Exact patch versions pinned at install.

### Runtime

| Package | Version | Purpose |
|---|---|---|
| react, react-dom | 19.3.x | UI |
| better-sqlite3 | 13.2.x | SQLite driver (requires Node ≥ 22) |
| zod | 4.6.x | Validation shared by forms and IPC |
| date-fns | 4.4.x | Date arithmetic and formatting |
| recharts | 3.11.x | Dashboard and report charts |
| lucide-react | 1.89.x | Icons |
| react-router | latest 7.x | Page routing in the renderer (hash router) — **additional** |
| exceljs | 4.4.x | Read `.xlsx` imports and write Excel report exports — **additional** |
| papaparse | 5.7.x | Robust CSV parsing/writing — **additional** |

### Development

| Package | Version | Purpose |
|---|---|---|
| electron | 45.7.x (bundles Node 24.23, ABI 150) | Desktop runtime |
| typescript | **6.0.x** | Type checking. 7.0 is current, but typescript-eslint supports only `<6.1`, so 6.0 is the safe choice |
| vite | 8.4.x | Bundler |
| electron-vite | 6.0.x | Builds main, preload and renderer with one config and dev hot reload — **additional, recommended** |
| @vitejs/plugin-react | 6.3.x | React support for Vite |
| tailwindcss, @tailwindcss/vite | 4.3.x | Styling |
| electron-builder | 26.18.x | NSIS Windows installer |
| @electron/rebuild | 4.2.x | Rebuilds better-sqlite3 against Electron's ABI (electron-builder also calls it via `install-app-deps`) |
| vitest | 5.1.x | Unit and integration tests |
| @playwright/test | 1.65.x | End-to-end tests driving the Electron app |
| eslint, typescript-eslint, eslint-plugin-react-hooks | eslint 10.x | Linting |

Possible later, only if needed and with explanation first: `@tanstack/react-table` (table sorting/pagination) — otherwise tables are built in-house.

**Not included:** any AI SDK, Ollama, cloud SDK, auth library, ORM.

## 4. Phased implementation plan

Each phase ends with: type check, lint, relevant tests, running the app, updating DEVELOPMENT_PROGRESS.md, and a Git commit.

| Phase | Scope | Main tests |
|---|---|---|
| **1. Scaffold and secure shell** | package.json, TS configs, electron-vite, Tailwind, ESLint, Vitest; Electron window with secure settings and CSP; preload bridge with one `app.getInfo` call; sidebar + top bar layout with empty pages; **prove better-sqlite3 loads inside Electron** in dev and in a test package | App launches; security flags asserted; better-sqlite3 opens a DB in Electron |
| **2. Database foundation** | db.ts (WAL, foreign keys), migration runner, full schema migration, settings defaults, repositories, test-DB helper, dev-only seed | Migrations, FK enforcement, CRUD per table |
| **3. Leads and companies** | Create/edit form, companies, list with search/sort/filter/pagination, profile page with timeline, archive, normalisation and duplicate detection | Validation, normalisation, duplicates, lead CRUD |
| **4. Import and export** | CSV/XLSX wizard (preview, mapping, row validation, duplicate choices, results, error report), lead export | Header/row validation, duplicate handling, bad files |
| **5. Calls and activities** | Call logging, outcomes from settings, call history filters, activity logging for email/WhatsApp/LinkedIn/notes | Calls never overwritten, activity rows written |
| **6. Follow-ups and reminders** | Follow-up views and actions; reminder engine, quick schedules, snooze, missed-reminder recovery, Windows + in-app notifications, notification centre | Date maths (month-end, leap year, DST), status calc, no duplicate alerts, restart recovery |
| **7. Meetings and templates** | Meetings with reminders; email/WhatsApp templates with placeholders, preview, copy | Placeholder filling, missing-field flags |
| **8. Dashboard and reports** | Metric cards (clickable), charts, EOD generator with editable narrative, date filters, CSV/Excel/print export | Metrics and EOD on synthetic data, day boundaries |
| **9. Settings, backup and restore** | Formats, theme, configurable lists, backup (SQLite online backup API), integrity check, restore with pre-restore backup | Backup/restore round trip, integrity failure |
| **10. Hardening, E2E and packaging** | Error logging, Playwright full workflow, NSIS installer, install/uninstall/update data checks, final docs | Full E2E on packaged build |

## 5. Technical risks

| # | Risk | Mitigation |
|---|---|---|
| **R1** (resolved, see section 7) | **better-sqlite3 native module vs Electron ABI on Windows.** It must be compiled for Electron's ABI (150), not system Node's. If no prebuilt binary is downloadable for Electron 45 / win32-x64, it compiles from source, which needs **Visual Studio Build Tools with the "Desktop development with C++" workload — not installed on this machine.** | Phase 1 tests this first, before any feature work. Run `electron-builder install-app-deps` (or `@electron/rebuild`) in `postinstall`. If compilation is needed, you would install VS Build Tools 2022 (free, several GB). Fallback: pin an Electron major for which a prebuilt exists. I will ask before installing system software. |
| R2 (resolved, see section 7) | Native module and Vitest: tests run under system Node (ABI of Node 24.16), the app under Electron. Same `.node` file can't serve both. | Run integration tests with `ELECTRON_RUN_AS_NODE=1` using Electron's Node, or rebuild per target in scripts. Decided in Phase 1/2. |
| R3 | Packaging: native `.node` must be outside the asar archive. | `asarUnpack: ["**/*.node"]` in electron-builder config; test the installed build. |
| R4 | TypeScript 7 / very new tool majors may break plugins. | Pin TS 6.0.x and versions in this table; upgrade deliberately. |
| R5 | Windows toast notifications need an AppUserModelID and a Start Menu shortcut; in dev they may not appear. | Call `app.setAppUserModelId`; always show in-app notification too; verify on the installed build. |
| R6 | Timer throttling when minimised. | Scheduler lives in the main process (not throttled like renderer timers); `backgroundThrottling` irrelevant to it. |
| R7 | Time zones/DST/month-end errors in reports and reminders. | UTC storage, date-fns calendar arithmetic, dedicated unit tests. |
| R8 | Excel parsing edge cases (merged cells, dates as serial numbers, phone numbers as floats). | exceljs cell-type handling, treat phone columns as text, show preview before import. |
| R9 | Restoring a backup while DB is open. | Close connection, copy pre-restore backup, verify with `PRAGMA integrity_check`, swap file, reopen; on failure roll back. |
| R10 | Low free RAM (about 2 GB at check). | Close heavy apps during builds/E2E runs. |
| R11 | Unsigned installer triggers Windows SmartScreen warning. | Expected for a personal app; documented in INSTALLATION.md. Code signing would cost money, so out of scope. |

## 6. Decisions

1. Plan approved on 2026-12-10.
2. Visual Studio Build Tools: **not needed.** better-sqlite3 13.2.0 ships N-API prebuilt binaries (section 7).
3. react-router, exceljs, papaparse and electron-vite: approved.

## 7. As built (Phases 1-10)

**Installed versions** (pinned exactly in `package.json`, checked on npm on 2026-12-10): electron 45.7.0, better-sqlite3 13.2.0, electron-vite 6.0.0, vite 8.4.2, @vitejs/plugin-react 6.3.1, react / react-dom 19.3.1, react-router 7.18.7 (latest 7.x; 8.x exists but the plan named 7), typescript 6.0.3, typescript-eslint 8.75.0, eslint 10.16.0, eslint-plugin-react-hooks 7.1.1, tailwindcss / @tailwindcss/vite 4.3.5, vitest 5.1.2, electron-builder 26.18.0, zod 4.6.7, date-fns 4.4.0, recharts 3.11.3, lucide-react 1.89.0, exceljs 4.4.0, papaparse 5.7.1. `@electron/rebuild` was not installed (not needed, see below). `@playwright/test` is left for Phase 10.

**R1 and R2 resolved: better-sqlite3 needs no compiler and no rebuild.** Version 13.2.0 bundles N-API prebuilds (`prebuilds/win32-x64.node`). N-API binaries are ABI-stable, so the same file loads in system Node 24.16 (Vitest) and in Electron 45.7.0 (Node 24.23, ABI 150), in development and in the packaged app. Proven by `scripts/sqlite-probe.cjs`, `npm run test:electron` and `npm run pack:smoke`. electron-builder runs with `npmRebuild: false`.

**Build layout.** electron-vite builds three targets: `electron/main/index.ts` to `out/main/index.js` (CommonJS); `electron/preload/index.ts` to `out/preload/index.js` (one CommonJS file with no runtime requires, as sandboxed preloads need); `src/index.html` to `out/renderer/` (minified). `package.json` has no `"type": "module"`, so the ESLint config is `eslint.config.mjs`.

**Dependency split.** Only packages the main process loads at runtime are in `dependencies` (better-sqlite3, zod, date-fns, exceljs, papaparse); they ship inside the installer. Renderer-only packages (react, react-dom, react-router, recharts, lucide-react) are `devDependencies` because Vite bundles them into `out/renderer`. If later main-process code imports a `devDependency`, Vite bundles it, so it still works.

**Folders in use.** `database/`: `db.ts` (connection and pragmas), `migrate.ts` (runner), `migrations/NNN_name.ts` (SQL as TypeScript strings so they are bundled), `repositories/` (SQL per table), `index.ts` (`initializeDatabase`). `electron/ipc/`: the registry plus one `<module>.ipc.ts` per module. Main-process business services for later phases go in `electron/services/`.

**IPC pattern for every later module**
1. Add the channel name to `shared/constants/ipc.ts`.
2. Add its Zod input schema to `shared/schemas/ipc.ts` (TypeScript requires one per channel).
3. Add the typed function to `AppApi` in `shared/types/api.ts` and expose it in `electron/preload/index.ts` with `ipcRenderer.invoke(IPC_CHANNELS.x, input)`.
4. Register the handler in `electron/ipc/<module>.ipc.ts` with `registry.register(channel, handler)` and call that from `electron/main/index.ts`. The registry rejects channels not on the allow-list, calls from anything other than the app's own top-level page, extra arguments and invalid payloads. It returns `{ ok: true, data }` or `{ ok: false, error }`, passes `AppError` messages through, and replaces any other error with a generic message (details go to the log).
5. In the renderer, add a wrapper in `src/services/api.ts`; `unwrap` throws `ApiCallError` carrying the safe message and field errors.

**Security as built.** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, `webviewTag: false`; no window menu; DevTools disabled in the packaged app; pop-ups denied (http, https and mailto links open in the default browser); navigation away from the app page blocked; all permission requests denied; single-instance lock. The CSP is injected into `index.html` at build time from `electron/main/csp.ts`: production allows only `'self'` scripts, no eval, no remote hosts, no objects, frames or form posts. Development additionally allows the inline React refresh preamble and a localhost WebSocket. Packaged builds set Electron fuses: RunAsNode off, NODE_OPTIONS off, inspect arguments off, load app only from asar, cookie encryption on.

**Data folder** (`electron/main/paths.ts`). `AI_LEAD_DESK_DATA_DIR` wins when set. The installed app uses `%APPDATA%\AI Lead Desk`. A development run (`npm run dev`, `npm start`) uses `%APPDATA%\AI Lead Desk Dev`, so development never opens an installed copy's database. Inside the folder: `ai-lead-desk.db`, `logs/main.log`, and `backups/` for pre-migration safety copies.

**Top bar.** Page title, global lead search, quick-add and an app menu (Open data folder, About). `AppLayout` passes search, quick-add and the notification bell through the `TopBar` `actions` slot, and mounts the in-app reminder alerts.

**Follow-ups and reminders (Phase 6).**
- `electron/services/followups.service.ts` and `reminders.service.ts`; SQL in `database/repositories/followups.repository.ts` and `reminders.repository.ts`. Every function takes `now`, so tests use an injected clock. Date maths and state rules shared with the renderer live in `shared/utils/schedule.ts`.
- Reusable for meetings: `attachReminder(db, { meetingId }, values, now)` creates or updates the one reminder of a meeting, `moveLinkedReminder` and `finishLinkedReminder` follow it. The engine, alerts and lists need no change.
- `electron/services/reminder-engine.ts` (no Electron imports) runs `recoverMissedReminders` at start, then `deliverDueReminders` every 15 s and at the exact next due time. `electron/main/notifications.ts` turns alerts into Windows notifications and in-app events. Both are stopped on `will-quit`; the app quits when its window closes.
- **Main-to-renderer push:** one fixed channel, `IPC_EVENTS.reminders` (`reminders:event`), carrying `ReminderEvent` (due, missed, open-lead, open-reminders). The preload exposes `window.api.events.onReminderEvent(listener)`, which passes the payload only and returns an unsubscribe function. The security test allows `ipcRenderer.on` only for `IPC_EVENTS` channels.
- Renderer: `src/components/followups/` (bell, notification centre, alerts, forms, tables, time dialogs). `changes.ts` is a small in-page signal so every open list reloads after any change.

**Calls and activity history (Phase 5).**
- `electron/services/calls.service.ts` (`logCall`, `listCalls`) and `activities.service.ts` (`recordActivity` for email, WhatsApp, LinkedIn and notes). Each save writes the record, `leads.last_contacted_at` (not for notes) and the timeline entry in one transaction.
- There is no way to edit or delete a call: no IPC channel, and database triggers refuse it.
- A call saved with "Follow-up needed" offers to add a follow-up or reminder (`LogCallDialog.tsx`).
- Dialog forms use `src/components/activities/FormModal.tsx` (asks before discarding input, shows errors inside the dialog, since notifications sit behind a modal).

**Unsaved input.** A router honours only one blocker, so forms register with `useUnsavedInput(dirty)` (`src/components/ui/`) and the single `LeaveGuard` in the layout asks before any change of page. `FormModal` registers itself: use it for every dialog with typed input, and do not call `useBlocker` elsewhere.

**Meetings and templates (Phase 7).**
- `electron/services/meetings.service.ts` keeps one reminder per meeting through `attachReminder`, `moveLinkedReminder` and `finishLinkedReminder`, and writes the timeline. How long before the meeting it reminds is derived from the two stored times.
- `electron/services/templates.service.ts`; placeholder filling is pure code in `shared/utils/placeholders.ts`.
- Copying goes through the `clipboard:write-text` channel (the page has no clipboard permission).

**Settings, backup and release (Phases 9-10).**
- `electron/services/settings.service.ts` edits the value lists; locked names are in `shared/constants/settings.ts`. Renaming a lead status or source updates the leads; calls and follow-ups keep their old text.
- `electron/services/backup.service.ts`. Services are given one database handle from `database/slot.ts`, which stays valid when a restore replaces the connection. Do not cache prepared statements across calls.
- `@playwright/test` 1.65.0 drives the built app through `tests/e2e/bootstrap.cjs`. The packaged exe cannot be driven this way (its fuses block Node inspection); use the DevTools protocol (`--remote-debugging-port`).

**Dashboard and reports (Phase 8).**
- `database/repositories/reports.repository.ts` (read-only SQL), `electron/services/reports.service.ts` (dashboard, period report, activity list, export) and `eod.service.ts`. The only write is the end-of-day summary into `daily_reports`.
- Periods are local calendar days (`shared/utils/periods.ts`), weeks start on Monday; stored UTC times are compared with the UTC instants of local midnight.
- Each dashboard card is counted by the same repository function as the list it opens.
- Charts use Recharts (`src/components/reports/Charts.tsx`). Printing uses the page itself with `print:` styles.

**Counting rules** (the user sees them under "How these are counted"; defined in `shared/constants/reports.ts`). Each figure comes from one table, so nothing is counted twice.

| Figure | Rule |
| --- | --- |
| Total calls | `call_logs` by call date and time (the timeline's "Call" entries are not counted again) |
| DNP calls | outcome is exactly `DNP` |
| Successful connections | outcome is Connected, Call Back Requested, Interested, Not Interested or Meeting Scheduled. Not DNP, Busy, Switched Off, Number Not Reachable, Wrong Number or any custom outcome |
| New leads added | leads created in the period, archived ones included |
| New leads contacted | leads whose first ever call, email, WhatsApp, LinkedIn record or completed meeting is in the period |
| Interested leads | distinct leads with an Interested call or a status change to Interested in the period (imports do not count) |
| Follow-ups completed | by completion time |
| Follow-ups pending | scheduled in the period and still pending now |
| Follow-up emails / LinkedIn connections | Email / LinkedIn activity records, by their date (every recorded email counts) |
| Meetings scheduled | meetings added in the period, whatever their status now |
| Meetings completed | status Completed, by meeting date |

Dashboard cards: Total, New, Contacted and Interested leads are active (not archived) leads now: all, status `New`, contacted at least once, status `Interested`. Calls, successful connections, DNP, emails and LinkedIn are today's. Pending follow-ups are all pending ones (overdue included); Overdue are pending with a time in the past; Meetings scheduled are open meetings still to be held. Conversion is over active leads now: contacted, reached on a call, has a meeting that was not cancelled, status `Converted`, each as a share of all.

**Leads, companies, import, export (Phases 3-4).**
- Services (`electron/services/`, no Electron imports, so tests call them directly): `leads.service.ts`, `companies.service.ts`, `duplicates.ts`, `export.service.ts`, `spreadsheet.ts`, and `import/` (`read-file`, `analyse`, `run`, `session`).
- File paths never come from the renderer. The main process shows the open/save dialog (`electron/main/file-dialogs.ts`, behind the `FileDialogs` interface in `electron/ipc/dialogs.ts`). An opened import file is held in memory and referred to by a token; `analyse` changes nothing, and `run` re-checks every row and applies them in one transaction.
- History is written through `database/repositories/history.repository.ts` (`insertActivity`, plus the per-lead readers the profile uses). Later modules should add their activity rows through it so they appear on the timeline.
- Renderer: pages in `src/pages/Leads/` (list, forms, companies, `import/`) and `src/pages/LeadDetails/`; shared lead pieces in `src/components/leads/` (duplicate list, unsaved-changes guard, quick-add, global search).
