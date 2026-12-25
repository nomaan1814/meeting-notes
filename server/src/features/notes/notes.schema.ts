export interface Notes {
  title: string;
  summary: string;
  keyPoints: string[];
  decisions: Array<{ text: string; at: number | null }>;
  actionItems: Array<{ task: string; owner: string | null; due: string | null; at: number | null }>;
  openQuestions: string[];
}

const clean = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null;
  const text = value.trim().replace(/\s+/g, ' ');
  return text ? text.slice(0, max) : null;
};

const strings = (value: unknown, limit: number): string[] =>
  (Array.isArray(value) ? value : [])
    .map((v) => clean(v, 400))
    .filter((v): v is string => v !== null)
    .slice(0, limit);

/** A time the model gave is only believed if it is inside the meeting */
const at = (value: unknown, lengthSeconds: number): number | null => {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && /^\d+(\.\d+)?$/.test(value)
        ? Number(value)
        : NaN;
  return Number.isFinite(n) && n >= 0 && n <= lengthSeconds ? Math.round(n) : null;
};

const asObject = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

/** Checks what the model answered and returns clean notes, or null if it is not usable */
export function parseNotes(raw: unknown, lengthSeconds: number): Notes | null {
  const data = asObject(raw);
  if (!data) return null;
  const summary = clean(data.summary, 2000);
  if (!summary) return null;

  const decisions = (Array.isArray(data.decisions) ? data.decisions : []).flatMap((d) => {
    const item = asObject(d);
    const text = clean(item ? item.text : d, 400);
    return text ? [{ text, at: item ? at(item.at, lengthSeconds) : null }] : [];
  });

  const actionItems = (Array.isArray(data.actionItems) ? data.actionItems : []).flatMap((a) => {
    const item = asObject(a);
    const task = clean(item ? item.task : a, 400);
    return task && item
      ? [
          {
            task,
            owner: clean(item.owner, 100),
            due: clean(item.due, 100),
            at: at(item.at, lengthSeconds),
          },
        ]
      : task
        ? [{ task, owner: null, due: null, at: null }]
        : [];
  });

  return {
    title: clean(data.title, 120) ?? '',
    summary,
    keyPoints: strings(data.keyPoints, 20),
    decisions: decisions.slice(0, 20),
    actionItems: actionItems.slice(0, 30),
    openQuestions: strings(data.openQuestions, 15),
  };
}
