import type { AnswerData, Run } from './types.ts';

/** Selection key for one stroke: char slot * 100 + stroke index (a glyph has < 100 strokes). */
export function strokeKey(ci: number, si: number): number {
  return ci * 100 + si;
}

export function runKeys(run: Run): number[] {
  const keys: number[] = [];
  const [ci, st, c] = run;
  for (let s = st; s < st + c; s++) keys.push(strokeKey(ci, s));
  return keys;
}

/** Expand one alternative (a list of runs) into the full set of stroke keys. */
export function altKeys(alt: Run[]): number[] {
  return alt.flatMap(runKeys);
}

/** Order-independent string key for a stroke selection. */
export function canonicalKey(keys: Iterable<number>): string {
  const arr = Array.from(new Set(keys));
  arr.sort((a, b) => a - b);
  return arr.join(',');
}

export type AnswerIndex = Map<string, number[]>;

/** Map every alternative of every answer to the answer index it satisfies. */
export function buildAnswerIndex(answers: AnswerData[]): AnswerIndex {
  const index: AnswerIndex = new Map();
  answers.forEach((ans, ai) => {
    for (const alt of ans.a) {
      const k = canonicalKey(altKeys(alt));
      const bucket = index.get(k);
      if (!bucket) index.set(k, [ai]);
      else if (!bucket.includes(ai)) bucket.push(ai);
    }
  });
  return index;
}

/** Answer indices whose stroke set equals the selection exactly. */
export function findMatches(index: AnswerIndex, selected: Iterable<number>): number[] {
  const k = canonicalKey(selected);
  if (!k) return [];
  return index.get(k) ?? [];
}
