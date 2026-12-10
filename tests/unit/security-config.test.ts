import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { IPC_CHANNELS } from '../../shared/constants/ipc';

const root = path.resolve(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');

/**
 * Static guards for settings that cannot be unit-tested without launching Electron.
 * The running app is also probed by `npm run test:electron` and the manual checks in TESTING.md.
 */
describe('Electron security configuration', () => {
  const windowSource = read('electron/main/window.ts');

  it('keeps the renderer isolated and sandboxed', () => {
    expect(windowSource).toContain('contextIsolation: true');
    expect(windowSource).toContain('nodeIntegration: false');
    expect(windowSource).toContain('sandbox: true');
    expect(windowSource).toContain('webSecurity: true');
    expect(windowSource).toContain('webviewTag: false');
    expect(windowSource).not.toMatch(/contextIsolation:\s*false|nodeIntegration:\s*true|sandbox:\s*false/);
  });

  it('blocks pop-ups and navigation away from the app', () => {
    expect(windowSource).toContain("return { action: 'deny' }");
    expect(windowSource).toContain("'will-navigate'");
    expect(windowSource).toContain('setPermissionRequestHandler');
  });

  it('preload exposes only allow-listed channels and never ipcRenderer itself', () => {
    const preload = read('electron/preload/index.ts');
    expect(preload).not.toMatch(/exposeInMainWorld\([^)]*ipcRenderer/);
    expect(preload).not.toMatch(/ipcRenderer\.(send|on|sendSync)\b/);
    const invoked = [...preload.matchAll(/invoke\(IPC_CHANNELS\.(\w+)\)/g)].map((m) => m[1]);
    expect(invoked.sort()).toEqual(Object.keys(IPC_CHANNELS).sort());
  });

  it('index.html carries a CSP placeholder that the build replaces', () => {
    expect(read('src/index.html')).toContain('http-equiv="Content-Security-Policy" content="%APP_CSP%"');
  });
});
