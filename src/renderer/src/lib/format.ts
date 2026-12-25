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

/** "Removed in 31 hours" */
export function timeLeft(purgeAt: string | undefined, now = Date.now()): string {
  if (!purgeAt) return '';
  const minutes = Math.round((Date.parse(purgeAt) - now) / 60000);
  if (minutes <= 0) return 'Will be removed soon';
  if (minutes < 60) return `Removed in ${minutes} minute${minutes === 1 ? '' : 's'}`;
  const hours = Math.round(minutes / 60);
  return `Removed in ${hours} hour${hours === 1 ? '' : 's'}`;
}
