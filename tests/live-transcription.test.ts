import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioWindow } from '../src/main/audio/recorder';
import type { Reply } from '../src/main/transcription/client';
import { LiveTranscription } from '../src/main/transcription/live-transcription';
import type { TranscriptLine, TranscriptStatus } from '../src/shared/types';
import { silence, tone } from './support';

class FakeClient {
  isOpen = false;
  connectFails = false;
  sent: Array<{ track: string; sequence: number; bytes: number }> = [];
  onReply: (reply: Reply) => void = () => {};
  onClose: () => void = () => {};
  async connect() {
    if (this.connectFails) throw new Error('down');
    this.isOpen = true;
  }
  send(track: string, sequence: number, pcm: Buffer) {
    this.sent.push({ track, sequence, bytes: pcm.length });
  }
  close() {
    this.isOpen = false;
  }
  ok(sequence: number, track: 'mic' | 'system', text: string) {
    this.onReply({ type: 'transcript', sequence, track, text });
  }
  fail(sequence: number, track: 'mic' | 'system', message: string) {
    this.onReply({ type: 'error', sequence, track, code: 'rate_limited', message });
  }
}

function setup(options: { finishTimeoutMs?: number } = {}) {
  const client = new FakeClient();
  const windows: AudioWindow[] = [];
  const lines: TranscriptLine[] = [];
  const statuses: TranscriptStatus[] = [];
  const live = new LiveTranscription({
    client: client as never,
    takeWindow: () => windows.shift() ?? {},
    emitLine: (l) => lines.push(l),
    emitStatus: (s) => statuses.push(s),
    chunkMs: 30_000,
    ...options,
  });
  return { client, windows, lines, statuses, live };
}

describe('LiveTranscription', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('AC-2: does not send silence or audio shorter than a second', async () => {
    const { client, windows, live } = setup();
    live.start();
    windows.push({ mic: silence(30), system: tone(0.5) });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(client.sent).toEqual([]);
    live.cancel();
  });

  it('AC-3: uses the next sequence for each window, for both tracks, and skips empty windows', async () => {
    const { client, windows, live } = setup();
    live.start();
    windows.push({ mic: tone(30), system: tone(30) });
    windows.push({}); // paused
    windows.push({ mic: tone(10) });
    await vi.advanceTimersByTimeAsync(90_000);

    expect(client.sent.map((s) => [s.sequence, s.track])).toEqual([
      [0, 'mic'],
      [0, 'system'],
      [1, 'mic'],
    ]);
    live.cancel();
  });

  it('AC-4: shows a reply as a line with the start time of its window', async () => {
    const { client, windows, lines, live } = setup();
    live.start();
    windows.push({ mic: tone(30) });
    windows.push({ mic: tone(20) });
    await vi.advanceTimersByTimeAsync(60_000);

    client.ok(1, 'mic', '  second window  ');
    expect(lines).toEqual([{ sequence: 1, startSeconds: 30, track: 'mic', text: 'second window' }]);
    live.cancel();
  });

  it('AC-5: turns a backend error into a line carrying the message', async () => {
    const { client, windows, lines, live } = setup();
    live.start();
    windows.push({ system: tone(30) });
    await vi.advanceTimersByTimeAsync(30_000);

    client.fail(0, 'system', 'Too many requests. Try again shortly.');
    expect(lines[0]).toMatchObject({ track: 'system', text: '', error: 'Too many requests. Try again shortly.' });
    live.cancel();
  });

  it('AC-6: when the backend cannot be reached, chunks become error lines and nothing throws', async () => {
    const { client, windows, lines, statuses, live } = setup();
    client.connectFails = true;
    live.start();
    windows.push({ mic: tone(30) });
    windows.push({ mic: tone(30) });
    await vi.advanceTimersByTimeAsync(60_000);

    expect(lines).toHaveLength(2);
    expect(lines.every((l) => l.error)).toBe(true);
    expect(statuses.filter((s) => s.state === 'unavailable')).toHaveLength(1);
    live.cancel();
  });

  it('AC-7: when the connection closes with chunks waiting, they become error lines', async () => {
    const { client, windows, lines, live } = setup();
    live.start();
    windows.push({ mic: tone(30), system: tone(30) });
    await vi.advanceTimersByTimeAsync(30_000);

    client.ok(0, 'mic', 'got this one');
    client.onClose();
    expect(lines.map((l) => [l.track, l.error ? 'error' : 'ok'])).toEqual([
      ['mic', 'ok'],
      ['system', 'error'],
    ]);
    live.cancel();
  });

  it('AC-8: on finish, sends the last audio and waits for the answers', async () => {
    const { client, lines, live } = setup();
    live.start();
    await vi.advanceTimersByTimeAsync(0);

    let done = false;
    const finished = live.finish({ mic: tone(5), system: tone(5) }).then((result) => {
      done = true;
      return result;
    });
    await vi.advanceTimersByTimeAsync(100);
    expect(client.sent).toHaveLength(2);
    expect(done).toBe(false);

    client.ok(0, 'mic', 'last words');
    expect(done).toBe(false);
    client.ok(0, 'system', 'and a reply');
    const result = await finished;
    expect(result.map((l) => l.text)).toEqual(['last words', 'and a reply']);
    expect(lines).toHaveLength(2);
  });

  it('AC-8: chunks still waiting after the time limit become error lines', async () => {
    const { windows, live } = setup({ finishTimeoutMs: 5000 });
    live.start();
    windows.push({ mic: tone(30) });
    await vi.advanceTimersByTimeAsync(30_000);

    const finished = live.finish({});
    await vi.advanceTimersByTimeAsync(5000);
    const result = await finished;
    expect(result).toHaveLength(1);
    expect(result[0].error).toMatch(/did not answer/);
  });

  it('AC-9: returns lines in order, the microphone before the others', async () => {
    const { client, windows, live } = setup();
    live.start();
    windows.push({ mic: tone(30), system: tone(30) });
    windows.push({ mic: tone(30), system: tone(30) });
    await vi.advanceTimersByTimeAsync(60_000);

    const finished = live.finish({});
    await vi.advanceTimersByTimeAsync(0);
    client.ok(1, 'system', 'd');
    client.ok(0, 'system', 'b');
    client.ok(1, 'mic', 'c');
    client.ok(0, 'mic', 'a');
    expect((await finished).map((l) => l.text)).toEqual(['a', 'b', 'c', 'd']);
  });
});
