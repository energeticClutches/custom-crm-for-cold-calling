# Known Issues

## Open

### Bugs found testing Phases 3-4 (2026-12-11)

Not yet fixed. Each of KI-7 to KI-12 has an `it.fails` test in `tests/integration/leads-independent.test.ts`; change it to `it` when fixed.

- **KI-6 (medium): the lead list search box drops typed characters.** Open My Leads and type `Bulk Lead 112` into Search at an ordinary pace, about a quarter of a second between some keys. Result: text such as `Bl ed12`. With uneven gaps of 150-350 ms, 7 of 10 attempts lost characters. Likely cause: `src/pages/Leads/SearchBox.tsx` copies the value coming back from the address bar over whatever has been typed since. The top bar search and the company search are not affected.
- **KI-7 (medium): phone numbers in an exported CSV are damaged when Excel opens it.** Checked in Microsoft Excel: `+91-90000-00001` is calculated and shows `-89910`; `+1-202-555-0100` shows `-856`; `+919000000011` shows `9.19E+11`; `09000000012` loses its leading zero. Saving from Excel makes this permanent, and importing that file then rejects the `9.19E+11` row. `guardCsvCell` (`electron/services/spreadsheet.ts`) deliberately leaves values made of `+ - . ( )`, digits and spaces unprefixed. The `.xlsx` export is not affected.
- **KI-8 (low): an import update drops a new note that already appears inside the old notes.** Lead notes `Do not call before 5 pm`; import the same person with notes `call` and choose Update. Result: "Nothing to update", the note is not added. Cause: `before.includes(after)` in `electron/services/import/run.ts`.
- **KI-9 (low): an import update can make notes too long to edit.** Lead with 6,000 characters of notes; update by import with another 6,000. The lead now has 12,001, and every later save in the edit form fails with "Use 10000 characters or fewer" until the notes are cut.
- **KI-10 (low): search is case-sensitive for accented letters.** With a lead `Élodie Brûlé`, searching `élodie` finds nothing; `Élodie` finds it. SQLite `LIKE` ignores case for A-Z only.
- **KI-11 (low): a restored lead can belong to an archived company.** Archive a company's only lead, archive the company, restore the lead. The company stays archived (hidden from the company list) with an active lead. Importing a new lead into an archived company does the same, with a warning.
- **KI-12 (low): the import confirmation overstates updates.** With "Update the saved lead", rows that match but have nothing new are counted: "3 saved leads will be updated", then the result shows 1 updated.
- **KI-13 (low): notifications cover the form buttons.** At 1344 px wide, a toast in the bottom right corner sits on top of Cancel and Save at the end of the lead form for 4-8 seconds, so clicks on them do nothing until it goes.

### Waiting for the user

- **A stray development database has the old lead statuses.** On 2026-12-11 a faulty test script started the app without `AI_LEAD_DESK_DATA_DIR`, which created `%APPDATA%\AI Lead Desk Dev`. Its database is empty (no leads or other records) but holds the earlier default status list, and the app never overwrites saved settings. Deleting that folder makes `npm run dev` start fresh with the correct list. It has been left in place. The installed app's folder is not affected.

### To decide in Phase 5

- Call log rows cannot be deleted, but the database does allow `UPDATE` (including `call_outcome`). The specification says call attempts are "never overwritten", so the calls module should either not offer editing or limit it to notes.

### Planned gaps and limitations

- **CRM modules not built yet.** Dashboard, Calls, Follow-ups, Reminders, Meetings, Templates and Reports show an "is not available yet" message (Phases 5-8). Settings is read-only (editing, including the status and source lists, in Phase 9).
- **No notification bell yet.** It arrives with reminders (Phase 6).
- **"Last contacted" and "Next follow-up" are always empty** until calls (Phase 5) and follow-ups (Phase 6) exist.

### Leads, import and export

- **Phone numbers are compared on their last 10 digits**, so `+91 90000 00001` and `09000000001` match. Two numbers that differ only in country code would also be flagged. A flag never changes or merges anything.
- **Old Excel `.xls` files are not supported.** Save as `.xlsx` or CSV.
- **Import limits:** 10,000 rows, 100 columns, 10 MB, one sheet at a time.
- **Dates in imported text are read day first** (05/12/2026 is 5 December) unless the date format setting is `MM/dd/yyyy`.
- **An import does not overwrite saved company details.** Updating a lead only fills a company's blank fields; differences are listed as warnings in the results.
- **Closing the app window discards a half-filled form without asking.** Moving to another page inside the app does ask.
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
