// Handles the requests coming from the window.
import { ipcMain, shell } from 'electron';
import { Channel } from '../shared/channels';
import type { AudioSources, MeetingInput } from '../shared/types';
import * as session from './recording-session';
import * as meetings from './storage/meetings';

export function registerIpcHandlers(): void {
  ipcMain.handle(Channel.recordStart, (e, sources: AudioSources) => session.start(sources, e.sender));
  ipcMain.handle(Channel.recordPause, (_e, paused: boolean) => session.setPaused(paused));
  ipcMain.handle(Channel.recordStop, (_e, info: MeetingInput) => session.stop(info));

  ipcMain.handle(Channel.meetingsList, () => meetings.list());
  ipcMain.handle(Channel.meetingsGet, (_e, id: string) => meetings.get(id));
  ipcMain.handle(Channel.meetingsUpdate, (_e, id: string, changes: Partial<MeetingInput>) =>
    meetings.update(id, changes)
  );
  ipcMain.handle(Channel.meetingsShow, (_e, id: string) => shell.showItemInFolder(meetings.wavPath(id)));
}
