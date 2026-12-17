import fs from 'node:fs';
import path from 'node:path';
import { app, type BrowserWindow, clipboard, dialog, ipcMain, Notification, shell } from 'electron';
import { initializeDatabase, type Db } from '../../database';
import { createDatabaseSlot, type DatabaseSlot } from '../../database/slot';
import { getSqliteVersion } from '../../database/db';
import { getSchemaVersion } from '../../database/migrate';
import { getSetting } from '../../database/repositories/settings.repository';
import {
  APP_NAME,
  DATABASE_FILE_NAME,
  DATA_DIR_ENV,
  SMOKE_RESULT_FILE,
  SMOKE_TEST_ENV,
} from '../../shared/constants/app';
import type { AppInfo } from '../../shared/types/api';
import { registerAppIpc } from '../ipc/app.ipc';
import { registerBackupIpc } from '../ipc/backup.ipc';
import { registerCallsIpc } from '../ipc/calls.ipc';
import { registerCompaniesIpc } from '../ipc/companies.ipc';
import { registerDeletionIpc } from '../ipc/deletion.ipc';
import { registerFollowupsIpc } from '../ipc/followups.ipc';
import { registerImportIpc } from '../ipc/import.ipc';
import { registerLeadsIpc } from '../ipc/leads.ipc';
import { registerMeetingsIpc } from '../ipc/meetings.ipc';
import { registerReportsIpc } from '../ipc/reports.ipc';
import { createIpcRegistry } from '../ipc/registry';
import { registerSettingsIpc } from '../ipc/settings.ipc';
import { registerTemplatesIpc } from '../ipc/templates.ipc';
import {
  createBackup,
  prepareRestore,
  recoverInterruptedRestore,
  removeStaged,
  restoreDatabase,
} from '../services/backup.service';
import { createReminderEngine, type ReminderEngine } from '../services/reminder-engine';
import { createFileDialogs } from './file-dialogs';
import { initLogger, log } from './logger';
import { createDesktopNotifier } from './notifications';
import { resolveDataDir } from './paths';
import { dataFolderErrorMessage, databaseErrorMessage } from './startup-errors';
import { createMainWindow, getRendererUrl, hardenSession, isAppUrl } from './window';

const APP_USER_MODEL_ID = 'com.aileaddesk.app';
const isSmokeTest = process.env[SMOKE_TEST_ENV] === '1';

// Decide the data folder before anything else touches userData.
const dataDir = resolveDataDir({
  envValue: process.env[DATA_DIR_ENV],
  isPackaged: app.isPackaged,
  // Built from appData + product name; asking Electron for userData here could create that folder.
  defaultUserData: path.join(app.getPath('appData'), APP_NAME),
  cwd: process.cwd(),
});
try {
  fs.mkdirSync(dataDir.dir, { recursive: true });
  app.setPath('userData', dataDir.dir);
  initLogger(dataDir.dir);
} catch (err) {
  // No log file is possible without a data folder.
  console.error('The data folder could not be used', err);
  if (!isSmokeTest) {
    dialog.showErrorBox(`${APP_NAME} could not start`, dataFolderErrorMessage(dataDir));
  }
  process.exit(1);
}
app.setName(APP_NAME);

const databasePath = path.join(dataDir.dir, DATABASE_FILE_NAME);
const backupDir = path.join(dataDir.dir, 'backups');
/** A backup being checked before it is restored. */
const stagingPath = path.join(dataDir.dir, 'restore-staging.db');
let slot: DatabaseSlot | null = null;
let mainWindow: BrowserWindow | null = null;
let reminderEngine: ReminderEngine | null = null;

process.on('uncaughtException', (err) => log.error('Uncaught exception in main process', err));
process.on('unhandledRejection', (reason) => log.error('Unhandled promise rejection in main process', reason));

function buildAppInfo(database: Db): AppInfo {
  return {
    name: APP_NAME,
    version: app.getVersion(),
    electronVersion: process.versions.electron ?? '',
    chromeVersion: process.versions.chrome ?? '',
    nodeVersion: process.versions.node,
    sqliteVersion: getSqliteVersion(database),
    dataFolder: dataDir.dir,
    databasePath,
    isCustomDataFolder: dataDir.isCustom,
    isPackaged: app.isPackaged,
    schemaVersion: getSchemaVersion(database),
  };
}

function openDatabaseOrThrow(): Db {
  if (recoverInterruptedRestore(databasePath)) {
    log.warn('A restore was interrupted; the previous database has been put back.');
  }
  const { db: database, migration } = initializeDatabase(databasePath, { backupDir });
  log.info(
    `Database ready at ${databasePath} (schema ${migration.previousVersion} -> ${migration.currentVersion}` +
      `${migration.backupPath ? `, safety copy ${migration.backupPath}` : ''})`,
  );
  return database;
}

/** Headless check used by `npm run test:electron` and the packaged-build smoke test. */
function runSmokeTest(): void {
  const resultPath = path.join(dataDir.dir, SMOKE_RESULT_FILE);
  let code = 0;
  try {
    const database = openDatabaseOrThrow();
    const tables = (
      database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]
    ).map((r) => r.name);
    const info = buildAppInfo(database);
    database.close();
    fs.writeFileSync(resultPath, JSON.stringify({ ok: true, info, tables, modules: process.versions.modules }, null, 2));
  } catch (err) {
    code = 1;
    log.error('Smoke test failed', err);
    fs.writeFileSync(resultPath, JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
  }
  app.exit(code);
}

function startApp(): void {
  let opened: Db;
  try {
    opened = openDatabaseOrThrow();
  } catch (err) {
    log.error('Database could not be opened at startup', err);
    dialog.showErrorBox(
      `${APP_NAME} could not start`,
      databaseErrorMessage(err, path.join(dataDir.dir, 'logs', 'main.log')),
    );
    app.exit(1);
    return;
  }

  // Left behind if the app closed while a backup was being checked.
  removeStaged(stagingPath, (err) => log.error('A leftover restore file could not be removed', err));

  const databaseSlot = createDatabaseSlot(opened);
  slot = databaseSlot;
  // Stays valid when a restore replaces the connection.
  const database = databaseSlot.db;
  const rendererUrl = getRendererUrl();
  const registry = createIpcRegistry({
    ipcMain,
    isTrustedSender: (url) => isAppUrl(url, rendererUrl),
    logError: (message, err) => log.error(message, err),
  });
  registerAppIpc(registry, {
    getInfo: () => buildAppInfo(database),
    openFolder: (folder) => shell.openPath(folder),
    logPageError: (message, detail) => log.error(`Page error: ${message}`, detail),
  });
  registerSettingsIpc(registry, database);
  const fileDialogs = createFileDialogs(() => mainWindow);
  registerBackupIpc(registry, fileDialogs, {
    create: (folder) => {
      const result = createBackup(database, folder, new Date());
      log.info(`Backup saved to ${result.filePath}`);
      return result;
    },
    prepare: (filePath) => prepareRestore(filePath, stagingPath, databasePath),
    restore: () => {
      // Reminders are not checked while the database is being swapped.
      reminderEngine?.stop();
      try {
        const result = restoreDatabase({ slot: databaseSlot, databasePath, stagingPath, backupDir, now: new Date() });
        log.info(`Database restored. The previous one was copied to ${result.safetyCopyPath}`);
        return result;
      } finally {
        removeStaged(stagingPath);
        reminderEngine?.start();
      }
    },
  });
  registerLeadsIpc(registry, database, fileDialogs);
  registerCompaniesIpc(registry, database);
  registerImportIpc(registry, database, fileDialogs);
  registerDeletionIpc(registry, database, {
    backupDir,
    logError: (message, err) => log.error(message, err),
    logInfo: (message) => log.info(message),
    // Alerts already shown for deleted reminders are withdrawn and the timer is re-planned.
    onRemindersRemoved: (ids) => reminderEngine?.removed(ids),
  });
  registerReportsIpc(registry, database, fileDialogs);
  registerCallsIpc(registry, database);
  const reminderHooks = {
    // A reminder set for "now" should not wait for the next check.
    onRemindersChanged: () => setImmediate(() => reminderEngine?.tick()),
  };
  registerFollowupsIpc(registry, database, reminderHooks);
  registerMeetingsIpc(registry, database, reminderHooks);
  registerTemplatesIpc(registry, database, (text) => clipboard.writeText(text));

  const missing = registry.missingChannels();
  if (missing.length > 0) {
    log.warn(`IPC channels without a handler: ${missing.join(', ')}`);
  }

  hardenSession();
  mainWindow = createMainWindow(path.join(__dirname, '../preload/index.js'));
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  // If the page itself crashes the user would be left with a blank window.
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit' || !mainWindow) return;
    const window = mainWindow;
    void dialog
      .showMessageBox(window, {
        type: 'error',
        title: APP_NAME,
        message: 'The window stopped working.',
        detail: 'Everything you saved is safe. The details were written to the log file.',
        buttons: ['Reload', 'Close the app'],
        cancelId: 1,
      })
      .then(({ response }) => {
        if (response === 0) window.webContents.reload();
        else app.quit();
      });
  });

  // Reminders are checked only while the app runs (open or minimised). Nothing is left
  // behind when it quits; reminders due meanwhile are shown as missed on the next start.
  reminderEngine = createReminderEngine({
    db: database,
    notifier: createDesktopNotifier({
      getWindow: () => mainWindow,
      isSupported: () => Notification.isSupported(),
      createNotification: (options) => new Notification(options),
      getPreferences: () => ({
        enabled: getSetting(database, 'notifications_enabled'),
        sound: getSetting(database, 'notification_sound'),
        dateFormat: getSetting(database, 'date_format'),
        timeFormat: getSetting(database, 'time_format'),
      }),
      log,
    }),
    logError: (message, err) => log.error(message, err),
  });
  reminderEngine.start();
}

if (isSmokeTest) {
  void app.whenReady().then(runSmokeTest);
} else if (!app.requestSingleInstanceLock()) {
  // Another copy is already running with this data folder; it will be focused instead.
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.setAppUserModelId(APP_USER_MODEL_ID);

  // Closing the window quits the app completely: no background process remains.
  app.on('window-all-closed', () => app.quit());

  app.on('will-quit', () => {
    reminderEngine?.stop();
    reminderEngine = null;
    if (slot) {
      try {
        slot.current.close();
      } catch (err) {
        log.error('Database did not close cleanly', err);
      }
      slot = null;
    }
  });

  void app.whenReady().then(startApp);
}
