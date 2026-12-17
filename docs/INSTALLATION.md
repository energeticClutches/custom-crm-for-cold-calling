# Installing AI Lead Desk

> **Status:** the installer is built (version 1.1.0). Installing the earlier 1.0.0 installer was tested on one Windows 11 computer (2026-12-11); **uninstalling has not been tested yet**, and the 1.1.0 installer has not been run yet. The steps below describe what the installer is set up to do.

This guide is for the person who will use the app. The developer setup is at the end, in its own section.

## What you need

- A computer running **Windows 10 or Windows 11**, 64-bit.
- The installer file: **`AI Lead Desk Setup 1.1.0.exe`**. It is in the `release` folder of the project, or it has been copied to you by whoever built it.
- No internet connection is needed to use the app. Nothing is sent over the internet.

## Install

1. Double-click **`AI Lead Desk Setup 1.1.0.exe`**.
2. Windows may show a warning that it **protected your PC** (Microsoft SmartScreen). This happens because the installer is not signed with a paid certificate from a known publisher. The app is not harmful, but Windows cannot check who made it. To continue:
   - click **More info**,
   - then click **Run anyway**.
3. Follow the steps in the installer and click **Install**. You can choose a different folder on the way. The app is installed for your own Windows account.
4. When the installer finishes, open **AI Lead Desk** from the **Start Menu**, or from the desktop shortcut.
5. The first time it starts, the app creates its database and opens with an empty list of leads. You can start adding leads straight away.

## Where your data is kept

All your leads, calls, follow-ups, reminders, meetings and settings are kept in this folder:

**`%APPDATA%\AI Lead Desk`**

To open it, press the Windows key and R, type `%APPDATA%\AI Lead Desk` and press Enter. Or open the app, click the three dots at the top right, and click **Open data folder**.

Inside the folder:

- `ai-lead-desk.db`: your data. This is the file that a backup copies.
- `logs\main.log`: a log of problems the app has noticed. Useful if you need help.
- `backups\`: safety copies the app makes before a restore, before an upgrade, and before leads are deleted or the app is reset. Their names start with `pre-restore-`, `before-delete-`, `before-delete-all-` or `before-reset-`, followed by the date and time. Never deleted by the app. The User Guide (section 15) explains how to restore one.

The data is **not** kept in the program folder. It survives reinstalling and updating the app, and it survives uninstalling (see below).

## Updating to a new version

Run the newer installer over the existing one. Your data is expected to stay as it is. This has not been tested yet, so **make a backup first** (see the User Guide, section 15).

## Uninstalling

1. In Windows, open **Settings**, then **Apps**, then **Installed apps**.
2. Find **AI Lead Desk**, choose **Uninstall**, and follow the steps.

The uninstaller removes the program and its shortcuts. It **keeps your data** in `%APPDATA%\AI Lead Desk`. If you want to remove the data as well, delete that folder yourself, after making a backup. Once deleted, the data cannot be recovered.

## Troubleshooting

| What you see | What to do |
|---|---|
| SmartScreen says Windows protected your PC | Click **More info**, then **Run anyway**. This is expected for this unsigned installer. |
| The app says the data folder cannot be used | The message names the folder. Check that the folder exists and that you can open it, and that the disk is not full. Then start the app again. If the message keeps appearing, make a note of the folder shown and ask for help. |
| The app says the database was created by a newer version | A newer version of the app made this data. Install the newer version of AI Lead Desk, then start the app again. |
| "The window stopped working" appears | Click **Reload**. Your data is safe; the details are written to `logs\main.log`. If it happens again, click **Close the app** and tell whoever supports you. |
| The app opened, but nothing appears in the list | Look at the **Show** box on My Leads. It is set to **Active leads** by default, so archived leads are hidden. Click **Clear filters** too. |
| Reminders did not come up | Reminders alert only while the app is open or minimised. If the app was closed, the reminders are listed as **missed** when you open it again (see the bell and the Missed tab). |
| No Windows notification appears for a reminder | In the app, go to Settings and check that **Show Windows notifications for reminders** is ticked. In Windows, open Settings, then System, then Notifications, and allow notifications for AI Lead Desk. Check that Do not disturb is off. The in-app alert and the bell still show the reminder. Windows notifications from the installed app have not yet been checked on a clean computer. |
| A restore failed | The message says your data is unchanged. If another program has the backup file open, close it and try again. If the app will not start after a restore, close it and open it again: an interrupted restore puts the previous data back on the next start. |
| Phone numbers show an apostrophe in Excel | This comes from a CSV export. Use the Excel workbook export instead, or import the CSV back into the app, which removes it. |
| The Dashboard figures look out of date | Reopen the page. The figures for "today" are set when the page opens and do not update at midnight. |
| Text I typed was lost | Closing the app window discards a half-filled form without asking. Save a form before closing the window. |
| Printing does not work as expected | The printing layout was checked on screen. The Windows print window has not yet been tested. Export to Excel or CSV as a fallback. |
| Deleting leads or resetting the app says the automatic backup could not be made | Nothing was deleted. Check that the disk has free space, then try again. |
| An import says "Old .xls files are not supported" | Open the file in Excel, choose **Save as**, and save it as **Excel Workbook (.xlsx)**. Then import that file. |
| An import refuses a row with a phone number that has lost digits (scientific notation, such as `9.19876543210E+11`) | In Excel, select the phone column, format it as **Text**, type the numbers again, save the file, and import it again. |
| An import says the file is too large, or has more than 10,000 rows or 100 columns | Split the file into smaller files and import each one. The limits are 10 MB, 10,000 rows and 100 columns. |

Where to look for more detail:

- The User Guide (`docs\USER_GUIDE.md`) explains each task and the limits that affect daily use.
- The known issues list (`docs\KNOWN_ISSUES.md`) lists problems that are open and the ones that have been fixed.

---

## For developers

This section is for building and testing the app. It is not needed to use the app.

**Requirements:** Windows 10 or 11 (64-bit), Node.js 22.12 or newer (developed on Node 24.16), and npm. No C++ Build Tools are needed.

```powershell
cd C:\Users\abcd\Desktop\CRM
npm install
npm run dev
```

- `npm install` needs internet access once. The Electron runtime is downloaded on first use.
- Development runs keep their data in `%APPDATA%\AI Lead Desk Dev`, separate from an installed copy.
- Set `AI_LEAD_DESK_DATA_DIR` to use any other folder. The real database is then not touched.
- If Electron behaves like plain Node (no window, "electron is not a function"), the variable `ELECTRON_RUN_AS_NODE` is set in your shell. Remove it for that terminal: PowerShell `Remove-Item Env:ELECTRON_RUN_AS_NODE`, Git Bash `unset ELECTRON_RUN_AS_NODE`.
- To build the installer: `npm run dist` (output in `release\`). To test the unpacked app: `npm run pack`, then `npm run pack:smoke`. End-to-end test: `npm run test:e2e`.

All npm scripts are listed in the [README](../README.md). The installer checklist is in [TESTING.md](TESTING.md).
