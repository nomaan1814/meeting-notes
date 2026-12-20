// Sends a WAV file to the running backend, the way the desktop app will, and prints the transcript.
// A developer tool for trying the backend by hand. It is not part of the backend.
//
// 1. Start the backend in another terminal:  npm run start:dev
// 2. Run:  node scripts/send-wav.mjs "<file.wav>" [--seconds 30] [--track mic|system] [--url ws://127.0.0.1:5000/transcription]
//
// The file must be 16 kHz, mono, 16-bit, like the recordings the desktop app saves.
// Every 30 seconds of audio is one request to Groq, and the free plan is small, so use a short file.

import { readFile } from 'node:fs/promises';
import { WebSocket } from 'ws';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const file = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
const url = option('url', 'ws://127.0.0.1:5000/transcription');
const chunkSeconds = Number(option('seconds', '30'));
const track = option('track', 'mic') === 'system' ? 1 : 0;
const MAX_WAITING = 3; // stay under the backend's limit of chunks at once

if (!file) {
  console.error('Usage: node scripts/send-wav.mjs <file.wav> [--seconds 30] [--track mic|system] [--url ws://...]');
  process.exit(1);
}

/** Returns the raw audio from a WAV file, after checking its format */
function readAudio(wav) {
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Not a WAV file');
  }
  let format;
  for (let pos = 12; pos + 8 <= wav.length; ) {
    const id = wav.toString('ascii', pos, pos + 4);
    const size = wav.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (id === 'fmt ') {
      format = { channels: wav.readUInt16LE(body + 2), rate: wav.readUInt32LE(body + 4), bits: wav.readUInt16LE(body + 14) };
    } else if (id === 'data') {
      if (!format) throw new Error('WAV has no format section');
      if (format.channels !== 1 || format.rate !== 16000 || format.bits !== 16) {
        throw new Error(`Need 16 kHz mono 16-bit, got ${format.rate} Hz, ${format.channels} channel(s), ${format.bits}-bit`);
      }
      return wav.subarray(body, Math.min(body + size, wav.length));
    }
    pos = body + size + (size % 2);
  }
  throw new Error('WAV has no audio data');
}

const audio = readAudio(await readFile(file));
const chunkBytes = Math.max(2, Math.floor(chunkSeconds * 16000) * 2);
const chunks = [];
for (let offset = 0; offset < audio.length; offset += chunkBytes) chunks.push(audio.subarray(offset, offset + chunkBytes));

console.log(`${(audio.length / 32000).toFixed(0)} s of audio in ${chunks.length} chunk(s) of up to ${chunkSeconds} s. Connecting to ${url} ...`);

const frame = (sequence, payload) => {
  const header = Buffer.alloc(5);
  header.writeUInt8(track, 0);
  header.writeUInt32BE(sequence, 1);
  return Buffer.concat([header, payload]);
};

const socket = new WebSocket(url);
const results = new Map();
let next = 0;
const started = Date.now();

const sendNext = () => {
  if (next < chunks.length) {
    socket.send(frame(next, chunks[next]));
    next++;
  }
};

socket.on('open', () => {
  for (let i = 0; i < MAX_WAITING; i++) sendNext();
});

socket.on('message', (data) => {
  const reply = JSON.parse(data.toString());
  const label = `chunk ${reply.sequence} (${((Date.now() - started) / 1000).toFixed(1)} s)`;
  if (reply.type === 'transcript') {
    console.log(`${label}: ${reply.text.trim() || '(no speech)'}`);
    results.set(reply.sequence, reply.text.trim());
  } else {
    console.log(`${label}: ERROR ${reply.code}: ${reply.message}`);
    results.set(reply.sequence, `[${reply.code}]`);
  }
  sendNext();
  if (results.size === chunks.length) socket.close();
});

socket.on('close', () => {
  console.log('\nFull transcript, in order:\n');
  console.log([...results.entries()].sort((a, b) => a[0] - b[0]).map(([, text]) => text).join(' '));
  process.exit(0);
});

socket.on('error', (err) => {
  console.error(`Could not connect: ${err.message}. Is the backend running? (npm run start:dev)`);
  process.exit(1);
});
