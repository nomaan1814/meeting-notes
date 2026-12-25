// Uploads meetings that are waiting on this computer.
import { api } from './api/backend';
import { meetingsApi } from './api/meetings';
import * as local from './storage/local';

const meetings = meetingsApi(api);
let running: Promise<number> | null = null;

/** Returns how many meetings were uploaded. One run at a time. */
export function uploadWaiting(): Promise<number> {
  running ??= run().finally(() => (running = null));
  return running;
}

async function run(): Promise<number> {
  let uploaded = 0;
  for (const meeting of await local.listWaiting()) {
    try {
      const meetingId = await meetings.create(await local.readAudio(meeting.id), meeting);
      await local.markUploaded(meeting.id, meetingId);
      uploaded++;
    } catch {
      break; // no connection or not signed in: try again later
    }
  }
  return uploaded;
}
