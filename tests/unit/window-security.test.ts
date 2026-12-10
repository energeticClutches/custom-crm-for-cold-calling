import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Runs electron/main/window.ts against a fake Electron, so its guards are tested by behaviour. */
const fake = vi.hoisted(() => ({
  openExternal: vi.fn(),
  app: { isPackaged: false },
  session: { setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() },
  windows: [] as { options: Record<string, unknown>; openHandler?: (d: { url: string }) => unknown; events: Map<string, (...a: unknown[]) => void> }[],
}));

vi.mock('electron', () => ({
  app: fake.app,
  shell: { openExternal: fake.openExternal },
  session: { defaultSession: fake.session },
  BrowserWindow: class {
    record: (typeof fake.windows)[number];
    constructor(options: Record<string, unknown>) {
      this.record = { options, events: new Map() };
      fake.windows.push(this.record);
    }
    setMenu() {}
    once() {}
    show() {}
    loadURL() {
      return Promise.resolve();
    }
    webContents = {
      setWindowOpenHandler: (handler: (d: { url: string }) => unknown) => {
        this.record.openHandler = handler;
      },
      on: (name: string, listener: (...a: unknown[]) => void) => {
        this.record.events.set(name, listener);
      },
    };
  },
}));

const { createMainWindow, hardenSession, isAppUrl } = await import('../../electron/main/window');

beforeEach(() => {
  fake.openExternal.mockClear();
  fake.app.isPackaged = false;
  fake.windows.length = 0;
});

function open() {
  createMainWindow(path.join('C:', 'app', 'preload.js'));
  return fake.windows[0]!;
}

describe('main window', () => {
  it('is created isolated, sandboxed and without Node in the page', () => {
    expect(open().options.webPreferences).toMatchObject({
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
    });
  });

  it('turns DevTools off only in the packaged app', () => {
    expect(open().options.webPreferences).toMatchObject({ devTools: true });
    fake.windows.length = 0;
    fake.app.isPackaged = true;
    expect(open().options.webPreferences).toMatchObject({ devTools: false });
  });

  it('never opens a pop-up window; only web and mail links go to the system browser', () => {
    const win = open();
    for (const url of ['https://example.com/', 'http://example.com/', 'mailto:test@example.com']) {
      expect(win.openHandler!({ url })).toEqual({ action: 'deny' });
    }
    expect(fake.openExternal).toHaveBeenCalledTimes(3);
    fake.openExternal.mockClear();
    for (const url of ['file:///C:/Windows/win.ini', 'javascript:alert(1)', 'about:blank', 'ms-msdt:x', 'not a url']) {
      expect(win.openHandler!({ url })).toEqual({ action: 'deny' });
    }
    expect(fake.openExternal).not.toHaveBeenCalled();
  });

  it('blocks navigation away from the app page', () => {
    const navigate = open().events.get('will-navigate')!;
    const event = { preventDefault: vi.fn() };
    navigate(event, 'file:///C:/Windows/win.ini');
    navigate(event, 'data:text/html,hello');
    expect(event.preventDefault).toHaveBeenCalledTimes(2);
    expect(fake.openExternal).not.toHaveBeenCalled();
  });

  it('blocks webview tags', () => {
    const event = { preventDefault: vi.fn() };
    open().events.get('will-attach-webview')!(event);
    expect(event.preventDefault).toHaveBeenCalledOnce();
  });

  it('denies every permission request and check', () => {
    hardenSession();
    const request = fake.session.setPermissionRequestHandler.mock.calls[0]![0] as (a: unknown, b: string, cb: (ok: boolean) => void) => void;
    const check = fake.session.setPermissionCheckHandler.mock.calls[0]![0] as () => boolean;
    const callback = vi.fn();
    request(null, 'geolocation', callback);
    expect(callback).toHaveBeenCalledWith(false);
    expect(check()).toBe(false);
  });
});

describe('isAppUrl', () => {
  const page = pathToFileURL(path.resolve('out/renderer/index.html')).toString();

  it('accepts only the bundled page, with any hash route', () => {
    expect(isAppUrl(page, page)).toBe(true);
    expect(isAppUrl(`${page}#/settings`, page)).toBe(true);
    expect(isAppUrl(pathToFileURL(path.resolve('out/renderer/other.html')).toString(), page)).toBe(false);
    expect(isAppUrl('https://example.com/index.html', page)).toBe(false);
    expect(isAppUrl('', page)).toBe(false);
  });

  it('accepts only the dev server origin in development', () => {
    const dev = 'http://localhost:5173/';
    expect(isAppUrl('http://localhost:5173/#/leads', dev)).toBe(true);
    expect(isAppUrl('http://localhost:5174/', dev)).toBe(false);
    expect(isAppUrl('http://localhost.example.com:5173/', dev)).toBe(false);
  });
});
