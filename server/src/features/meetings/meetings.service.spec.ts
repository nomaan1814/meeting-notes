import { readWavHeader } from './audio-storage';
import { escapeLike, purgeAt } from './meetings.service';

function header(overrides: { rate?: number; channels?: number; bits?: number } = {}): Buffer {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.write('WAVEfmt ', 8);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(overrides.channels ?? 1, 22);
  h.writeUInt32LE(overrides.rate ?? 16000, 24);
  h.writeUInt16LE(overrides.bits ?? 16, 34);
  return h;
}

describe('readWavHeader', () => {
  it('AC-9: accepts 16 kHz mono 16-bit and returns the audio length', () => {
    expect(readWavHeader(header(), 44 + 32000)).toBe(32000);
  });

  it('AC-9: refuses other formats and non-WAV data', () => {
    expect(readWavHeader(header({ rate: 44100 }), 1000)).toBeNull();
    expect(readWavHeader(header({ channels: 2 }), 1000)).toBeNull();
    expect(readWavHeader(header({ bits: 8 }), 1000)).toBeNull();
    expect(readWavHeader(Buffer.from('not a wav file'), 1000)).toBeNull();
    expect(readWavHeader(Buffer.alloc(44), 1000)).toBeNull();
  });
});

describe('escapeLike', () => {
  it('AC-10: makes %, _ and \\ plain text', () => {
    expect(escapeLike('100%_a\\b')).toBe('100\\%\\_a\\\\b');
  });
});

describe('purgeAt', () => {
  it('trash: removal is 2 days after deletion', () => {
    const deleted = new Date('2026-12-20T10:00:00Z');
    expect(purgeAt(deleted, 2).toISOString()).toBe('2026-12-22T10:00:00.000Z');
  });
});
