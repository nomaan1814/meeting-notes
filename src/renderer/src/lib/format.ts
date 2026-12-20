/** 75 -> "01:15" */
export function clock(seconds: number): string {
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(Math.floor(seconds % 60)).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function dateText({ createdAt, seconds }: { createdAt: string; seconds: number }): string {
  const date = new Date(createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  return `${date} · ${clock(seconds)}`;
}
