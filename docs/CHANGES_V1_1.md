# Version 1.1 changes (asked by the user on 2026-12-17)

Every builder and tester agent reads this before starting. Agents work one at a time, in the order of section 6.
No AI, no network, no paid services. Test only with synthetic files and `AI_LEAD_DESK_DATA_DIR` set to a temporary folder (see `CLAUDE.md`).

## 1. What an import keeps

Sheets arrive in many layouts and with different column headings. The import keeps only these fields:

| Kept | Stored in |
|---|---|
| First name and last name | the lead's contact name (a single "Name" column is also accepted and split) |
| Company name | the company |
| Title / designation | designation |
| Phone number 1 | mobile number |
| Phone number 2 | alternative number |
| LinkedIn URL | LinkedIn URL |
| Email | email |
| Remarks | the lead's **notes**, like a call note (see below) |

Everything else in a sheet (website, industry, location, address, company description, status, source, assigned date, other columns) is **ignored**. The database columns stay, because existing data uses them, but the import no longer maps to them.

Remarks: the user said "no import remarks ... get remarks, add those to the notes". Remarks are saved as the lead's notes and nothing is done with their meaning. Later (not now) a local AI such as Ollama will read them to judge what happened on the call. Do not build any of that now. Text typed in unheaded columns to the right of the Remarks column is still added to the notes (already built).

A blank cell stays blank. Never write "N/A", "-", "Unknown" or any other placeholder into a field. The lead status stays the app's own default (`New`); that is not sheet data.

## 2. Different layouts: an internal checker

No external AI. A deterministic checker in `electron/services/import/` (pure functions, easy to test) that does all of this:

1. **Find the heading row.** It need not be row 1: skip blank rows and title rows above it. Ignore blank columns.
2. **Match headings.** Normalise (case, punctuation, spaces, underscores) and match a wide list of names for each kept field, for example first name / given name / fname, last name / surname / family name / lname, name / full name / contact / person, title / job title / designation / position / role, company / company name / organisation / account / employer, phone / mobile / mobile phone / cell / contact number / telephone / direct dial / phone 1 / mobile no, phone 2 / alternate / alternative / secondary / other number / mobile 2, email / email id / e-mail / mail, linkedin / person linkedin url / linkedin id / profile, remarks / notes / comments.
3. **Check the values, not only the headings.** Look at the cells of each column: mostly phone-like numbers, mostly addresses with `@`, mostly `linkedin.com` links, mostly short capitalised words (names), long free text (remarks). Use this to find a column whose heading is unknown, and to refuse a match where heading and values disagree (a column headed "Phone" that holds emails). Report the disagreement as a warning and trust the values.
4. **Several phone columns.** The first phone column is the mobile number, the second is the alternative number. A third or later phone column is not imported; add a warning that names it.
5. **Two numbers in one cell** (separated by comma, semicolon, slash, "or", a new line) are split into mobile and alternative.
6. **Phone clean-up.** Read phone columns as text. Numbers that arrive as floats or in scientific notation (for example `9.19876543210E+11`) are repaired to digits. Keep a leading `+`. Do not add or invent a country code.
7. **The same person on more than one row of one file** (same email, or same LinkedIn URL, or same name at the same company) becomes **one lead**: the first row wins, later rows fill blanks, extra phone numbers fill the alternative number, remarks are joined with a new line. The result report says how many rows were merged. Against leads already in the app the existing duplicate choices stay (skip, create, update); `update` may fill a blank alternative number.
8. **Show what it decided.** The wizard preview shows, for each kept field, which column it chose and why (heading, values, or both), how many rows have a value, and the warnings. The user can still change a mapping by hand, as now. A sheet in the user's old format (First Name, Last Name, Title, Company Name, Email, Mobile Phone, Person Linkedin Url, Website, Remarks) must still import with no manual matching.

Rows: a row with no name, no phone, no email and no LinkedIn URL is blank and is skipped. A row that has a phone or email but no name is invalid, as now, and is listed in the error report.

## 3. Remember each upload

New migration 005: table `import_batches` (id, file name, imported at, rows read, leads created, rows merged, rows skipped) and `leads.import_batch_id` (null for leads added by hand or before this version). Leads are inserted in the order of the sheet's rows, so lead ids follow the sheet.

## 4. Delete and reset

All of these ask for confirmation that shows the counts (leads, calls, follow-ups, reminders, meetings), make an automatic backup first (the existing backup service) and stop if the backup fails.

- **Delete selected leads** (on the Leads page, with the existing checkboxes).
- **Delete the leads of one upload** (from an "Uploads" list showing file name, date and lead count).
- **Delete all leads.** Typed confirmation: `DELETE`.
- **Reset the app** (Settings, Data). Removes all leads, companies, calls, activities, follow-ups, reminders, meetings and upload history; keeps settings and message templates (our minor decision). Typed confirmation: `RESET`. This is the user's "start again" option.
- **Archive stays** as it is.
- Deleting a lead removes everything linked to it (calls, activities, follow-ups, reminders, meetings).
- **Call permanence stays for everything except these paths.** Migration 006 replaces the trigger that blocks deleting calls with one that allows a delete only while a maintenance flag is set. Only the delete and reset services set the flag, inside one transaction. There is still no IPC channel that edits or deletes a single call, and updating a saved call stays blocked.
- A deleted lead's reminders must not fire afterwards; scheduled notifications for deleted rows are cancelled.

## 5. Lists

- Page sizes `100, 250, 500, 1000`; **default 100**. The schemas allowed at most 100; raise the limit to 1000. Applies to the Leads, Calls, Follow-ups, Reminders and Meetings lists and the report lists that page.
- **Lead order = file order.** New sort key `sheetOrder` (lead id ascending) is the default for the Leads list, so row 1 of the sheet is first. Clicking a column heading still sorts by that column. Later uploads follow earlier ones. Today's default is newest first, which looks reversed.
- Calls and the other lists keep their natural order (newest activity first) unless the user asks otherwise.
- 1000 rows on one page must stay quick: no per-row database queries, and the table must scroll smoothly. Check it with 1000 synthetic leads.
- Blank values show as blank cells, not as a dash.

## 6. Order of work

1. Import checker, field changes and upload tracking (`leads-builder`): sections 1, 2, 3.
2. Delete and reset (`release-builder`): section 4.
3. Lists (`leads-builder`): section 5.
4. Test everything (`phase-tester`), then guides (`docs-writer`).
5. `npm run check`, `npm run dist`, `npm run pack:smoke`, then commit and push.
