export interface Line {
  sequence: number;
  track: 'mic' | 'system' | 'mixed';
  startSeconds: number;
  text: string;
  error?: string | null;
}

const LABEL = { mic: 'You', system: 'Others', mixed: 'Recording' } as const;

// What speech recognition invents when it hears silence or noise
const FILLER =
  /^(thank you|thanks|thanks for watching|thank you for watching|bye|you|okay|ok|so|\.+|…)$/i;

/** Whether a line has words worth using */
export function isUsable(line: Line): boolean {
  if (line.error) return false;
  const text = line.text
    .trim()
    .replace(/[\s.!?,…]+$/g, '')
    .trim();
  return text.length > 0 && !FILLER.test(text);
}

export const usableLines = (lines: Line[]): Line[] => lines.filter(isUsable);

export function countWords(lines: Line[]): number {
  return lines.reduce((n, l) => n + l.text.split(/\s+/).filter(Boolean).length, 0);
}

export function clock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  return `${mm}:${String(total % 60).padStart(2, '0')}`;
}

/** `[03:30] Others: text` */
export function formatLine(line: Line): string {
  return `[${clock(line.startSeconds)}] ${LABEL[line.track]}: ${line.text.trim().replace(/\s+/g, ' ')}`;
}

/** Lines in order: by time, then the microphone before the others */
export function ordered(lines: Line[]): Line[] {
  const rank = { mic: 0, system: 1, mixed: 2 } as const;
  return [...lines].sort(
    (a, b) =>
      a.startSeconds - b.startSeconds || rank[a.track] - rank[b.track] || a.sequence - b.sequence,
  );
}

export function toTranscriptText(lines: Line[]): string {
  return ordered(lines).map(formatLine).join('\n');
}

/**
 * Cuts a transcript into parts of about `minutes` minutes. A part is also
 * cut when it would pass `maxChars`, so one request is never too large.
 */
export function splitIntoParts(lines: Line[], minutes: number, maxChars: number): Line[][] {
  const parts: Line[][] = [];
  let current: Line[] = [];
  let size = 0;
  let bucket = -1;
  for (const line of ordered(lines)) {
    const lineBucket = Math.floor(line.startSeconds / (minutes * 60));
    const length = formatLine(line).length + 1;
    if (current.length && (lineBucket !== bucket || size + length > maxChars)) {
      parts.push(current);
      current = [];
      size = 0;
    }
    bucket = lineBucket;
    current.push(line);
    size += length;
  }
  if (current.length) parts.push(current);
  return parts;
}

const WORD = /[\p{L}\p{N}]+/gu;
const STOP = new Set([
  'the',
  'a',
  'an',
  'and',
  'or',
  'of',
  'to',
  'in',
  'on',
  'for',
  'is',
  'was',
  'were',
  'it',
  'that',
  'this',
  'what',
  'who',
  'did',
  'do',
  'we',
  'you',
  'me',
  'my',
  'about',
  'with',
  'are',
  'be',
  'how',
  'when',
  'which',
  'there',
  'said',
  'say',
]);

const words = (text: string): string[] =>
  (text.toLowerCase().match(WORD) ?? []).filter((w) => w.length > 1 && !STOP.has(w));

/**
 * Picks the lines that best match a question, up to `maxChars`, and returns them in time order.
 * A line counts by how many of the question's words it has, plus a little for the lines next to it.
 */
export function bestLines(lines: Line[], question: string, maxChars: number): Line[] {
  const sorted = ordered(lines);
  const wanted = new Set(words(question));
  const score = sorted.map((line) =>
    wanted.size ? words(line.text).filter((w) => wanted.has(w)).length : 0,
  );
  const withNeighbours = score.map((s, i) => s * 3 + (score[i - 1] ?? 0) + (score[i + 1] ?? 0));

  const picked = new Set<number>();
  let size = 0;
  const byScore = sorted
    .map((_, i) => i)
    .sort((a, b) => withNeighbours[b] - withNeighbours[a] || a - b);
  for (const i of byScore) {
    const length = formatLine(sorted[i]).length + 1;
    if (size + length > maxChars) continue;
    picked.add(i);
    size += length;
  }
  return sorted.filter((_, i) => picked.has(i));
}
