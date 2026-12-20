// Handles the requests coming from the window.
import { ipcMain, shell } from 'electron';
import { Channel } from '../shared/channels';
import type { AudioSources, MeetingInput } from '../shared/types';
import * as recorder from './audio/recorder';
import * as meetings from './storage/meetings';

export function registerIpcHandlers(): void {
  ipcMain.handle(Channel.recordStart, (_e, sources: AudioSources) => recorder.start(sources));
  ipcMain.handle(Channel.recordPause, (_e, paused: boolean) => recorder.setPaused(paused));
  ipcMain.handle(Channel.recordStop, async (_e, info: MeetingInput) =>
    meetings.create(await recorder.stop(), info)
  );

  ipcMain.handle(Channel.meetingsList, () => meetings.list());
  ipcMain.handle(Channel.meetingsGet, (_e, id: string) => meetings.get(id));
  ipcMain.handle(Channel.meetingsUpdate, (_e, id: string, changes: Partial<MeetingInput>) =>
    meetings.update(id, changes)
  );
  ipcMain.handle(Channel.meetingsShow, (_e, id: string) => shell.showItemInFolder(meetings.wavPath(id)));
}
