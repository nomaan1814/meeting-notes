import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TranscriptionClient, encodeFrame } from '../src/main/transcription/client';

describe('encodeFrame', () => {
  it('AC-1: puts the track, the sequence and then the audio', () => {
    const audio = Buffer.from([9, 8, 7, 6]);
    expect(encodeFrame('mic', 258, audio)).toEqual(Buffer.from([0, 0, 0, 1, 2, 9, 8, 7, 6]));
    expect(encodeFrame('system', 1, audio)[0]).toBe(1);
  });
});

type Listener = (event: { data?: unknown }) => void;

class FakeSocket {
  static OPEN = 1;
  static last: FakeSocket;
  readyState = 0;
  sent: Buffer[] = [];
  private listeners: Record<string, Listener[]> = {};
  constructor(readonly url: string) {
    FakeSocket.last = this;
  }
  addEventListener(type: string, listener: Listener) {
    (this.listeners[type] ??= []).push(listener);
  }
  emit(type: string, event: { data?: unknown } = {}) {
    if (type === 'open') this.readyState = 1;
    this.listeners[type]?.forEach((l) => l(event));
  }
  send(data: Buffer) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
    this.emit('close');
  }
}

const makeClient = () =>
  new TranscriptionClient('ws://test', 1000, FakeSocket as unknown as typeof WebSocket);

describe('TranscriptionClient', () => {
  beforeEach(() => vi.useRealTimers());

  it('connects, sends frames and reports replies', async () => {
    const client = makeClient();
    const replies: unknown[] = [];
    client.onReply = (r) => replies.push(r);

    const connecting = client.connect();
    FakeSocket.last.emit('open');
    await connecting;
    expect(client.isOpen).toBe(true);

    client.send('system', 4, Buffer.from([1, 2]));
    expect(FakeSocket.last.sent[0]).toEqual(Buffer.from([1, 0, 0, 0, 4, 1, 2]));

    FakeSocket.last.emit('message', { data: JSON.stringify({ type: 'transcript', sequence: 4, track: 'system', text: 'hi' }) });
    FakeSocket.last.emit('message', { data: 'not json' });
    FakeSocket.last.emit('message', { data: JSON.stringify({ type: 'something else' }) });
    expect(replies).toEqual([{ type: 'transcript', sequence: 4, track: 'system', text: 'hi' }]);
  });

  it('rejects when the connection fails', async () => {
    const client = makeClient();
    const connecting = client.connect();
    FakeSocket.last.emit('error');
    await expect(connecting).rejects.toThrow('Could not connect');
    expect(client.isOpen).toBe(false);
  });

  it('rejects when the server does not answer in time', async () => {
    vi.useFakeTimers();
    const client = makeClient();
    const connecting = client.connect();
    const failed = expect(connecting).rejects.toThrow('Timed out');
    await vi.advanceTimersByTimeAsync(1000);
    await failed;
  });

  it('reports a lost connection, but not one closed on purpose', async () => {
    const client = makeClient();
    const onClose = vi.fn();
    client.onClose = onClose;

    let connecting = client.connect();
    FakeSocket.last.emit('open');
    await connecting;
    FakeSocket.last.emit('close');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(client.isOpen).toBe(false);

    connecting = client.connect();
    FakeSocket.last.emit('open');
    await connecting;
    client.close();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
