# Architecture and Implementation Plan — PROPOSED

> **Status: proposal awaiting approval.** Nothing here is implemented. Versions were checked against the npm registry on 2026-12-10 and will be re-checked at install time in Phase 1.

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

**Proposed small additions to the section 5.2 structure** (created when needed, not now):
- `electron/services/` for main-process business logic (reminder engine, metrics, import, backup).
- `electron/repositories/` for SQL per table (or keep inside `database/` if preferred).
- `shared/ai/` for the future AI interface.
- Config files at the root in Phase 1: `package.json`, `tsconfig*.json`, `electron.vite.config.ts` (replaces `vite.config.ts`, see below), `electron-builder.yml`, `eslint.config.js`, `.gitignore`.

## 3. Dependencies (proposed)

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
| **R1** | **better-sqlite3 native module vs Electron ABI on Windows.** It must be compiled for Electron's ABI (150), not system Node's. If no prebuilt binary is downloadable for Electron 45 / win32-x64, it compiles from source, which needs **Visual Studio Build Tools with the "Desktop development with C++" workload — not installed on this machine.** | Phase 1 tests this first, before any feature work. Run `electron-builder install-app-deps` (or `@electron/rebuild`) in `postinstall`. If compilation is needed, you would install VS Build Tools 2022 (free, several GB). Fallback: pin an Electron major for which a prebuilt exists. I will ask before installing system software. |
| R2 | Native module and Vitest: tests run under system Node (ABI of Node 24.16), the app under Electron. Same `.node` file can't serve both. | Run integration tests with `ELECTRON_RUN_AS_NODE=1` using Electron's Node, or rebuild per target in scripts. Decided in Phase 1/2. |
| R3 | Packaging: native `.node` must be outside the asar archive. | `asarUnpack: ["**/*.node"]` in electron-builder config; test the installed build. |
| R4 | TypeScript 7 / very new tool majors may break plugins. | Pin TS 6.0.x and versions in this table; upgrade deliberately. |
| R5 | Windows toast notifications need an AppUserModelID and a Start Menu shortcut; in dev they may not appear. | Call `app.setAppUserModelId`; always show in-app notification too; verify on the installed build. |
| R6 | Timer throttling when minimised. | Scheduler lives in the main process (not throttled like renderer timers); `backgroundThrottling` irrelevant to it. |
| R7 | Time zones/DST/month-end errors in reports and reminders. | UTC storage, date-fns calendar arithmetic, dedicated unit tests. |
| R8 | Excel parsing edge cases (merged cells, dates as serial numbers, phone numbers as floats). | exceljs cell-type handling, treat phone columns as text, show preview before import. |
| R9 | Restoring a backup while DB is open. | Close connection, copy pre-restore backup, verify with `PRAGMA integrity_check`, swap file, reopen; on failure roll back. |
| R10 | Low free RAM (about 2 GB at check). | Close heavy apps during builds/E2E runs. |
| R11 | Unsigned installer triggers Windows SmartScreen warning. | Expected for a personal app; documented in INSTALLATION.md. Code signing would cost money, so out of scope. |

## 6. Decisions needed from you

1. Approve this plan to start Phase 1.
2. If Phase 1 shows better-sqlite3 must compile from source: OK to install Visual Studio Build Tools 2022 (C++ workload)? I will ask again at that point.
3. Additional dependencies proposed above: react-router, exceljs, papaparse, electron-vite. OK?
