// Safely exposes recording and meeting functions to the window.
import { contextBridge, ipcRenderer } from 'electron';
import { Channel } from '../shared/channels';
import type {
  AuthApi,
  MeetingsApi,
  RecorderApi,
  TranscriptApi,
  TranscriptLine,
  TranscriptStatus,
} from '../shared/types';

const recorder: RecorderApi = {
  start: (sources) => ipcRenderer.invoke(Channel.recordStart, sources),
  pause: (paused) => ipcRenderer.invoke(Channel.recordPause, paused),
  stop: (info) => ipcRenderer.invoke(Channel.recordStop, info),
};

const meetings: MeetingsApi = {
  list: (search) => ipcRenderer.invoke(Channel.meetingsList, search),
  get: (id) => ipcRenderer.invoke(Channel.meetingsGet, id),
  details: (id) => ipcRenderer.invoke(Channel.meetingsDetails, id),
  generateNotes: (id) => ipcRenderer.invoke(Channel.meetingsGenerateNotes, id),
  transcribeAgain: (id) => ipcRenderer.invoke(Channel.meetingsTranscribeAgain, id),
  ask: (id, question, history) => ipcRenderer.invoke(Channel.meetingsAsk, id, question, history),
  update: (id, changes) => ipcRenderer.invoke(Channel.meetingsUpdate, id, changes),
  remove: (id) => ipcRenderer.invoke(Channel.meetingsRemove, id),
  trash: () => ipcRenderer.invoke(Channel.meetingsTrash),
  restore: (id) => ipcRenderer.invoke(Channel.meetingsRestore, id),
  deleteForever: (id) => ipcRenderer.invoke(Channel.meetingsDeleteForever, id),
  emptyTrash: () => ipcRenderer.invoke(Channel.meetingsEmptyTrash),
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

const auth: AuthApi = {
  current: () => ipcRenderer.invoke(Channel.authCurrent),
  signup: (email, password) => ipcRenderer.invoke(Channel.authSignup, email, password),
  login: (email, password) => ipcRenderer.invoke(Channel.authLogin, email, password),
  logout: () => ipcRenderer.invoke(Channel.authLogout),
  onSignedOut: (callback) => listen<void>(Channel.authSignedOut, callback),
};

contextBridge.exposeInMainWorld('recorder', recorder);
contextBridge.exposeInMainWorld('auth', auth);
contextBridge.exposeInMainWorld('transcript', transcript);
contextBridge.exposeInMainWorld('meetings', meetings);
