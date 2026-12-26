/** One contiguous stroke range: [char index, start stroke, stroke count]. */
export type Run = [ci: number, st: number, c: number];

export type AnswerData = {
  /** The character the strokes form. */
  c: string;
  /** Pinyin shown above the tile. */
  p: string;
  /** Every equivalent way to select the strokes; each way is a list of runs. */
  a: Run[][];
};

export type LevelData = {
  id: string;
  phrase: string;
  note: string;
  chapter: string;
  chars: string[];
  answers: AnswerData[];
};

export type LevelsFile = {
  chapters: { name: string; levels: string[] }[];
  levels: LevelData[];
  dailyPool: string[];
};

export type GlyphData = {
  /** SVG path per stroke, authored in a 1024 grid with y pointing up. */
  s: string[];
  /** Stroke median polylines, same coordinate system. */
  m: [number, number][][];
  /** Stroke count. */
  n: number;
};

export type GlyphMap = Record<string, GlyphData>;

export type CollectionEntry = {
  p: string;
  r: 'common' | 'radical';
  from: string;
  levels: string[];
  g?: string;
};

export type CollectionMap = Record<string, CollectionEntry>;

export type Stars = 0 | 1 | 2 | 3;
