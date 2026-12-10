# Development Progress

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
