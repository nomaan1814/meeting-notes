import {
  bestLines,
  countWords,
  formatLine,
  isUsable,
  splitIntoParts,
  toTranscriptText,
  usableLines,
  type Line,
} from './transcript-text';

const line = (
  startSeconds: number,
  track: Line['track'],
  text: string,
  extra: Partial<Line> = {},
): Line => ({
  sequence: Math.floor(startSeconds / 30),
  track,
  startSeconds,
  text,
  ...extra,
});

describe('usable lines', () => {
  it('AC-3: leaves out errors, empty lines and filler-only lines', () => {
    const lines = [
      line(0, 'mic', 'We should launch on Friday'),
      line(0, 'system', '', { error: 'Too many requests' }),
      line(30, 'mic', '   '),
      line(30, 'system', 'Thank you.'),
      line(60, 'system', 'you'),
      line(60, 'mic', '...'),
      line(90, 'mic', 'Thank you for the update, Priya'),
    ];
    expect(usableLines(lines).map((l) => l.text)).toEqual([
      'We should launch on Friday',
      'Thank you for the update, Priya',
    ]);
    expect(isUsable(line(0, 'mic', 'Okay'))).toBe(false);
  });

  it('counts words', () => {
    expect(countWords([line(0, 'mic', 'one two  three'), line(30, 'mic', 'four')])).toBe(4);
  });
});

describe('transcript text', () => {
  it('AC-3: writes [mm:ss] You|Others|Recording: text', () => {
    expect(formatLine(line(210, 'system', ' hello   there '))).toBe('[03:30] Others: hello there');
    expect(formatLine(line(5, 'mic', 'hi'))).toBe('[00:05] You: hi');
    expect(formatLine(line(65, 'mixed', 'hi'))).toBe('[01:05] Recording: hi');
  });

  it('puts the lines in time order, the microphone first', () => {
    const text = toTranscriptText([
      line(30, 'system', 'c'),
      line(0, 'system', 'b'),
      line(0, 'mic', 'a'),
    ]);
    expect(text).toBe('[00:00] You: a\n[00:00] Others: b\n[00:30] Others: c');
  });
});

describe('splitIntoParts', () => {
  const minute = (m: number, text = 'word') => line(m * 60, 'mic', text);

  it('AC-7: keeps a short transcript in one part', () => {
    expect(splitIntoParts([minute(0), minute(3), minute(9)], 10, 100000)).toHaveLength(1);
  });

  it('AC-7: cuts every N minutes', () => {
    const parts = splitIntoParts(
      [minute(0), minute(5), minute(10), minute(14), minute(25)],
      10,
      100000,
    );
    expect(parts.map((p) => p.length)).toEqual([2, 2, 1]);
  });

  it('cuts a part that would be too long, even inside the same minutes', () => {
    const long = Array.from({ length: 10 }, (_, i) => line(i * 30, 'mic', 'x'.repeat(100)));
    const parts = splitIntoParts(long, 10, 350);
    expect(parts.length).toBeGreaterThan(2);
    expect(parts.flat()).toHaveLength(10);
    for (const part of parts) expect(toTranscriptText(part).length).toBeLessThanOrEqual(350);
  });

  it('gives nothing for nothing', () => {
    expect(splitIntoParts([], 10, 1000)).toEqual([]);
  });
});

describe('bestLines', () => {
  const lines = [
    line(0, 'mic', 'Welcome everyone to the weekly sync'),
    line(30, 'system', 'The budget for the campaign is fifty thousand'),
    line(60, 'mic', 'Lunch is at one'),
    line(90, 'system', 'Marketing wants more budget next quarter'),
    line(120, 'mic', 'Bye'),
  ];

  it('AC-15: picks the lines that share words with the question, in time order, within the limit', () => {
    const picked = bestLines(lines, 'What was said about the budget?', 130);
    const text = picked.map((l) => l.text);
    expect(text).toContain('The budget for the campaign is fifty thousand');
    expect(text).toContain('Marketing wants more budget next quarter');
    expect(picked.map((l) => l.startSeconds)).toEqual(
      [...picked.map((l) => l.startSeconds)].sort((a, b) => a - b),
    );
    expect(toTranscriptText(picked).length).toBeLessThanOrEqual(130);
  });

  it('takes everything when it fits', () => {
    expect(bestLines(lines, 'budget', 100000)).toHaveLength(5);
  });

  it('still returns something when no word matches', () => {
    expect(bestLines(lines, 'zebra', 100).length).toBeGreaterThan(0);
  });
});
