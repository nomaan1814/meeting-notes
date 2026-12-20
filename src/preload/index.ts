// Safely exposes recording and meeting functions to the window.
import { contextBridge, ipcRenderer } from 'electron';
import { Channel } from '../shared/channels';
import type { MeetingsApi, RecorderApi, TranscriptApi, TranscriptLine, TranscriptStatus } from '../shared/types';

const recorder: RecorderApi = {
  start: (sources) => ipcRenderer.invoke(Channel.recordStart, sources),
  pause: (paused) => ipcRenderer.invoke(Channel.recordPause, paused),
  stop: (info) => ipcRenderer.invoke(Channel.recordStop, info),
};

const meetings: MeetingsApi = {
  list: () => ipcRenderer.invoke(Channel.meetingsList),
  get: (id) => ipcRenderer.invoke(Channel.meetingsGet, id),
  update: (id, changes) => ipcRenderer.invoke(Channel.meetingsUpdate, id, changes),
  showInFolder: (id) => ipcRenderer.invoke(Channel.meetingsShow, id),
};

/** Listens to a message from the main process and returns a function that stops listening */
function listen<T>(channel: string, callback: (payload: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: T) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const transcript: TranscriptApi = {
  onLine: (callback) => listen<TranscriptLine>(Channel.transcriptLine, callback),
  onStatus: (callback) => listen<TranscriptStatus>(Channel.transcriptStatus, callback),
};

contextBridge.exposeInMainWorld('recorder', recorder);
contextBridge.exposeInMainWorld('transcript', transcript);
contextBridge.exposeInMainWorld('meetings', meetings);
