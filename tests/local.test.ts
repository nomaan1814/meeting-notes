import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let music: string;
vi.mock('electron', () => ({ app: { getPath: () => music } }));

const { save, listWaiting, markUploaded, removeCopy } = await import('../src/main/storage/local');
const info = { title: 'Old meeting', notes: '', bookmarks: [] };
const folder = () => path.join(music, 'My Recordings');
const uploaded = () => path.join(folder(), 'uploaded');

beforeEach(() => {
  music = fs.mkdtempSync(path.join(os.tmpdir(), 'local-test-'));
});
afterEach(() => fs.rmSync(music, { recursive: true, force: true }));

async function saveAndUpload(meetingId: string): Promise<string> {
  await save(Buffer.from('audio'), info, []);
  const [waiting] = await listWaiting();
  await markUploaded(waiting.id, meetingId);
  return waiting.id;
}

describe('local copies', () => {
  it('a saved meeting waits for upload, and leaves the waiting list once uploaded', async () => {
    await save(Buffer.from('audio'), info, []);
    expect(await listWaiting()).toHaveLength(1);
    const [waiting] = await listWaiting();
    await markUploaded(waiting.id, 'm1');
    expect(await listWaiting()).toHaveLength(0);
    expect(fs.existsSync(path.join(uploaded(), waiting.id))).toBe(true);
  });

  it('AC-10: removeCopy deletes the audio and details of that meeting only', async () => {
    const first = await saveAndUpload('m1');
    await new Promise((r) => setTimeout(r, 5)); // a different file name
    const second = await saveAndUpload('m2');

    await removeCopy('m1');
    expect(fs.existsSync(path.join(uploaded(), first))).toBe(false);
    expect(fs.existsSync(path.join(uploaded(), first.replace('.wav', '.json')))).toBe(false);
    expect(fs.existsSync(path.join(uploaded(), second))).toBe(true);
  });

  it('AC-10: does nothing for a meeting that has no local copy', async () => {
    const kept = await saveAndUpload('m1');
    await removeCopy('some-other-meeting');
    await removeCopy('some-other-meeting');
    expect(fs.existsSync(path.join(uploaded(), kept))).toBe(true);
  });

  it('never deletes outside the uploaded folder, even if the index is tampered with', async () => {
    await saveAndUpload('m1');
    const outside = path.join(music, 'precious.wav');
    fs.writeFileSync(outside, 'keep me');
    fs.writeFileSync(path.join(uploaded(), 'index.json'), JSON.stringify({ evil: '../../precious.wav' }));

    await removeCopy('evil');
    expect(fs.existsSync(outside)).toBe(true);
  });
});
