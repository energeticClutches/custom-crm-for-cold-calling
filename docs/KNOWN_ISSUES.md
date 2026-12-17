# Known Issues

## Open

### Waiting for the user

- **A stray development database has the old lead statuses.** On 2026-12-11 a faulty test script started the app without `AI_LEAD_DESK_DATA_DIR`, which created `%APPDATA%\AI Lead Desk Dev`. Its database is empty (no leads or other records) but holds the earlier default status list, and the app never overwrites saved settings. Deleting that folder makes `npm run dev` start fresh with the correct list. It has been left in place. The installed app's folder is not affected.

### Found by the final audit (open)

- **The installer has not been checked on a clean machine** (definition of done). See "Planned gaps" below.
- **Settings stores a theme value but offers no choice.** Light only; dark is optional in the specification.

### Planned gaps and limitations

- **Lists with 1000 rows:** the Leads page shows 1000 rows in about 0.45 s; ticking "select all" or "unselect all" on 1000 rows takes about 0.35 s because every row changes. Ticking one row is instant. The other paged lists redraw all their rows when they change (they have no selection), which is quick enough but not tuned.
- **The lead details page has no "next / previous lead" buttons** (nothing to keep in the same order), and the user guide still says 25, 50 or 100 rows per page until the guides step.

- **No dark theme** (optional in the specification), so Settings offers no theme choice.
- **The installer has not been run.** It is built, but installing, the Start Menu launch, the Windows notification, update and uninstall still need checking with the user's OK (TESTING.md).

### Follow-ups and reminders

- **Reminders alert only while the app is running** (open or minimised). This is by design: when it is closed nothing runs, and reminders that fell due meanwhile are shown as missed on the next start.
- **Missed reminders get no Windows notification**, only the in-app notice, the bell badge and the Missed tab, since the app is in front when it starts.
- **An in-app alert card is hidden behind an open dialog** until the dialog is closed. The Windows notification and the bell badge are not affected.
- **Snoozing applies to the reminder, not the follow-up.** A snoozed follow-up keeps its scheduled time (and stays Overdue if that has passed); use Reschedule to move the follow-up. A follow-up without a reminder cannot be snoozed, and nothing can be snoozed before it is due.
- **Reminders of archived leads still alert.** Archiving does not cancel anything (nothing is discarded). Completing, snoozing and cancelling still work; adding, editing and rescheduling need the lead restored.
- **"Due" becomes "Overdue" at local midnight** after the alert time; the follow-up Overdue view includes anything whose time has passed today.
- **Not checked on the installed build yet:** that the Windows notification appears in the Action Centre with the app's name (it needs the Start Menu shortcut, risk R5). Phase 10.
- **Changing "Follow-up reminders alert"** in Settings applies to follow-ups saved afterwards; existing reminders keep their time until the follow-up is edited.
- **Changing the computer's time zone** while follow-ups exist keeps their exact moment (UTC); they are shown at the new local time.

### Meetings and templates

- **Rescheduling a meeting's reminder moves only the reminder**, not the meeting (the dialog says so). Reschedule the meeting itself under Meetings or on the lead.
- **Completing a meeting's reminder does not complete the meeting.** Record the outcome on the meeting; once its time has passed it is listed under Awaiting outcome.
- **A reminder time that has already passed** (for example "1 day before" a meeting in two hours) is set to the meeting time instead.
- **Meetings cannot be deleted**, only cancelled, so the lead's history stays complete.
- **Template categories are a fixed list**, the same for email and WhatsApp.
- **A deleted template cannot be recovered.**

### Dashboard and reports

- **Custom statuses and call outcomes are not counted** in the New, Interested, Converted, DNP or successful-connection figures. Those names are locked in Settings.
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
- **KI-34 (low, open): two different people sharing one mailbox in one file ("info@") are listed as duplicates, and the default "Skip them" drops the second.** They are not merged; the user can choose "Import as new" per row in the Check step. Sheet: `09-same-person.csv` (Tom Lee).
- **KI-35 (low, open): row-limit and heading details.** (b) The 10,000-row limit counts the span from the first to the last row, blank rows included, so 9,000 rows spread over 10,500 spreadsheet rows are refused with "10,500 rows". (c) A sheet with no heading row cannot have company or title found (nothing to tell them from other text); the Map step says no heading row was found. Part (a), sheets of a workbook, was fixed: see KI-35a below.

### Settings, backup and restore

- **Backups are made only when you press "Back up now".** There is no automatic schedule.
- **A backup is not encrypted.** Anyone who has the file can read the leads in it.
- **Restoring replaces everything, settings included.** The data from before is saved in the `backups` folder inside the data folder; these copies are never deleted automatically.
- **Renaming a call outcome or follow-up category** does not change records already saved (call history is permanent).
- **The uninstaller always keeps your data.** To remove it, delete `%APPDATA%\AI Lead Desk` yourself.

### Other

- **Unsigned build.** Windows SmartScreen will warn when the installer is run. Code signing costs money and is out of scope.
- **Dev-mode CSP is looser** than production (inline scripts and a localhost WebSocket are allowed for Vite hot reload). Production builds use the strict policy; covered by `tests/unit/csp.test.ts`.
- **Renderer error boundary covers the whole app.** If a page crashes, the whole window shows the error message with "Try again" (the sidebar is hidden while it is shown). Per-page boundaries can be added as modules arrive.
- **Low free memory** on the development machine (about 2 GB free of 15.8 GB at inspection). Builds and packaging worked, but closing other apps during Phase 10 E2E runs is advisable.

## Resolved

Fixed in the Version 1.1 fix pass (2026-12-17), each with tests (`tests/integration/import-fixes.test.ts` and the sheets in `tests/e2e/import-sheets.ts`). The decisions were the user's; the details below are ours and minor:

- **KI-30 (medium) fixed: a number only in the second phone column is now the Mobile number.** When a row has no number in the first phone column but one in the second (or the sheet has only an alternative column), the number is saved as Mobile and Alternative stays blank, so the lead shows a phone in the list. When both exist, mobile and alternative are kept as before. If the second cell holds two numbers, they become mobile and alternative. No per-row warning is written for the move (it would fill the error report on a sheet with a thin first column). Earlier e2e expectations that assumed the old behaviour were changed: cases 02 (Dia Nair), 03 (Gita Rane), 08 (case v), 14 (Bhavna Sethi) and 18 (Dario Rossi).
- **KI-31 (medium) fixed: several notes-like columns are joined.** Columns headed Remarks, Remark, Comments, Feedback, Notes (and the other listed names) are all joined into the lead's notes in column order, one per line, skipping empty cells and exact repeats within the row; a placeholder cell ("N/A") is skipped. A heading that names the company ("Company Notes") stays ignored and is never joined; if it is the only notes column the old behaviour is unchanged. The Map step names the joined columns in the warnings and in the "Why" of the Remarks row, and they are no longer listed under "will not be imported". Choosing another column for Remarks by hand uses only that column. Unheaded cells to the right of the Remarks column are still added, now as part of the same join (the cells of the sheet are no longer rewritten, so the preview and the error report show the original text). Earlier expectations changed: e2e cases 17 (Remark + Feedback) and 20 (Remarks + Comments), and the unit test on unheaded cells in `import-split-name.test.ts` (it looked at the rewritten cell; it now checks the list of joined columns, and the join itself is tested in `import-fixes.test.ts`).
- **KI-32 (low) fixed: a phone cell with an extension or trailing text keeps the main number.** "9876543231 ext 12", "x12", "ext. 12", "Extension 204", "(office)" and a trailing word are cut off; the row gets a warning (`Mobile number: "ext 12" was dropped from the number. The main number 9876543231 was kept.`) and the lead is imported. The cut is only made when what is left reads as a whole number (7 to 15 digits); a cell with no readable number ("ext 12", "12345 ext 3") is still refused, as are lost digits. Text before the number ("Mobile: 98765...") is not handled. E2e case 08 case s now expects a lead.
- **KI-33 (low) fixed: placeholders in the Title, LinkedIn, Company and Remarks cells become blank.** N/A, NA, n/a, none, nil, null, unknown, not available, not applicable, TBD, TBA, dashes, dots, underscores, "?" and #N/A, when they are the whole cell, are saved as blank with the same warning as phone and email (`Designation "N/A" was treated as empty.`). "Nano Co", "Nilgiri Foods" and "None of the above, call later" are untouched. Names are not checked ("Na" can be a surname). E2e case 15 is now a normal test (the expected failure was removed); its "none" remark is now blank.
- **KI-35a (low) fixed: sheets of a workbook.** With more than one sheet, the Map step says which sheet will be imported and names the others as not imported, and the result page says the same. If the first sheet is a cover page (it cannot be imported or has no column for contact names) and another sheet has one, the sheet with the most recognised headings (then the most rows) is opened instead, with a note saying so; the sheet chooser still works. E2e cases 11a (no manual choice needed any more) and 11b.

Found by the independent test of Version 1.1 (2026-12-17) and fixed by the tester, each with a test:

- **KI-25 (high): the wrong column was chosen when two columns matched the same field.** A heading that only contained the words of a field ("Account Owner", "Company Domain Name", "Company Notes") beat the real "Company Name" or "Remarks" when it stood further left, so every lead got the sales rep's name as its company or someone else's note as its remarks. A heading that is one of the listed names now wins; owner, domain and manager headings are ignored. Tests: `tests/unit/import-qa.test.ts`, e2e cases `14` and `20`.
- **KI-26 (medium): the company switchboard was kept and the person's direct dial dropped.** With "Work Direct Phone", "Mobile Phone" and "Corporate Phone" the checker treated "work" as a second-number word and ranked Corporate Phone above Work Direct Phone. Company, corporate, HQ and main-line columns now come last; "direct", "mobile" and "cell" are never second-number words. Tests: `import-qa.test.ts`, e2e case `02`.
- **KI-27 (medium): a link cell with a different display text lost its address.** In Excel a cell showing "View profile" or "Email Zara" over a link was imported as that text, so the LinkedIn URL was wrong and the row was refused for an invalid email. The address of the link is now used unless the shown text already is the address. Tests: `import-qa.test.ts`, e2e case `13`.
- **KI-28 (low): on the Reminders page the "Rows per page" choice vanished once the chosen size covered the list** (choose 250 with 150 reminders and 100 could not be chosen again). It now stays while the list has more than 100 rows. Test: `tests/e2e/lists-qa.spec.ts`.
- **KI-29 (low): the Meetings list showed "Not set" for a blank platform**, against the rule that blank values stay blank. Test: `lists-qa.spec.ts`.

Found and fixed by the final audit on 2026-12-11:

- **KI-23: My Leads could not filter by DNP calls, pending or overdue follow-ups, or scheduled meetings** (the user's list). Added "Had a DNP call", "Follow-up pending", "Follow-up overdue" and "Meeting scheduled" ticks beside "Contacted". They combine with each other and with status, source, industry and dates, and apply to export too. Covered by `lead-flag-filters.test.ts` and `audit.spec.ts`.
- **KI-24: two quick filter changes on My Leads kept only the second.** Each change was built on the address as last drawn, so a change made before the page redrew was lost. Each change now builds on the one before. Checked in the built app.

Bugs found by testing Phases 9-10, fixed on 2026-12-11:

- **KI-20 (high): a read-only backup file stopped restore working, and then stopped the app starting.** The working copy is now made writable, a read-only leftover from the earlier build is removed at the next start, and a leftover that cannot be removed is only logged. Checked in the built app. No other place copies a file the user supplies (import only reads it).
- **KI-21: a leftover `ai-lead-desk.db.before-restore` file could replace current data when a later restore failed.** The rollback now puts back only a database that this restore moved aside.
- **KI-22: renaming a status or source to a removed name that leads still had merged the two silently.** The rename is now refused with a message, when both names are on leads.

Bugs found by testing Phases 7-8, fixed on 2026-12-11:

- **KI-16: unsaved end-of-day text for an earlier day was thrown away without asking.** Any change of the report's day, including the "End of day" tab, now asks first.
- **KI-17: "Change lead" in the template preview discarded typed values without asking.** It now asks. Values typed before a lead is picked are kept.
- **KI-18: the generated summary of an earlier day said "today".** It says "that day".
- **KI-19: a template containing `{{constructor}}` or `{{__proto__}}` could not be filled.** They are treated like any other unknown placeholder.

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
