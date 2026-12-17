# AI Lead Desk

A personal, local-first desktop CRM for Windows 11, built for a cold-calling and lead-generation workflow: leads, call logs (including DNP attempts), follow-ups, reminders, meetings, email/WhatsApp templates and end-of-day (EOD) reports.

> **Status: version 1.1 features are built in the development build.** Leads and companies, Excel/CSV import (any sheet layout, two phone numbers, Remarks saved as notes), upload history, deleting leads and resetting the app, lists of 100 to 1000 rows per page in sheet order, calls and DNP, follow-ups, reminders, meetings, templates, dashboard, reports and end-of-day summary, settings, and backup and restore are in place. The 1.1.0 Windows installer is built and the packaged app starts correctly (smoke test). Installing 1.0.0 was tested on one Windows 11 computer; the 1.1.0 installer has not been run yet, and uninstalling has **not been tested** on any computer. See [docs/DEVELOPMENT_PROGRESS.md](docs/DEVELOPMENT_PROGRESS.md) and [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md).

## For the user

- **Installing:** [docs/INSTALLATION.md](docs/INSTALLATION.md) (includes troubleshooting).
- **Using the app day to day, including backup and restore:** [docs/USER_GUIDE.md](docs/USER_GUIDE.md).
- **Demo walkthrough, with screenshots and video:** [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md).

## Principles

- Runs fully offline. All data lives in a local SQLite database in the Windows user-data folder.
- No paid services, no cloud database, no login, no LLM/API calls. Version 1.1 contains no AI. Remarks from an import are saved as lead notes; nothing reads or judges them. A local AI module is planned for later and is not built.
- Nothing is sent automatically (no auto email, WhatsApp, LinkedIn, telephony or call recording). Activities are logged manually.
- Architecture keeps a clean boundary so a local AI module (e.g. Ollama) can be added later without touching core features.

## Stack

Electron · React · TypeScript · Vite · Tailwind CSS · Lucide icons · SQLite via better-sqlite3 · Recharts · Zod · date-fns · Electron Builder. Exact versions are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Repository layout

```text
electron/   main process, preload bridge, IPC handlers
src/        React renderer (pages, components, hooks, services)
database/   connection, migrations, schema, seed (dev/test only)
shared/     types, Zod schemas and constants used by both sides
tests/      unit, integration and end-to-end tests
docs/       project documentation
assets/     icons and installer resources
```

## Documentation

| File | Purpose |
|---|---|
| [PRODUCT_SPECIFICATION.md](docs/PRODUCT_SPECIFICATION.md) | What the product must do (requirements) |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Architecture, dependencies, phased plan, risks, as-built decisions |
| [DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | SQLite schema, migrations, history rules |
| [INSTALLATION.md](docs/INSTALLATION.md) | Installing, uninstalling, where the data is, troubleshooting, and developer setup |
| [USER_GUIDE.md](docs/USER_GUIDE.md) | End-user guide: daily use, backup and restore, limitations |
| [TESTING.md](docs/TESTING.md) | Test strategy and results |
| [DEVELOPMENT_PROGRESS.md](docs/DEVELOPMENT_PROGRESS.md) | Log of completed work |
| [KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md) | Open problems and limitations |

## Getting started (developers)

Requires Windows 10/11 x64 and Node.js 22.12 or newer (developed on Node 24.16). No C++ build tools are needed: the SQLite driver ships a prebuilt binary that works in both Node and Electron.

```powershell
npm install
npm run dev
```

The first `npm run dev` downloads the Electron runtime (about 100 MB) if it is not already present.

### npm scripts

| Script | What it does |
|---|---|
| `npm run dev` | Starts the app with hot reload (Vite dev server + Electron). Data goes to `%APPDATA%\AI Lead Desk Dev`. |
| `npm run build` | Builds main, preload and renderer into `out/` |
| `npm start` | Runs the last build from `out/` (production mode, no hot reload) |
| `npm run typecheck` | TypeScript checks for all code |
| `npm run lint` | ESLint |
| `npm test` | Unit and database integration tests (Vitest, temporary databases) |
| `npm run test:watch` | Vitest in watch mode |
| `npm run check` | typecheck + lint + test |
| `npm run test:electron` | Headless smoke test of the built app inside Electron (run `npm run build` first) |
| `npm run test:e2e` | Builds the app and runs the Playwright end-to-end test (temp data folder, about 2 minutes) |
| `npm run pack` | Builds and packages an unpacked app in `release\win-unpacked` (quick packaging test, no installer) |
| `npm run pack:smoke` | Headless smoke test of the packaged exe (run `npm run pack` first) |
| `npm run dist` | Runs all checks, then builds the Windows NSIS installer into `release\` |

### Using a separate data folder

Set `AI_LEAD_DESK_DATA_DIR` to point the app at any folder, e.g. for trials or testing. The real database is never touched. Details in [docs/TESTING.md](docs/TESTING.md).

```powershell
$env:AI_LEAD_DESK_DATA_DIR = "$env:TEMP\ald-trial"; npm run dev
```
