# AI Lead Desk

A personal, local-first desktop CRM for Windows 11, built for a cold-calling and lead-generation workflow: leads, call logs (including DNP attempts), follow-ups, reminders, meetings, email/WhatsApp templates and end-of-day (EOD) reports.

> **Status: planning only.** No application code has been written yet. The folder structure, Git repository and documentation skeletons exist; everything else below is *planned*, not implemented. See [docs/DEVELOPMENT_PROGRESS.md](docs/DEVELOPMENT_PROGRESS.md).

## Principles

- Runs fully offline. All data lives in a local SQLite database in the Windows user-data folder.
- No paid services, no cloud database, no login, no LLM/API calls. Version 1.0 contains no AI.
- Nothing is sent automatically (no auto email, WhatsApp, LinkedIn, telephony or call recording). Activities are logged manually.
- Architecture keeps a clean boundary so a local AI module (e.g. Ollama) can be added later without touching core features.

## Planned stack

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
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Proposed architecture, dependencies, phased plan, risks |
| [DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | Planned SQLite schema |
| [INSTALLATION.md](docs/INSTALLATION.md) | Dev setup and installer instructions (to be completed) |
| [USER_GUIDE.md](docs/USER_GUIDE.md) | End-user guide (to be written as features ship) |
| [TESTING.md](docs/TESTING.md) | Test strategy and results |
| [DEVELOPMENT_PROGRESS.md](docs/DEVELOPMENT_PROGRESS.md) | Log of completed work |
| [KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md) | Open problems and limitations |

## Getting started

Not yet available. Development commands (`npm install`, `npm run dev`, `npm run build`) will be documented here once Phase 1 is complete.
