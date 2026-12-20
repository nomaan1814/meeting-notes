// Saves and loads meetings. Each meeting is a .wav file in Music/My Recordings,
// with a .json file next to it for the title, notes and bookmarks.
import { app } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { BYTES_PER_SECOND, WAV_HEADER_BYTES } from '../../shared/audio';
import type { Meeting, MeetingInput, MeetingWithAudio, TranscriptLine } from '../../shared/types';

type SavedInfo = MeetingInput & { createdAt: string; transcript: TranscriptLine[] };

const folder = () => path.join(app.getPath('music'), 'My Recordings');

/** The id is the .wav file name. Rejects anything that points outside the folder. */
export function wavPath(id: string): string {
  if (path.basename(id) !== id || !id.endsWith('.wav')) throw new Error('Invalid meeting');
  return path.join(folder(), id);
}

const infoPath = (id: string) => wavPath(id).replace(/\.wav$/, '.json');

async function read(id: string): Promise<Meeting> {
  const stats = await fs.stat(wavPath(id));
  let saved: Partial<SavedInfo> = {};
  try {
    saved = JSON.parse(await fs.readFile(infoPath(id), 'utf8'));
  } catch {
    // Older recordings have no .json file
  }
  return {
    id,
    title: saved.title || 'Untitled meeting',
    notes: saved.notes ?? '',
    bookmarks: saved.bookmarks ?? [],
    transcript: saved.transcript ?? [], // older recordings have none
    createdAt: saved.createdAt ?? stats.mtime.toISOString(),
    seconds: Math.max(0, Math.round((stats.size - WAV_HEADER_BYTES) / BYTES_PER_SECOND)),
  };
}

async function write(id: string, info: SavedInfo): Promise<void> {
  const { title, notes, bookmarks, createdAt, transcript } = info;
  await fs.writeFile(infoPath(id), JSON.stringify({ title, notes, bookmarks, createdAt, transcript }, null, 2));
}

export async function create(wav: Buffer, info: MeetingInput, transcript: TranscriptLine[]): Promise<string> {
  await fs.mkdir(folder(), { recursive: true });
  const createdAt = new Date().toISOString();
  const id = `recording-${createdAt.replace(/[:.]/g, '-')}.wav`;
  await fs.writeFile(wavPath(id), wav);
  await write(id, { ...info, createdAt, transcript });
  return id;
}

/** Newest first */
export async function list(): Promise<Meeting[]> {
  await fs.mkdir(folder(), { recursive: true });
  const files = (await fs.readdir(folder())).filter((f) => f.endsWith('.wav'));
  const meetings = await Promise.all(files.map(read));
  return meetings.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function get(id: string): Promise<MeetingWithAudio> {
  return { ...(await read(id)), wav: new Uint8Array(await fs.readFile(wavPath(id))) };
}

export async function update(id: string, changes: Partial<MeetingInput>): Promise<void> {
  await write(id, { ...(await read(id)), ...changes });
}
