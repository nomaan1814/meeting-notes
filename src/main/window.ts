import { BrowserWindow } from 'electron';
import path from 'node:path';
import * as session from './recording-session';

export function createWindow(): void {
  const win = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 800,
    minHeight: 560,
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, '../preload/index.js') },
  });

  // "npm run dev" serves the screens with live reload; the built app loads a file
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(__dirname, '../renderer/index.html'));

  // Don't keep recording after the window is closed
  win.on('closed', () => session.cancel());
}
