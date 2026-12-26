import levelsJson from '../data/levels.json' with { type: 'json' };
import glyphsJson from '../data/glyphs.json' with { type: 'json' };
import collectionJson from '../data/collection.json' with { type: 'json' };
import type { LevelsFile, GlyphMap, CollectionMap } from '@chaizi/core';

export const levelsFile = levelsJson as unknown as LevelsFile;
export const glyphs = glyphsJson as unknown as GlyphMap;
export const collection = collectionJson as unknown as CollectionMap;

export const levels = levelsFile.levels;
export const chapters = levelsFile.chapters;
export const dailyPool = levelsFile.dailyPool;

export const levelById: Record<string, LevelsFile['levels'][number]> = Object.fromEntries(
  levels.map((lv) => [lv.id, lv]),
);

export function getLevel(id: string) {
  return levelById[id];
}

/** All characters that can ever enter the collection book. */
export const collectibleChars = Object.keys(collection);
