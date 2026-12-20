// Safely exposes recording and meeting functions to the window.
import { contextBridge, ipcRenderer } from 'electron';
import { Channel } from '../shared/channels';
import type { MeetingsApi, RecorderApi } from '../shared/types';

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

contextBridge.exposeInMainWorld('recorder', recorder);
contextBridge.exposeInMainWorld('meetings', meetings);
