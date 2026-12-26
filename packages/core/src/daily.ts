/** Local calendar date as YYYY-MM-DD. */
export function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isValidDateKey(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

/** Add (or subtract) whole days to a YYYY-MM-DD key. */
export function addDays(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return dateKey(new Date(y, m - 1, d + delta));
}

/** FNV-1a 32-bit hash of the salted date string. */
export function dailyHash(dateStr: string): number {
  const s = `chaizi-daily-v1:${dateStr}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function dailyIndex(dateStr: string, poolSize: number): number {
  if (poolSize <= 0) throw new Error('empty daily pool');
  return dailyHash(dateStr) % poolSize;
}

export function dailyLevelId(dateStr: string, pool: string[]): string {
  return pool[dailyIndex(dateStr, pool.length)];
}

/** Milliseconds until the next local midnight. */
export function msUntilNextLocalMidnight(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next.getTime() - now.getTime();
}
