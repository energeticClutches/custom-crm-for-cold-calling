// The app's entry point during end-to-end tests. It replaces everything that would reach
// outside the test (file dialogs, Windows notifications, the clipboard, opening folders),
// keeps the window off screen, then starts the built app.
const path = require('node:path');
const { app, BrowserWindow, clipboard, dialog, Notification, shell } = require('electron');

if (!process.env.AI_LEAD_DESK_DATA_DIR) {
  console.error('AI_LEAD_DESK_DATA_DIR is not set. Refusing to start: the test must not use real data.');
  process.exit(1);
}

/** What the next file dialog "chooses", and what the app tried to show or copy. */
const fake = { path: null, clipboard: '', notifications: 0, errorBoxes: [] };
globalThis.e2e = fake;

dialog.showOpenDialog = async () => ({ canceled: !fake.path, filePaths: fake.path ? [fake.path] : [] });
dialog.showSaveDialog = async () => ({ canceled: !fake.path, filePath: fake.path ?? '' });
dialog.showMessageBox = async () => ({ response: 1 });
dialog.showErrorBox = (title, content) => {
  fake.errorBoxes.push(`${title}: ${content}`);
  console.error(title, content);
};
Notification.prototype.show = function () {
  fake.notifications++;
};
clipboard.writeText = (text) => {
  fake.clipboard = text;
};
shell.openPath = async () => '';
shell.openExternal = async () => {};

const showOffScreen = BrowserWindow.prototype.showInactive;
BrowserWindow.prototype.show = function () {
  this.setPosition(-32000, -32000);
  this.setSkipTaskbar(true);
  showOffScreen.call(this);
};
BrowserWindow.prototype.focus = function () {};
BrowserWindow.prototype.flashFrame = function () {};

require(path.resolve(__dirname, '../../out/main/index.js'));
void app;
