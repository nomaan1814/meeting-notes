// Handles the requests coming from the window.
import { ipcMain } from 'electron';
import { Channel } from '../shared/channels';
import type { AudioSources, ChatMessage, MeetingInput } from '../shared/types';
import { api } from './api/backend';
import { meetingsApi } from './api/meetings';
import * as session from './recording-session';
import * as local from './storage/local';
import { uploadWaiting } from './sync';

export function registerIpcHandlers(): void {
  const meetings = meetingsApi(api);

  ipcMain.handle(Channel.recordStart, (e, sources: AudioSources) => session.start(sources, e.sender));
  ipcMain.handle(Channel.recordPause, (_e, paused: boolean) => session.setPaused(paused));
  ipcMain.handle(Channel.recordStop, (_e, info: MeetingInput) => session.stop(info));

  ipcMain.handle(Channel.authCurrent, async () => {
    const user = await api.restore();
    if (user) void uploadWaiting();
    return user;
  });
  ipcMain.handle(Channel.authSignup, async (_e, email: string, password: string) => {
    const user = await api.signup(email, password);
    void uploadWaiting();
    return user;
  });
  ipcMain.handle(Channel.authLogin, async (_e, email: string, password: string) => {
    const user = await api.login(email, password);
    void uploadWaiting();
    return user;
  });
  ipcMain.handle(Channel.authLogout, () => api.logout());

  ipcMain.handle(Channel.meetingsList, (_e, search?: string) => meetings.list(search));
  ipcMain.handle(Channel.meetingsGet, (_e, id: string) => meetings.get(id));
  ipcMain.handle(Channel.meetingsDetails, (_e, id: string) => meetings.details(id));
  ipcMain.handle(Channel.meetingsGenerateNotes, (_e, id: string) => meetings.generateNotes(id));
  ipcMain.handle(Channel.meetingsTranscribeAgain, (_e, id: string) => meetings.transcribeAgain(id));
  ipcMain.handle(Channel.meetingsAsk, (_e, id: string, question: string, history: ChatMessage[]) =>
    meetings.ask(id, question, history),
  );
  ipcMain.handle(Channel.meetingsUpdate, (_e, id: string, changes: Partial<MeetingInput>) =>
    meetings.update(id, { title: changes.title, notes: changes.notes }),
  );
  ipcMain.handle(Channel.meetingsRemove, (_e, id: string) => meetings.remove(id));
  ipcMain.handle(Channel.meetingsTrash, () => meetings.trash());
  ipcMain.handle(Channel.meetingsRestore, (_e, id: string) => meetings.restore(id));
  // Deleting forever also removes the copy kept on this computer
  ipcMain.handle(Channel.meetingsDeleteForever, async (_e, id: string) => {
    await meetings.deleteForever(id);
    await local.removeCopy(id).catch(() => undefined);
  });
  ipcMain.handle(Channel.meetingsEmptyTrash, async () => {
    const ids = (await meetings.trash()).map((m) => m.id);
    await meetings.emptyTrash();
    await Promise.all(ids.map((id) => local.removeCopy(id).catch(() => undefined)));
  });
}
