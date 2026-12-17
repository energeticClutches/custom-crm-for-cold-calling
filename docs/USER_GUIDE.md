# AI Lead Desk: User Guide

AI Lead Desk is a program for your Windows computer that keeps track of the people you call: their details, every call you make, follow-ups, reminders and meetings. It works without internet. All your information stays on this computer.

The app never sends anything for you. It does not email, WhatsApp, call or message anyone. When you write an email or WhatsApp message, you copy the text from the app and send it yourself, then record it in the app if you want it in the history.

This guide is organised by task. Use the contents below to find what you need.

## Contents

1. [Getting around the app](#1-getting-around-the-app)
2. [A simple daily routine](#2-a-simple-daily-routine)
3. [Adding leads](#3-adding-leads)
4. [Importing leads from Excel or CSV](#4-importing-leads-from-excel-or-csv)
5. [Duplicates](#5-duplicates)
6. [Searching and filtering](#6-searching-and-filtering)
7. [Logging a call and DNP](#7-logging-a-call-and-dnp)
8. [Follow-ups](#8-follow-ups)
9. [Reminders and notifications](#9-reminders-and-notifications)
10. [Meetings](#10-meetings)
11. [Email and WhatsApp templates](#11-email-and-whatsapp-templates)
12. [Dashboard](#12-dashboard)
13. [Reports, end of day and exports](#13-reports-end-of-day-and-exports)
14. [Settings](#14-settings)
15. [Backup and restore](#15-backup-and-restore)
16. [Limitations that affect daily use](#16-limitations-that-affect-daily-use)

---

## 1. Getting around the app

The left-hand menu has these pages, in this order:

| Menu item | What it is for |
|---|---|
| Dashboard | Today's numbers and what needs attention |
| My Leads | Your list of people, and the Companies list |
| Calls | Every call you have logged |
| Follow-ups | Things you planned to do later |
| Reminders | Alerts that come up at a set time |
| Meetings | Meetings you have arranged |
| Templates | Email and WhatsApp text you can copy |
| Reports | Figures for a period, end-of-day summary, activity records |
| Settings | Date format, notifications, lists, backup and restore |

The top bar, across the top of each page, has:

- **Search leads**: a box to find a lead by name, company, phone or email from any page.
- **Quick add**: a button that adds a lead with only the essentials.
- **Bell icon** (Notifications): shows reminders that are due or were missed. A red number shows how many need attention.
- **Three dots** (App menu): **Open data folder** opens the folder where your data is kept, and **About AI Lead Desk** shows the version.

Closing the window closes the app completely. Minimising it keeps the app running, so reminders still come up (see section 9).

---

## 2. A simple daily routine

- **Start of the day:** open the Dashboard. Check the overdue follow-ups and the follow-ups due today. Check the bell for anything missed.
- **After each call:** click **Log call** straight away and record the outcome. If you need to call back, tick **Follow-up needed** and add a follow-up.
- **End of the day:** go to Reports, then End of day. Read the summary, change it if you like, and press **Save summary**.
- **Once a week:** make a backup (section 15). This is the most important habit.

---

## 3. Adding leads

**Full form:** go to **My Leads** and click **Add lead**. The form has three boxes:

- **Contact:** Contact name (required), Designation, Mobile number, Alternative number, Email, LinkedIn URL.
- **Company:** Company name, Website, Industry, Location, Address, Description.
- **Lead:** Status (required), Source, Assigned date, Notes.

Click **Add lead** to save. Click **Cancel** to leave without saving.

**Quick add:** click **Quick add** in the top bar. Enter the contact name, and optionally the company, phone, email and status. Click **Save lead**. The lead opens straight away so you can fill in the rest later.

Things the form checks:

- The contact name is required.
- A phone number must be one number with 7 to 15 digits.
- The email must look like an email address.
- If you type a company name that is already saved, the app uses that company and fills in its details. If you fill in a company's details without a name, the app asks for the name.

**Editing:** open the lead (click its name in the list) and click **Edit**.

**Archiving:** on the lead's page, click **Archive** and confirm. An archived lead is hidden from the active list, but its history is kept. Click **Restore** on the lead's page to bring it back. Leads cannot be deleted; archiving is the way to remove one from your list. An archived lead cannot get new calls or records.

**Companies:** on the **My Leads** page, click the **Companies** tab to see companies. A company can be archived only when it has no active leads.

**Lead statuses and sources:** the statuses and sources are the lists you choose from. The default statuses are New, Not Contacted, Contacted, DNP, Interested, Follow-up Required, Meeting Scheduled, Discussion Ongoing, Not Interested, Converted and Not Reachable. You can change these lists in Settings (section 14).

**Changing a lead's status:** open the lead. Use the **Change status** box at the top right of its page. Logging a call does not change the status; you do that yourself.

---

## 4. Importing leads from Excel or CSV

Use this to bring in a list you already have.

1. Go to **My Leads** and click **Import**.
2. **Choose file.** Pick an Excel file (`.xlsx`) or a CSV file (`.csv`). Old Excel files (`.xls`) are not supported; save them as `.xlsx` first. The first row must hold the column headings, and one column must hold the contact name.
3. **Map columns.** The app matches your headings to its fields automatically. Check the preview. For each field, choose which column fills it, or leave it as "Not imported". **Contact name** must be matched. If the file has several sheets, the app opens the first one (or, if the first is a cover page with no names, the one that looks most like a list of leads) and says which sheet it will import and which sheets it will not; choose another sheet above if needed. Click **Check rows** when ready. (**Choose another file** goes back.)
4. **Check rows.** The app shows how many rows are new, how many look like duplicates, how many have errors and how many are empty. Errors are listed with the reason. For duplicates, choose what should happen (section 5). Click **Continue**.
5. **Confirm.** The app says how many leads will be added, updated or skipped. Click **Import now**, or **Back** to change something.
6. **Results.** Each row is listed as Added, Updated, Skipped or Failed. Use **Save error report** to keep a list of the rows that did not import. Click **Go to leads** when done, or **Import another file**.

Limits: 10,000 rows, 100 columns, 10 MB, and one sheet at a time.

Good to know:

- Nothing is imported until you click **Import now**. Checking the file changes nothing.
- The results page names the sheet that was imported and the other sheets that were not.
- If a row has a number only in the second phone column, it is saved as the Mobile number. A phone cell with an extension or a note ("9876543231 ext 12", "(office)") keeps the main number; the extension is dropped and the row shows a warning.
- If the sheet has several remark columns (Remarks, Remark, Comments, Feedback, Notes), their text is joined into the lead's notes, one per line, in column order. "Company Notes" is not imported. The Map step names the joined columns.
- Placeholders such as "N/A", "none" or "-" in the title, company, LinkedIn or remarks cells are saved as blank, with a warning on the row.
- The whole import is saved together, or not at all.
- Dates in text are read day first: `05/12/2026` means 5 December. This changes only if the date format in Settings is `MM/dd/yyyy`.
- If you have a file exported from this app, its headings match automatically when you import it again.

---

## 5. Duplicates

The app looks for a lead you already have when you add or import one. It checks three things:

- the same phone number (the last 10 digits are compared, so `+91 90000 00001` and `09000000001` match),
- the same email address,
- the same name at the same company.

**When you add a lead by hand:** the app shows "This looks like a lead you already have" and lists the saved lead, with the reason. Nothing is saved or merged yet. Choose:

- **Go back** to change the entry,
- **Open** to look at the saved lead,
- **Save as separate lead** to save it anyway (the two leads stay separate).

A lead that has the same phone or email but a different name may be a colleague at the same company. The app says so.

**When you import:** the Check rows step asks what should happen to possible duplicates:

- **Skip them** (the default): the saved lead stays exactly as it is, and the row is not imported.
- **Import them as new leads:** the rows are added next to the saved leads.
- **Update the saved lead:** the saved lead is updated from the row. Details in the file that are not empty replace the saved ones (phone, email, LinkedIn, status, source, assigned date, designation). Notes from the file are added to the end of the saved notes. The contact name is never changed, and a lead never moves to another company. Company details are only filled in where they are blank. An update is recorded in the lead's timeline.

You can also choose for each row on its own. Choose **Update** only when you are sure it is the same person. When you choose "Update the saved lead" for everything, the app updates only a duplicate whose name matches the saved lead exactly. Other rows are skipped and listed as "Not updated", so you can decide on them one by one.

---

## 6. Searching and filtering

**Quick search:** type in the **Search leads** box at the top of any page. Matches appear as you type. Click one to open it, or press Enter to see all matches on the My Leads page.

**My Leads:**

- **Search:** matches the name, company, phone or email.
- **Status**, **Industry** and **Source:** pick one value from each list.
- **Assigned from** and **Assigned to:** a date range for the assigned date.
- **Show:** Active leads (the default), Archived leads, or All leads.
- Five ticks, which you can combine with each other and with the boxes above:
  - **Contacted:** at least one contact has been made.
  - **Had a DNP call:** at least one call was logged as DNP.
  - **Follow-up pending:** has a follow-up not yet done.
  - **Follow-up overdue:** has a follow-up whose time has passed.
  - **Meeting scheduled:** has a meeting still to be held.
- **Clear filters** removes every filter at once.

Click a column heading to sort the list. Choose 25, 50 or 100 rows per page at the bottom. Filters stay when you go back to the list. Export uses the same filters (section 13).

**Calls page:** filter by date range (From date, To date), outcome, company, lead status, contact (name, phone or email), and tick **Successful connections only**.

---

## 7. Logging a call and DNP

Log every call attempt, including the ones where nobody answers. Each attempt is kept, so the history of a lead is complete.

**Three ways to start:**

- On the lead's page, click **Log call**.
- In the **My Leads** list, click the phone icon at the end of a lead's phone number.
- On the **Calls** page, click **Log call**, then choose the lead.

**The form:**

- **Outcome** (required). The choices are Connected, DNP, Busy, Switched Off, Number Not Reachable, Wrong Number, Call Back Requested, Interested, Not Interested and Meeting Scheduled, plus any you added in Settings.
- **Date and time.** This starts at the moment you opened the form. Change it if you are logging a call made earlier.
- **Notes**, **Prospect response**, **Interest level** (High, Medium, Low or None), and **Next action**.
- **Follow-up needed:** tick this if the lead needs another contact.

Click **Save call**. The app confirms "Call saved".

**If you ticked Follow-up needed,** the app asks: "Schedule the follow-up?" Choose:

- **Add follow-up** to plan a call back with a time and a reminder,
- **Add reminder** to set a reminder only,
- **Not now** to skip it.

**DNP (did not pick up):** choose the outcome **DNP**. Each DNP is counted on the Dashboard and in Reports. Every call also updates the lead's "Last contacted" date, even a DNP.

**Other records:** on the lead's page, click **Add record** for an email, WhatsApp message, LinkedIn activity or a note. Enter the type, date and time, and a summary. The app records only what you type; it sends nothing. Notes do not count as contact.

**Mistakes:** a saved call cannot be edited or deleted. This keeps the history honest. If you made a mistake, add a note to the lead explaining the correction.

---

## 8. Follow-ups

A follow-up is something to do later for a lead, such as "call back on Monday about the quote".

**Adding one:**

- On the **Follow-ups** page, click **Add follow-up**, or
- On the lead's page, open the **Follow-ups** tab and click **Add follow-up**, or
- After a call marked Follow-up needed (section 7).

The form asks for:

- **Lead:** the person (chosen when you add from the Follow-ups page).
- **Type:** Call, Email, WhatsApp, LinkedIn, Meeting or General task. The list can be changed in Settings.
- **Priority:** Low, Medium or High.
- **Title** (required) and **Description**.
- **Scheduled for:** quick choices In 1 hour, In 2 hours, Tomorrow, In 3 days, In 1 week, In 15 days, In 1 month and In 2 months, or a date and time you pick.
- **Remind me at this time** (ticked by default). This creates one reminder for the follow-up (section 9).

Click **Schedule follow-up**.

**The Follow-ups page** has these tabs: **Today**, **Tomorrow**, **Upcoming** (after tomorrow), **Overdue**, **All pending**, **Completed** and **All**. Search, and filter by Type or Priority.

**What you can do with a follow-up:**

- **Mark completed** (tick icon): the follow-up is done, and its reminder stops.
- **Snooze reminder:** only for a reminder that is already due (section 9).
- **Reschedule:** pick a new time. The reminder moves with it.
- **Edit:** change the details.
- **Cancel follow-up:** it stops, and it stays in the history as cancelled.

The lead's page shows **Next follow-up**: the earliest follow-up not yet done. It is updated whenever you change a follow-up.

---

## 9. Reminders and notifications

A reminder is an alert at a set time. Each follow-up can have one reminder. You can also add reminders that are not tied to a follow-up, from the **Reminders** page (click **Add reminder**, choose a category, then **Set reminder**).

**When reminders alert:**

- A reminder alerts only while the app is open or minimised. If the app is closed, nothing alerts.
- When a reminder comes due, you get:
  - a Windows notification in the corner of the screen (if Windows notifications are allowed for the app, see Settings),
  - an alert card inside the app, with **Open lead**, **Mark completed**, **Snooze** and a close (X) button,
  - a flash on the taskbar if the app is minimised.
- Clicking the Windows notification brings the app forward and opens the lead.
- Closing the alert card with X only hides the card. The reminder stays due until you handle it.

**If the app was closed when a reminder was due:** the next time you open it, a notice says how many reminders were missed while it was closed. Click **View missed** to see them, or **Later** to hide the notice. Missed reminders keep their original times and stay in the **Missed** tab until you complete, snooze, reschedule or cancel them. Missed reminders do not give a Windows notification; you see them inside the app.

**The bell (Notifications) in the top bar** opens the notification centre. The red number counts reminders that are due or missed and not yet handled. Its tabs are **Due**, **Missed**, **Upcoming** and **Completed**. **Open Reminders page** opens the full page, which also has **Cancelled** and **All**.

**Snooze** delays a reminder you have already been alerted to. It is offered only when a reminder is due or overdue. Choose:

- 10 minutes, 30 minutes or 1 hour,
- Tomorrow, same time,
- **Until** a date and time you pick.

The default choice is highlighted, and you can change it in Settings. Snoozing does not change the follow-up's scheduled time. The reminder alerts again at the new time.

**Reschedule** changes the time of a reminder that is not due yet (or any active reminder). For a follow-up's reminder, the follow-up moves too.

**Cancel reminder** stops it alerting; it stays in the list as cancelled. For a follow-up's reminder, the follow-up itself stays open.

---

## 10. Meetings

**Scheduling a meeting:** on the **Meetings** page, click **Schedule meeting**, or on the lead's page, open the **Meetings** tab. The form asks for:

- **Title** (required) and the **Date and time**.
- **Status.**
- **Platform** (for example Google Meet, Zoom, phone or in person) and the **Meeting link**.
- **Purpose** and **Notes**.
- **Reminder:** No reminder, At the meeting time, 10 minutes before, 30 minutes before, 1 hour before, 1 day before, or keep the time it is set for.

The company and contact come from the lead. Click **Save meeting**.

**Meetings page views:** **Upcoming**, **Awaiting outcome** (the time has passed and no result is recorded yet), **Closed** and **All**. Search, and filter by Status.

**What you can do with a meeting:**

- **View meeting**, **Edit**.
- **Mark completed** or **Mark no show** once the meeting time has passed. A future meeting cannot be marked either way.
- **Reschedule:** a rescheduled meeting is shown as Rescheduled.
- **Cancel meeting.**

Meetings are never deleted, so their history stays complete. Use **Cancel meeting** instead. A meeting's reminder moves when the meeting is rescheduled. Completing a meeting's reminder does not complete the meeting itself; record the outcome on the meeting.

---

## 11. Email and WhatsApp templates

Templates are ready-made text you reuse, such as an introduction email or a WhatsApp message after a call.

**Making a template:** on the **Templates** page, choose the **Email** or **WhatsApp** tab, then click **New Email template** or **New WhatsApp template**. Enter:

- **Name**,
- **Category** (for example Introduction, Post-call follow-up, Meeting scheduling, No-response follow-up, General outreach),
- **Subject** (email only),
- **Message.**

To fill in a value for each lead, type one of these placeholders in the text: `{{contact_name}}`, `{{company_name}}`, `{{designation}}`, `{{industry}}` or `{{website}}`. The **Insert a placeholder** buttons add them for you.

**Managing templates:** search, and filter by category. Each template has:

- **Preview and copy:** choose a lead, and the placeholders are filled from its details. Anything missing is highlighted, and you can type a value over any of them. Then click **Copy subject** (email only) or **Copy message**. The text goes to the clipboard, and you paste it wherever you send it from.
- **Edit**, **Duplicate** and **Delete** (you are asked first). A deleted template cannot be recovered.

Copying does not record anything on the lead. If you want the message in the lead's history, add it with **Add record** (section 7).

---

## 12. Dashboard

The Dashboard shows today's figures as cards. Click a card to open the list behind it.

**Lead cards:**

- **Total assigned leads:** all leads that are not archived.
- **New leads:** status New.
- **Contacted leads:** contacted at least once.
- **Interested leads:** status Interested.

**Today's cards:**

- **Calls today,** **Successful connections** and **DNP calls.**
- **Emails recorded** and **LinkedIn activities.**

**Work cards:**

- **Pending follow-ups** (including overdue) and **Overdue follow-ups.**
- **Meetings scheduled:** meetings still to be held.

The page also shows Today's activity, Today's follow-ups, Upcoming meetings, Overdue tasks, Recent interactions, Calling performance (calls over the last 14 days) and Lead status distribution.

The "today" figures are set when the page opens. If you leave the Dashboard open past midnight, reopen the page to see the new day.

---

## 13. Reports, end of day and exports

**Reports, Overview tab:** choose a period: **Today**, **Yesterday**, **This week** (starting Monday), **This month** or **Custom range** (From date and To date, up to five years). The page shows twelve figures and some charts. Open **How these are counted** to read the rule behind each figure. Some of the main rules:

- **Successful connections** are calls with the outcome Connected, Call Back Requested, Interested, Not Interested or Meeting Scheduled. DNP, Busy, Switched Off, Number Not Reachable, Wrong Number and any outcome you added do not count.
- **Interested leads** are leads with an Interested call, or whose status was changed to Interested, in the period. Each lead counts once. Imports do not count.
- **Meetings completed** are meetings with the status Completed, by meeting date.

Above the figures, three buttons: **Copy** (the report as plain text), **Export** (choose Excel workbook (.xlsx) or CSV file (.csv)), and **Print**.

**End of day tab:** the report date defaults to today. Use **Yesterday** to go back a day, or pick any date up to today. The page writes a summary from that day's figures. You can edit it. Click **Save summary** to keep your version, or **Use generated text** to go back to the written one. Saving the summary does not change any lead, call or follow-up. The page also shows the Activity counts, Pending activities (follow-ups and meetings due by the end of that day that are still open now) and Upcoming follow-ups.

**Activity records tab:** a list of every call, message, meeting and note across all leads. Filter by type, and by From date and To date.

**Exporting leads:** on **My Leads**, click **Export**. If you have ticked some leads, the export covers just those; otherwise it covers the current filtered list. Choose **Excel workbook (.xlsx)** or **CSV file (.csv)**. A save window opens, usually in your Documents folder.

Tips for exports:

- Prefer the Excel workbook. When a CSV file is opened in Excel, some phone numbers show a leading apostrophe (for example `'09000000012`). The apostrophe is there to stop Excel changing the number. Importing the CSV back into the app removes it.
- Exported text that starts with `=`, `+`, `-` or `@` is written so that Excel does not run it as a formula.

---

## 14. Settings

Settings saves each change as soon as you make it.

**Date and time:** choose the date format (for example `dd MMM yyyy` or `dd/MM/yyyy`) and the time format (12-hour or 24-hour). This affects how dates are shown and exported.

**Notifications:**

- **Show Windows notifications for reminders:** on or off. Alerts inside the app always appear.
- **Play a sound with them:** on or off.

If no Windows notification appears, check that notifications are allowed for AI Lead Desk in Windows Settings (System, then Notifications), and that Do not disturb is off.

**Reminder preferences:**

- **Follow-up reminders alert:** how long before a follow-up the reminder comes up (at the follow-up time, or 5 minutes to 1 day before). This applies to follow-ups saved from now on.
- **Default snooze:** the snooze choice that is highlighted when you snooze a reminder.

**Lists:** four lists can be changed.

- Lead statuses,
- Lead sources,
- Call outcomes,
- Follow-up categories.

For each list you can **Add** a value (type it and click **Add**), **Rename** it or **Remove** it. Renaming a lead status or source also renames it on the leads that use it. Calls and follow-ups already saved keep the old name, because history does not change. Removing a value only stops it being offered; records that already use it keep it.

Some values are **built in** and cannot be renamed or removed, because the dashboard and reports count them: the statuses **New**, **Interested** and **Converted**, and the ten standard call outcomes (Connected, DNP, Busy, Switched Off, Number Not Reachable, Wrong Number, Call Back Requested, Interested, Not Interested and Meeting Scheduled). You can add your own beside them.

**Backup and restore:** see section 15.

**Application:** shows the version, the data folder and the database file. The **Open data folder** button opens the data folder in Windows Explorer.

The app has no dark theme.

---

## 15. Backup and restore

**Why back up:** every lead, call and follow-up is kept in one file on this computer. If the computer breaks, is lost or is reset, that information is lost unless you have a backup. The app does not back up by itself. Make a backup **once a week**, and before a large import. Keep the backup file somewhere other than this computer, such as a USB memory stick, or a second drive.

A backup is not encrypted. Anyone who has the file can read the leads in it, so keep it somewhere safe.

**Making a backup:**

1. Go to **Settings** and find **Backup and restore**.
2. Click **Back up now**.
3. Choose a folder and click **Save backup here**.
4. The app saves the file and checks it. It then shows "Backup saved and checked" with the file's full path. The file is named with the date and time, for example `ai-lead-desk-backup-2026-12-11-101530.db`.

Every backup gets a new name, so an earlier backup is never overwritten. Cancelling the folder choice does nothing.

**Restoring a backup:**

1. Go to **Settings**, then **Backup and restore**, and click **Restore from a backup**.
2. Choose the backup file (it ends in `.db`).
3. The app checks the file and shows what it holds: the saved date, and the number of leads, calls, follow-ups and meetings. Nothing has changed yet.
4. Read the warning and click **Restore backup** only if you want to replace your current data. Restoring replaces everything in the app, settings included.

Before replacing anything, the app saves a copy of your current data in the `backups` folder inside the data folder, named `pre-restore-` followed by the date and time. The message "Backup restored" shows where that copy is. Click **Continue**; the app reloads with the restored data.

If the restore fails, the app says so and puts your previous data back. The message tells you that your data is unchanged. If another program has the backup open, close it and try again.

A backup from an older version of the app can be restored; the app upgrades it automatically. A backup made by a newer version of the app cannot be restored until you update the app.

Old backups and the safety copies are never deleted by the app. Delete old files yourself when you are sure you no longer need them.

**Moving to a new computer:** install the app on the new computer (see INSTALLATION.md), then restore your latest backup from it. This has not yet been tested on a second computer.

---

## 16. Limitations that affect daily use

These are known limits, not bugs we are hiding. Plan around them.

- **Reminders alert only while the app is open or minimised.** If you close the app, nothing alerts until you open it again. Missed reminders appear when you reopen the app.
- **Missed reminders get no Windows notification.** They appear in the app only.
- **Nothing is sent or recorded automatically.** Emails, WhatsApp messages and calls must be logged by you.
- **Saved calls and records cannot be edited or deleted.** Add a note to correct a mistake.
- **Leads, meetings and companies cannot be deleted.** Archive or cancel them instead.
- **Closing the window throws away a half-filled form without asking.** Moving to another page in the app asks first. Save forms before you close the window.
- **Logging a call does not change the lead's status.** Change the status on the lead's page.
- **Renaming a call outcome or follow-up category does not change the records already saved** with the old name.
- **The Follow-up reminders alert setting** applies only to follow-ups saved after you change it.
- **Custom statuses and call outcomes are not counted** in the Dashboard's New, Interested, Converted, DNP or successful-connection figures. Only the built-in names are counted.
- **Lead status figures show the present.** The Lead status distribution and conversion show the statuses as they are now, whatever period you choose.
- **An import does not overwrite a company's details.** It only fills in details that are blank.
- **An import does not add to the "Interested leads" figure** for a period, even if it brings in or changes a lead with that status.
- **Only one sheet at a time** can be imported, and old `.xls` files are not supported.
- **Restoring replaces everything.** Use it only when you mean to go back to the backup.
- **Printing uses the Windows print window.** The print layout was checked on screen; the real printer dialog has not yet been tested.
- **Phone numbers can show an apostrophe** in a CSV opened in Excel (section 13).
- **There is no dark theme.**

For problems with installing, starting the app or notifications, see the troubleshooting section in [INSTALLATION.md](INSTALLATION.md).
