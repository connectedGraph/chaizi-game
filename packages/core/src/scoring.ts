import type { Stars } from './types.ts';

export const BASE_POINTS = 100;
export const COMBO_STEP = 20;
export const COMBO_CAP = 5;
export const TIME_BONUS_PER_SEC = 5;
export const STAR3_MIN_TIME_RATIO = 0.35;
export const STAR2_MIN_TIME_RATIO = 0.15;
export const STAR2_MAX_HINTS = 2;

/** Total countdown budget for a level, in seconds. */
export function timeLimitSeconds(answerCount: number): number {
  return 60 + answerCount * 10;
}

/** Points for a correct find given the current combo streak before it. */
export function findPoints(comboBefore: number): number {
  return BASE_POINTS + COMBO_STEP * Math.min(Math.max(comboBefore, 0), COMBO_CAP);
}

/** Extra points for finishing with time to spare. */
export function timeBonus(remainingSeconds: number): number {
  return Math.max(0, Math.floor(remainingSeconds)) * TIME_BONUS_PER_SEC;
}

/** 0 when not completed; otherwise 1-3 stars by remaining time and hints used. */
export function computeStars(params: { completed: boolean; timeRatio: number; hintsUsed: number }): Stars {
  const { completed, timeRatio, hintsUsed } = params;
  if (!completed) return 0;
  if (hintsUsed === 0 && timeRatio >= STAR3_MIN_TIME_RATIO) return 3;
  if (hintsUsed <= STAR2_MAX_HINTS && timeRatio >= STAR2_MIN_TIME_RATIO) return 2;
  return 1;
}

/** Upper bound of a plausible run score, used to sanity-check leaderboard submissions. */
export function maxPlausibleScore(answerCount: number): number {
  let total = 0;
  for (let i = 0; i < answerCount; i++) total += findPoints(i);
  return total + timeBonus(timeLimitSeconds(answerCount));
}
