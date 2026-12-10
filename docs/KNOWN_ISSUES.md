# Known Issues

## Open

### Bugs found by testing Phases 1-2 (2026-12-11)

- **KI-1 (medium): `INSERT OR REPLACE` overwrites protected history.** Activities, call logs, and leads that have no child rows can be silently replaced, bypassing the delete triggers. No app code uses REPLACE today.
  Reproduce: insert an activity with `id = 1`, then run `INSERT OR REPLACE INTO activities (id, ...) VALUES (1, ...)` with a new title. It succeeds and the original is gone.
  Cause: SQLite fires delete triggers for REPLACE only when `PRAGMA recursive_triggers` is ON; `database/db.ts` does not set it. Turning it on blocked all three cases in a probe.
  Tests: `tests/integration/history-replace.test.ts` (change `it.fails` to `it` once fixed).
- **KI-2 (low): a non-dismissible dialog closes on the second Escape.** `Modal` with `dismissible={false}` (for example `ConfirmDialog` while `busy`) stays open on the first Escape and closes on the second. The parent still has `open = true`, so the dialog cannot be opened again until that state is reset. No page uses a busy dialog yet.
  Reproduce: render `ConfirmDialog` with `open` and `busy`, press Escape twice.
  Cause: Chromium lets a page cancel a `<dialog>` close request only once without a new user interaction, and `src/components/ui/Modal.tsx` does not handle the resulting `close`.
- **KI-3 (low): a database from a newer app version gives a generic startup message.** The box says only "The database could not be opened"; the useful text ("created by a newer version... Update the app") goes to the log only. The database is correctly left unchanged.
  Reproduce: add a row with `version = 99` to `schema_migrations` in a test data folder and start the app.
- **KI-4 (low): an unusable data folder shows a raw stack trace.** Spec section 16 says users never see one.
  Reproduce: set `AI_LEAD_DESK_DATA_DIR` to the path of an existing file and start the app: "A JavaScript error occurred in the main process ... EEXIST". Cause: `fs.mkdirSync` runs unguarded at the top of `electron/main/index.ts`.
- **KI-5 (trivial): `ConfirmDialog` focuses the X button, not Cancel**, when it opens (`autoFocus` is applied before `showModal()`). Enter still cancels, so nothing destructive happens.

### To decide in Phase 5

- Call log rows cannot be deleted, but the database does allow `UPDATE` (including `call_outcome`). The specification says call attempts are "never overwritten", so the calls module should either not offer editing or limit it to notes.

### Planned gaps and limitations

- **CRM modules not built yet.** Dashboard, My Leads, Calls, Follow-ups, Reminders, Meetings, Templates and Reports show an "is not available yet" message (Phases 3-8). Settings is read-only (editing in Phase 9).
- **Top bar is incomplete on purpose.** Global search, the notification bell and quick-add are not shown until the leads (Phase 3) and reminders (Phase 6) modules exist, because they would do nothing. The top bar currently has the page title and the app menu (Open data folder, About).
- **No application icon.** The packaged app uses Electron's default icon (`assets/` has no `.ico` yet). Needed before the installer in Phase 10.
- **Installer not verified.** `npm run dist` is configured (NSIS, per-user, keeps data on uninstall) but has not been built or installed yet; only the unpacked package (`npm run pack`) was tested. Phase 10.
- **Unsigned build.** Windows SmartScreen will warn when the installer is run. Code signing costs money and is out of scope.
- **Dev-mode CSP is looser** than production (inline scripts and a localhost WebSocket are allowed for Vite hot reload). Production builds use the strict policy; covered by `tests/unit/csp.test.ts`.
- **Renderer error boundary covers the whole app.** If a page crashes, the whole window shows the error message with "Try again" (the sidebar is hidden while it is shown). Per-page boundaries can be added as modules arrive.
- **Low free memory** on the development machine (about 2 GB free of 15.8 GB at inspection). Builds and packaging worked, but closing other apps during Phase 10 E2E runs is advisable.

## Resolved

- **better-sqlite3 and missing C++ Build Tools (risk R1/R2).** Resolved in Phase 1: better-sqlite3 13.2.0 ships N-API prebuilt binaries that load in Node 24 and Electron 45 without compiling. No Build Tools needed.
