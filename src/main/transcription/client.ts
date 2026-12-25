import type { LiveTrack } from '../../shared/types';

export type Reply =
  | { type: 'transcript'; sequence: number; track: LiveTrack; text: string }
  | { type: 'error'; sequence: number | null; track: LiveTrack | null; code: string; message: string };

const TRACK_BYTE: Record<LiveTrack, number> = { mic: 0, system: 1 };

/** One chunk as the backend expects it: 1 byte track, 4 bytes sequence, then the audio */
export function encodeFrame(track: LiveTrack, sequence: number, pcm: Buffer): Buffer {
  const header = Buffer.alloc(5);
  header.writeUInt8(TRACK_BYTE[track], 0);
  header.writeUInt32BE(sequence, 1);
  return Buffer.concat([header, pcm]);
}

function parseReply(data: unknown): Reply | null {
  if (typeof data !== 'string') return null;
  try {
    const reply = JSON.parse(data) as Reply;
    return reply.type === 'transcript' || reply.type === 'error' ? reply : null;
  } catch {
    return null;
  }
}

/** The connection to the backend */
export class TranscriptionClient {
  onReply: (reply: Reply) => void = () => {};
  /** Called when an open connection closes */
  onClose: () => void = () => {};
  private socket: WebSocket | null = null;

  constructor(
    /** The address, or a function that makes it (the address contains a login token that runs out) */
    private readonly url: string | (() => Promise<string>),
    private readonly connectTimeoutMs = 5000,
    private readonly WebSocketImpl: typeof WebSocket = WebSocket,
  ) {}

  get isOpen(): boolean {
    return this.socket !== null && this.socket.readyState === this.WebSocketImpl.OPEN;
  }

  async connect(): Promise<void> {
    const url = typeof this.url === 'string' ? this.url : await this.url();
    return new Promise((resolve, reject) => {
      const socket = new this.WebSocketImpl(url);
      const timer = setTimeout(() => {
        socket.close();
        reject(new Error('Timed out'));
      }, this.connectTimeoutMs);

      socket.addEventListener('open', () => {
        clearTimeout(timer);
        this.socket = socket;
        resolve();
      });
      socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('Could not connect'));
      });
      socket.addEventListener('message', (event) => {
        const reply = parseReply(event.data);
        if (reply) this.onReply(reply);
      });
      socket.addEventListener('close', () => {
        if (this.socket !== socket) return;
        this.socket = null;
        this.onClose();
      });
    });
  }

  send(track: LiveTrack, sequence: number, pcm: Buffer): void {
    this.socket?.send(encodeFrame(track, sequence, pcm));
  }

  close(): void {
    const socket = this.socket;
    this.socket = null; // closing on purpose is not reported as a lost connection
    socket?.close();
  }
}
