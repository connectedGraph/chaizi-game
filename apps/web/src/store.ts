import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { addDays, evaluateAchievements, type ProfileStats, type Stars } from '@chaizi/core';
import type { ScorePayload } from './api';

export type LevelResult = { cleared: boolean; stars: Stars; bestScore: number; bestTimeMs: number };
export type DailyBest = { score: number; timeMs: number; stars: Stars };
export type PendingScore = { id: string; payload: ScorePayload; createdAt: number };

type LevelRecord = { stars: Stars; score: number; timeMs: number; hintsUsed: number };
type DailyRecord = { score: number; timeMs: number; stars: Stars };

export type GameState = {
  levels: Record<string, LevelResult>;
  skipped: Record<string, true>;
  perfect: Record<string, true>;
  collection: Record<string, number>;
  achievements: Record<string, number>;
  daily: { lastDate: string; streak: number; completed: string[]; best: Record<string, DailyBest> };
  settings: { sound: boolean; vibrate: boolean };
  profile: { clientId: string; name: string };
  stats: { totalFound: number; maxCombo: number };
  pending: PendingScore[];

  setSetting: (key: 'sound' | 'vibrate', value: boolean) => void;
  setName: (name: string) => void;
  addCollected: (chars: string[]) => number;
  noteCombo: (combo: number) => void;
  recordLevel: (levelId: string, r: LevelRecord) => string[];
  markSkipped: (levelId: string) => void;
  recordDaily: (date: string, r: DailyRecord) => string[];
  queuePending: (payload: ScorePayload) => void;
  dropPending: (id: string) => void;
  resetProgress: () => void;
};

export function makeClientId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().replace(/-/g, '').slice(0, 20);
    }
  } catch {
    /* ignore */
  }
  return 'c' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function sanitizeName(raw: string): string {
  return Array.from(raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().replace(/\s+/g, ' ')).slice(0, 12).join('');
}

export function computeStats(s: Pick<GameState, 'levels' | 'perfect' | 'collection' | 'stats' | 'daily'>): ProfileStats {
  const results = Object.values(s.levels);
  const completed = new Set(s.daily.completed);
  return {
    completedLevels: results.filter((r) => r.cleared).length,
    totalStars: results.reduce((sum, r) => sum + r.stars, 0),
    threeStarLevels: results.filter((r) => r.stars === 3).length,
    collectedCount: Object.keys(s.collection).length,
    maxCombo: s.stats.maxCombo,
    dailyStreak: s.daily.streak,
    dailyCompleted: completed.size,
    totalFound: s.stats.totalFound,
    perfectLevels: Object.keys(s.perfect).length,
  };
}

function diffAchievements(stats: ProfileStats, current: Record<string, number>): Record<string, number> | null {
  const now = Date.now();
  let next: Record<string, number> | null = null;
  for (const a of evaluateAchievements(stats, current)) {
    if (a.unlocked && current[a.id] === undefined) {
      next = next ?? { ...current };
      next[a.id] = now;
    }
  }
  return next;
}

const initial = {
  levels: {} as Record<string, LevelResult>,
  skipped: {} as Record<string, true>,
  perfect: {} as Record<string, true>,
  collection: {} as Record<string, number>,
  achievements: {} as Record<string, number>,
  daily: { lastDate: '', streak: 0, completed: [] as string[], best: {} as Record<string, DailyBest> },
  settings: { sound: true, vibrate: true },
  profile: { clientId: makeClientId(), name: '' },
  stats: { totalFound: 0, maxCombo: 0 },
  pending: [] as PendingScore[],
};

export const useGame = create<GameState>()(
  persist(
    (set, get) => ({
      ...initial,
      setSetting: (key, value) => set((s) => ({ settings: { ...s.settings, [key]: value } })),
      setName: (name) => set((s) => ({ profile: { ...s.profile, name: sanitizeName(name) } })),
      addCollected: (chars) => {
        const s = get();
        const now = Date.now();
        let fresh = 0;
        const collection = { ...s.collection };
        for (const ch of chars) {
          if (collection[ch] === undefined) {
            collection[ch] = now;
            fresh++;
          }
        }
        set({ collection, stats: { ...s.stats, totalFound: s.stats.totalFound + chars.length } });
        return fresh;
      },
      noteCombo: (combo) => {
        const s = get();
        if (combo > s.stats.maxCombo) set({ stats: { ...s.stats, maxCombo: combo } });
      },
      recordLevel: (levelId, r) => {
        const s = get();
        const prev = s.levels[levelId];
        const stars = Math.max(prev?.stars ?? 0, r.stars) as Stars;
        const levels = {
          ...s.levels,
          [levelId]: {
            cleared: true,
            stars,
            bestScore: Math.max(prev?.bestScore ?? 0, r.score),
            bestTimeMs: prev?.bestTimeMs ? Math.min(prev.bestTimeMs, r.timeMs) : r.timeMs,
          },
        };
        const perfect = r.hintsUsed === 0 ? { ...s.perfect, [levelId]: true as const } : s.perfect;
        const base = { ...s, levels, perfect };
        const stats = computeStats(base);
        const nextAch = diffAchievements(stats, s.achievements);
        set({ levels, perfect, achievements: nextAch ?? s.achievements });
        return nextAch ? Object.keys(nextAch).filter((id) => s.achievements[id] === undefined) : [];
      },
      markSkipped: (levelId) => set((s) => (s.skipped[levelId] ? s : { skipped: { ...s.skipped, [levelId]: true } })),
      recordDaily: (date, r) => {
        const s = get();
        const d = s.daily;
        const firstToday = !d.completed.includes(date);
        const completed = firstToday ? [...d.completed, date].slice(-120) : d.completed;
        let streak = d.streak;
        let lastDate = d.lastDate;
        if (firstToday) {
          streak = d.lastDate === addDays(date, -1) ? d.streak + 1 : 1;
          lastDate = date;
        }
        const prevBest = d.best[date];
        const better = !prevBest || r.score > prevBest.score || (r.score === prevBest.score && r.timeMs < prevBest.timeMs);
        const best = better ? { ...d.best, [date]: { score: r.score, timeMs: r.timeMs, stars: r.stars } } : d.best;
        const daily = { lastDate, streak, completed, best };
        const base = { ...s, daily };
        const stats = computeStats(base);
        const nextAch = diffAchievements(stats, s.achievements);
        set({ daily, achievements: nextAch ?? s.achievements });
        return nextAch ? Object.keys(nextAch).filter((id) => s.achievements[id] === undefined) : [];
      },
      queuePending: (payload) =>
        set((s) => ({ pending: [...s.pending.filter((p) => p.payload.date !== payload.date).slice(-9), { id: makeClientId(), payload, createdAt: Date.now() }] })),
      dropPending: (id) => set((s) => ({ pending: s.pending.filter((p) => p.id !== id) })),
      resetProgress: () => {
        const s = get();
        set({ ...initial, profile: s.profile, settings: s.settings });
      },
    }),
    {
      name: 'chaizi-game-v1',
      version: 1,
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<GameState>;
        return {
          ...current,
          ...p,
          levels: p.levels ?? current.levels,
          skipped: p.skipped ?? current.skipped,
          perfect: p.perfect ?? current.perfect,
          collection: p.collection ?? current.collection,
          achievements: p.achievements ?? current.achievements,
          daily: { ...current.daily, ...(p.daily ?? {}) },
          settings: { ...current.settings, ...(p.settings ?? {}) },
          profile: { ...current.profile, ...(p.profile ?? {}) },
          stats: { ...current.stats, ...(p.stats ?? {}) },
          pending: p.pending ?? current.pending,
        };
      },
    },
  ),
);

export const EMPTY_STATS: ProfileStats = {
  completedLevels: 0,
  totalStars: 0,
  threeStarLevels: 0,
  collectedCount: 0,
  maxCombo: 0,
  dailyStreak: 0,
  dailyCompleted: 0,
  totalFound: 0,
  perfectLevels: 0,
};
