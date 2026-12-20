// Checks that Groq's Whisper model works with a real WAV file, and shows your rate limits.
// This answers Q1 and Q2 of docs/specs/transcription.md. It is not part of the backend.
//
// 1. Get a free key at https://console.groq.com/keys
// 2. Copy .env.example to .env and put the key in it (do this yourself).
// 3. Use a short WAV, 30 seconds or less. A recording made with the desktop app works, e.g.
//      ~/Music/My Recordings/recording-....wav
// 4. Run from the server folder:
//      node --env-file=.env scripts/check-model.mjs "<path to the .wav>"

import { readFile } from 'node:fs/promises';

const key = process.env.GROQ_API_KEY;
const model = process.env.GROQ_TRANSCRIPTION_MODEL || 'whisper-large-v3-turbo';
const file = process.argv[2];

if (!key || key === 'your-key-here') {
  console.error('GROQ_API_KEY is missing. Put it in server/.env and run with --env-file=.env');
  process.exit(1);
}
if (!file) {
  console.error('Usage: node --env-file=.env scripts/check-model.mjs <path to a .wav file>');
  process.exit(1);
}

const wav = await readFile(file);
const seconds = Math.max(0, (wav.length - 44) / 32000);
console.log(`Sending ${(wav.length / 1024).toFixed(0)} KB (about ${seconds.toFixed(0)} s of audio) to ${model} ...`);

const form = new FormData();
form.append('file', new Blob([wav], { type: 'audio/wav' }), 'audio.wav');
form.append('model', model);

const started = Date.now();
try {
  const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: form,
    signal: AbortSignal.timeout(60_000),
  });
  const body = await res.text();
  console.log(`Answer after ${((Date.now() - started) / 1000).toFixed(1)} s: HTTP ${res.status}`);

  // Rate-limit headers show the real limits of your account (no secrets in them)
  for (const [name, value] of res.headers) {
    if (name.startsWith('x-ratelimit') || name === 'retry-after') console.log(`  ${name}: ${value}`);
  }

  console.log(body);
  if (!res.ok) {
    console.log('\nThe request failed. See the message above.');
    process.exit(1);
  }
  const text = JSON.parse(body).text;
  console.log(typeof text === 'string' ? '\nWorks: the answer has a "text" field.' : '\nThe answer has no "text" field. The spec must change.');
} catch (err) {
  console.error('Request failed:', err.message);
  process.exit(1);
}
