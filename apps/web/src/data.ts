import { levels, levelById, chapters, dailyPool, glyphs, collection, collectibleChars } from '@chaizi/data';
import type { LevelData } from '@chaizi/core';

export { levels, levelById, chapters, dailyPool, glyphs, collection, collectibleChars };

export const storyOrder: string[] = chapters.flatMap((c) => c.levels);

export function nextStoryLevel(id: string): string | null {
  const i = storyOrder.indexOf(id);
  return i >= 0 && i + 1 < storyOrder.length ? storyOrder[i + 1] : null;
}

export function prevStoryLevel(id: string): string | null {
  const i = storyOrder.indexOf(id);
  return i > 0 ? storyOrder[i - 1] : null;
}

export function levelNumber(id: string): number {
  return storyOrder.indexOf(id) + 1;
}

export function phraseOf(id: string): string {
  return levelById[id]?.phrase ?? id;
}

export const TOTAL_STARS = storyOrder.length * 3;
export const TOTAL_COLLECTIBLE = collectibleChars.length;
export const TOTAL_LEVELS = levels.length;

export type { LevelData };
