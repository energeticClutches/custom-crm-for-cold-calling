# Known Issues

## Open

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

Bugs found by testing Phases 1-2, fixed on 2026-12-11:

- **KI-1: `INSERT OR REPLACE` could overwrite protected history.** Every connection now sets `PRAGMA recursive_triggers = ON`, so the delete triggers fire for REPLACE. Covered by `tests/integration/history-replace.test.ts`.
- **KI-2: a busy dialog closed on the second Escape.** `Modal` blocks Escape while it is not dismissible and keeps itself in step if the browser closes the dialog anyway. Checked in the running app (stays open after repeated Escape).
- **KI-3: a newer-version database gave a generic message.** The startup box now says the database was created by a newer version and to update the app. Checked with the built app.
- **KI-4: an unusable data folder showed a stack trace.** The app now shows a plain message naming the folder and exits. Checked with the built app.
- **KI-5: `ConfirmDialog` focused the X button.** It now focuses Cancel. Checked in the running app.

Earlier:

- **better-sqlite3 and missing C++ Build Tools (risk R1/R2).** Resolved in Phase 1: better-sqlite3 13.2.0 ships N-API prebuilt binaries that load in Node 24 and Electron 45 without compiling. No Build Tools needed.
