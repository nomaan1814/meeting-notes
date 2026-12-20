// Main process entry point.
import { app, BrowserWindow } from 'electron';
import * as recorder from './audio/recorder';
import { registerIpcHandlers } from './ipc';
import { createWindow } from './window';

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => recorder.cancel());

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
