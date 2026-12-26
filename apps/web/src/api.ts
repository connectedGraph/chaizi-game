/** Leaderboard API client (same-origin /api; Vite dev & preview proxy to 127.0.0.1:8686). */

export type LeaderboardEntry = {
  rank: number;
  name: string;
  score: number;
  found: number;
  total: number;
  timeMs: number;
  stars: number;
  comboMax: number;
  at: string;
  mine?: boolean;
};

export type LeaderboardData = {
  date: string;
  total: number;
  entries: LeaderboardEntry[];
  me: LeaderboardEntry | null;
};

export type ScorePayload = {
  date: string;
  clientId: string;
  name: string;
  score: number;
  found: number;
  total: number;
  timeMs: number;
  stars: number;
  comboMax: number;
};

export type SubmitResult = {
  ok: true;
  improved: boolean;
  rank: number;
  total: number;
  entry: Omit<LeaderboardEntry, 'mine'>;
};

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '';

async function request<T>(path: string, init?: RequestInit, timeoutMs = 4500): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}${path}`, { ...init, signal: ctrl.signal });
    const data = (await res.json().catch(() => null)) as T | null;
    if (!res.ok || data == null) {
      const err = (data as { error?: string } | null)?.error ?? `http_${res.status}`;
      throw new Error(err);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export function submitScore(payload: ScorePayload): Promise<SubmitResult> {
  return request<SubmitResult>('/api/leaderboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function fetchLeaderboard(date: string, clientId?: string, limit = 20): Promise<LeaderboardData> {
  const q = new URLSearchParams({ date, limit: String(limit) });
  if (clientId) q.set('clientId', clientId);
  return request<LeaderboardData>(`/api/leaderboard?${q.toString()}`);
}

export function fetchHealth(): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>('/api/health', undefined, 2500);
}
