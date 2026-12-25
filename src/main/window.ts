import { BrowserWindow } from 'electron';
import path from 'node:path';
import { api } from './api/backend';
import * as session from './recording-session';
import { Channel } from '../shared/channels';

export function createWindow(): void {
  const win = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 800,
    minHeight: 560,
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, '../preload/index.js') },
  });

  // Tell the window when the login ends by itself
  api.onSignedOut = () => {
    if (!win.isDestroyed()) win.webContents.send(Channel.authSignedOut);
  };

  // "npm run dev" serves the screens with live reload; the built app loads a file
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(__dirname, '../renderer/index.html'));

  // Don't keep recording after the window is closed
  win.on('closed', () => session.cancel());
}
