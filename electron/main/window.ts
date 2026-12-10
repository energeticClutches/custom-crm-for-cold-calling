import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, shell, session } from 'electron';
import { APP_NAME } from '../../shared/constants/app';
import { log } from './logger';

/** URL of the renderer: the Vite dev server in development, the bundled file otherwise. */
export function getRendererUrl(): string {
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (devUrl) return devUrl;
  return pathToFileURL(path.join(__dirname, '../renderer/index.html')).toString();
}

/** True if a URL belongs to the app's own renderer page (same file, or the dev server). */
export function isAppUrl(url: string, rendererUrl = getRendererUrl()): boolean {
  try {
    const target = new URL(url);
    const app = new URL(rendererUrl);
    if (app.protocol === 'file:') {
      return target.protocol === 'file:' && target.pathname === app.pathname;
    }
    return target.origin === app.origin;
  } catch {
    return false;
  }
}

function openExternalSafely(url: string): void {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
      void shell.openExternal(parsed.toString());
    } else {
      log.warn(`Blocked opening external URL with protocol ${parsed.protocol}`);
    }
  } catch {
    log.warn('Blocked opening malformed external URL');
  }
}

/** Session-wide hardening: no permission prompts (camera, geolocation, etc.) are ever granted. */
export function hardenSession(): void {
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
}

export function createMainWindow(preloadPath: string): BrowserWindow {
  const rendererUrl = getRendererUrl();
  const win = new BrowserWindow({
    title: APP_NAME,
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    backgroundColor: '#f6f7f9',
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      spellcheck: true,
      devTools: !app.isPackaged,
    },
  });

  win.setMenu(null);
  win.once('ready-to-show', () => win.show());

  // No pop-up windows: external http(s) links open in the default browser instead.
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafely(url);
    return { action: 'deny' };
  });

  // The window may never navigate away from the app's own page.
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url, rendererUrl)) {
      event.preventDefault();
      openExternalSafely(url);
    }
  });
  win.webContents.on('will-attach-webview', (event) => event.preventDefault());

  win.webContents.on('render-process-gone', (_e, details) => {
    log.error(`Renderer process exited: ${details.reason}`);
  });

  void win.loadURL(rendererUrl);
  return win;
}
