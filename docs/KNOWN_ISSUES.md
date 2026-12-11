# Known Issues

## Open

### Bugs found by testing Phases 7-8 (2026-12-11)

- **KI-16 (low): unsaved end-of-day text for an earlier day is thrown away without asking.** Reports > End of day > Yesterday > type in the summary > click the "End of day" tab at the top. Today is shown with no warning; leaving the page then does not ask either, and the typed text is gone. The page only asks when the date is changed with the date controls, and the leave guard ignores a change of only the `?date=` part of the address.
- **KI-17 (low): "Change lead" in the template preview discards typed values without asking.** Templates > Preview and copy > pick a lead > type a missing Company name > "Change lead". The typed value is cleared at once. Likewise a value typed before any lead is picked is cleared when one is picked.
- **KI-18 (low): the generated summary of an earlier day says "today".** Reports > End of day > Yesterday: "Follow-ups: 1 completed, 1 due today still pending." (`writeSummary` in `electron/services/eod.service.ts`). Expected-fail test in `reports-independent.test.ts`.
- **KI-19 (very low): a template containing `{{constructor}}` or `{{__proto__}}` cannot be filled.** `fillTemplate` throws "trim is not a function" (`shared/utils/placeholders.ts`), so the preview would fail; seen in the function, not tried in the app. Expected-fail tests in `placeholders.test.ts`.

### Waiting for the user

- **A stray development database has the old lead statuses.** On 2026-12-11 a faulty test script started the app without `AI_LEAD_DESK_DATA_DIR`, which created `%APPDATA%\AI Lead Desk Dev`. Its database is empty (no leads or other records) but holds the earlier default status list, and the app never overwrites saved settings. Deleting that folder makes `npm run dev` start fresh with the correct list. It has been left in place. The installed app's folder is not affected.

### Planned gaps and limitations

- **Settings is read-only.** Editing, including the status and source lists and the notification settings, comes in Phase 9.

### Follow-ups and reminders

- **Reminders alert only while the app is running** (open or minimised). This is by design: when it is closed nothing runs, and reminders that fell due meanwhile are shown as missed on the next start.
- **Missed reminders get no Windows notification**, only the in-app notice, the bell badge and the Missed tab, since the app is in front when it starts.
- **An in-app alert card is hidden behind an open dialog** until the dialog is closed. The Windows notification and the bell badge are not affected.
- **Snoozing applies to the reminder, not the follow-up.** A snoozed follow-up keeps its scheduled time (and stays Overdue if that has passed); use Reschedule to move the follow-up. A follow-up without a reminder cannot be snoozed, and nothing can be snoozed before it is due.
- **Reminders of archived leads still alert.** Archiving does not cancel anything (nothing is discarded). Completing, snoozing and cancelling still work; adding, editing and rescheduling need the lead restored.
- **"Due" becomes "Overdue" at local midnight** after the alert time; the follow-up Overdue view includes anything whose time has passed today.
- **Not checked on the installed build yet:** that the Windows notification appears in the Action Centre with the app's name (it needs the Start Menu shortcut, risk R5). Phase 10.
- **The reminder lead-time and default-snooze settings** exist with defaults (0 and 10 minutes). The lead time is applied; the default snooze is not used, and neither can be changed until Settings editing (Phase 9).
- **Changing the computer's time zone** while follow-ups exist keeps their exact moment (UTC); they are shown at the new local time.

### Meetings and templates

- **Rescheduling a meeting's reminder moves only the reminder**, not the meeting (the dialog says so). Reschedule the meeting itself under Meetings or on the lead.
- **Completing a meeting's reminder does not complete the meeting.** Record the outcome on the meeting; once its time has passed it is listed under Awaiting outcome.
- **A reminder time that has already passed** (for example "1 day before" a meeting in two hours) is set to the meeting time instead.
- **Meetings cannot be deleted**, only cancelled, so the lead's history stays complete.
- **Template categories are a fixed list**, the same for email and WhatsApp.
- **A deleted template cannot be recovered.**

### Dashboard and reports

- **Some figures depend on exact names.** The New, Interested and Converted figures look for the statuses `New`, `Interested` and `Converted`; DNP and successful connections look for the default call outcomes. A renamed or custom value is not counted. Phase 9 must keep these names fixed or let the user choose which ones count.
- **Lead status distribution and conversion show the present**, whatever period is chosen: past statuses are not stored as snapshots.
- **A past day's pending and upcoming lists show what is still open now.** The activity counts for a past day come from the records; the saved summary text stays as written.
- **An import does not add to "Interested leads"** for a period, even if it brings in or changes a lead with that status.
- **The dashboard's "today" does not roll over at midnight** while it stays on screen; it updates when the page is opened again.
- **The real Windows print dialog has not been tried.** The print layout was checked on screen.

### Calls and records

- **A saved call or record cannot be corrected or removed.** This is deliberate (history is never overwritten). To correct a mistake, add a note.
- **Every call attempt sets "Last contacted"**, including DNP and other unanswered calls. Emails, WhatsApp and LinkedIn records do too; notes do not.
- **Logging a call does not change the lead's status.** Change it on the lead's profile.

### Leads, import and export

- **Some phone numbers show a leading apostrophe when a CSV export is opened in Excel** (for example `'+919000000011` or `'09000000012`). This stops Excel changing them; importing the file removes it. Numbers written with spaces, and the `.xlsx` export, have no apostrophe.
- **The import confirmation can still count one update too many** when two rows each add the same missing detail to one company: the second then has nothing left to change.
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

Bugs found by testing Phases 5-6, fixed on 2026-12-11:

- **KI-14: clicking a reminder notification threw away a half-filled dialog.** Any change of page now asks "Discard what you have entered?" while a form or dialog holds typed input, and every such dialog asks before being closed too (including snooze, reschedule and quick add).
- **KI-15: snoozing a reminder that was not due yet brought it forward.** Snooze is offered, and accepted, only once a reminder is due, overdue or missed. Reschedule changes a future one.

Bugs found by testing Phases 3-4, fixed on 2026-12-11:

- **KI-6: the lead list search box dropped typed characters.** A search coming back from the address bar no longer replaces newer typing (`src/pages/Leads/search-state.ts`). Checked in the running app; the old code failed the same check.
- **KI-7: Excel damaged phone numbers in a CSV export.** Values Excel would change are written with a leading apostrophe, which the import removes. Checked in Microsoft Excel.
- **KI-8: an import update dropped a note whose words were already in the old notes.** A note is now skipped only if the same whole lines are already there.
- **KI-9: an import update could make notes too long to edit.** A note that would not fit in 10,000 characters is not added, and the import result says so.
- **KI-10: search was case-sensitive for accented letters.** Lead, company and contact searches now ignore case in every alphabet.
- **KI-11: a restored lead could belong to an archived company.** Restoring a lead, or importing a new one, restores its company too.
- **KI-12: the import confirmation overstated updates.** Matching rows with nothing new are counted separately.
- **KI-13: notifications covered form buttons.** Pages have room to scroll their last buttons clear, clicks pass through a notification (except its close button), and a repeated message replaces the earlier one. Checked in the running app.

Bugs found by testing Phases 1-2, fixed on 2026-12-11:

- **KI-1: `INSERT OR REPLACE` could overwrite protected history.** Every connection now sets `PRAGMA recursive_triggers = ON`, so the delete triggers fire for REPLACE. Covered by `tests/integration/history-replace.test.ts`.
- **KI-2: a busy dialog closed on the second Escape.** `Modal` blocks Escape while it is not dismissible and keeps itself in step if the browser closes the dialog anyway. Checked in the running app (stays open after repeated Escape).
- **KI-3: a newer-version database gave a generic message.** The startup box now says the database was created by a newer version and to update the app. Checked with the built app.
- **KI-4: an unusable data folder showed a stack trace.** The app now shows a plain message naming the folder and exits. Checked with the built app.
- **KI-5: `ConfirmDialog` focused the X button.** It now focuses Cancel. Checked in the running app.

Earlier:

- **better-sqlite3 and missing C++ Build Tools (risk R1/R2).** Resolved in Phase 1: better-sqlite3 13.2.0 ships N-API prebuilt binaries that load in Node 24 and Electron 45 without compiling. No Build Tools needed.
