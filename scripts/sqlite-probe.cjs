// Proves that better-sqlite3 loads inside the Electron main process (not system Node).
// Run with: node_modules\electron\dist\electron.exe scripts\sqlite-probe.cjs
// Uses a throw-away database and Electron profile in the OS temp folder.
const { app } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ald-probe-'));
// Keep Electron's own profile files out of %APPDATA%.
app.setPath('userData', path.join(dir, 'profile'));

app.whenReady().then(() => {
  let code = 0;
  try {
    const Database = require('better-sqlite3');
    const db = new Database(path.join(dir, 'probe.db'));
    db.pragma('journal_mode = WAL');
    db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)');
    db.prepare('INSERT INTO t (v) VALUES (?)').run('hello');
    const row = db.prepare('SELECT v, sqlite_version() AS sv FROM t').get();
    db.close();
    console.log(
      `ELECTRON_SQLITE_OK electron=${process.versions.electron} node=${process.versions.node} ` +
        `modules=${process.versions.modules} sqlite=${row.sv} value=${row.v}`,
    );
  } catch (err) {
    console.error('ELECTRON_SQLITE_FAIL', err);
    code = 1;
  }
  app.exit(code);
});

// The profile folder is locked until Electron has exited, so clean up afterwards.
process.on('exit', () => {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // Leftover temp folder; harmless.
  }
});
