# Installation

> The installer is built with `npm run dist` but has **not yet been tried on a computer** (see the checklist in TESTING.md).

## End users

- Run `AI Lead Desk Setup 1.0.0.exe`. It is not code-signed, so Windows SmartScreen warns first: choose More info, then Run anyway.
- Launch the app from the Start Menu.
- Data is stored in `%APPDATA%\AI Lead Desk\`, not in the install folder, and survives updates.
- Uninstalling keeps your data. To remove it too, delete that folder yourself after uninstalling.
- Back up from Settings, under Backup and restore.

## Developers

Prerequisites checked on 2026-12-10 on the development machine:

| Tool | Version found |
|---|---|
| Windows | 11 Home, 64-bit (build 26300) |
| Node.js | 24.16.0 |
| npm | 11.13.0 |
| Git | 2.56.0 |
| VS Code | 1.130.0 |
| Visual Studio C++ Build Tools | not installed, and **not needed** (better-sqlite3 ships a prebuilt N-API binary) |

### Setup (works as of Phase 2)

```powershell
cd C:\Users\abcd\Desktop\CRM
npm install
npm run dev
```

- `npm install` needs internet access once. Electron's runtime is downloaded on first use (`npm run dev` or `npm run test:electron`).
- Development runs store data in `%APPDATA%\AI Lead Desk Dev`, separate from an installed copy. Set `AI_LEAD_DESK_DATA_DIR` to use any other folder (see TESTING.md).
- If Electron behaves like plain Node (no window, "electron is not a function" errors), the environment variable `ELECTRON_RUN_AS_NODE` is set in your shell. Remove it for that terminal: PowerShell `Remove-Item Env:ELECTRON_RUN_AS_NODE`, Git Bash `unset ELECTRON_RUN_AS_NODE`.
- All npm scripts are listed in the README.

To build the installer: `npm run dist` (output in `release/`). To test the unpacked app: `npm run pack`, then `npm run pack:smoke`. End-to-end test: `npm run test:e2e`.

## Backup instructions

To be written once backup/restore is implemented (Phase 9).

## Troubleshooting

To be written.
