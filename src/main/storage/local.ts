// Meetings kept on this computer: ones that could not be uploaded yet, and
// recordings made before the app had accounts. Each is a .wav file in
// Music/My Recordings with a .json file next to it. Once uploaded, both
// files move to the "uploaded" folder, until the meeting is deleted forever.
import { app } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { MeetingInput, TranscriptLine } from '../../shared/types';

export interface LocalMeeting extends MeetingInput {
  id: string; // the .wav file name
  createdAt: string;
  transcript: TranscriptLine[];
}

const folder = () => path.join(app.getPath('music'), 'My Recordings');
const uploadedFolder = () => path.join(folder(), 'uploaded');

/** The id is the .wav file name. Rejects anything that points outside the folder. */
function wavPath(id: string): string {
  if (path.basename(id) !== id || !id.endsWith('.wav')) throw new Error('Invalid meeting');
  return path.join(folder(), id);
}

const infoPath = (id: string) => wavPath(id).replace(/\.wav$/, '.json');

export async function save(wav: Buffer, info: MeetingInput, transcript: TranscriptLine[]): Promise<void> {
  await fs.mkdir(folder(), { recursive: true });
  const createdAt = new Date().toISOString();
  const id = `recording-${createdAt.replace(/[:.]/g, '-')}.wav`;
  await fs.writeFile(wavPath(id), wav);
  await fs.writeFile(infoPath(id), JSON.stringify({ ...info, createdAt, transcript }, null, 2));
}

async function readInfo(id: string): Promise<LocalMeeting> {
  const stats = await fs.stat(wavPath(id));
  let saved: Partial<LocalMeeting> = {};
  try {
    saved = JSON.parse(await fs.readFile(infoPath(id), 'utf8')) as Partial<LocalMeeting>;
  } catch {
    // Older recordings have no .json file
  }
  return {
    id,
    title: saved.title || 'Untitled meeting',
    notes: saved.notes ?? '',
    bookmarks: saved.bookmarks ?? [],
    transcript: saved.transcript ?? [],
    createdAt: saved.createdAt ?? stats.mtime.toISOString(),
  };
}

/** Everything waiting to be uploaded, oldest first */
export async function listWaiting(): Promise<LocalMeeting[]> {
  let names: string[];
  try {
    names = (await fs.readdir(folder())).filter((f) => f.endsWith('.wav'));
  } catch {
    return []; // no folder yet
  }
  const meetings = await Promise.all(names.map(readInfo));
  return meetings.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function readAudio(id: string): Promise<Buffer> {
  return fs.readFile(wavPath(id));
}

// Which local file belongs to which meeting on the backend: { "<meeting id>": "<wav file name>" }
const indexPath = () => path.join(uploadedFolder(), 'index.json');

async function readIndex(): Promise<Record<string, string>> {
  try {
    return JSON.parse(await fs.readFile(indexPath(), 'utf8')) as Record<string, string>;
  } catch {
    return {};
  }
}

/** Moves the files out of the way after a successful upload, and remembers which meeting they became. */
export async function markUploaded(id: string, meetingId: string): Promise<void> {
  await fs.mkdir(uploadedFolder(), { recursive: true });
  await fs.rename(wavPath(id), path.join(uploadedFolder(), id));
  await fs.rename(infoPath(id), path.join(uploadedFolder(), id.replace(/\.wav$/, '.json'))).catch(() => undefined);
  const index = await readIndex();
  index[meetingId] = id;
  await fs.writeFile(indexPath(), JSON.stringify(index, null, 2));
}

/** Removes the local copy of a meeting that was deleted forever on the backend. Does nothing if there is none. */
export async function removeCopy(meetingId: string): Promise<void> {
  const index = await readIndex();
  const id = index[meetingId];
  if (!id) return;
  // The index is a file on disk: never follow a name that points outside the folder
  if (path.basename(id) === id && id.endsWith('.wav')) {
    await fs.rm(path.join(uploadedFolder(), id), { force: true });
    await fs.rm(path.join(uploadedFolder(), id.replace(/\.wav$/, '.json')), { force: true });
  }
  delete index[meetingId];
  await fs.writeFile(indexPath(), JSON.stringify(index, null, 2));
}
