import type { GlyphData } from './types.ts';

export type Point = { x: number; y: number };
export type Rect = { left: number; top: number; width: number; height: number };

export const VIEW_SIZE = 1024;
export const BASELINE = 900;
export const DEFAULT_HIT_THRESHOLD = 88;

/** Convert pointer client coordinates to glyph coordinates (1024 grid, y up). */
export function clientToGlyph(clientX: number, clientY: number, rect: Rect): Point {
  const vx = ((clientX - rect.left) / rect.width) * VIEW_SIZE;
  const vy = ((clientY - rect.top) / rect.height) * VIEW_SIZE;
  return { x: vx, y: BASELINE - vy };
}

export function distanceToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function distanceToPolyline(p: Point, pts: [number, number][]): number {
  if (pts.length === 0) return Infinity;
  if (pts.length === 1) return Math.hypot(p.x - pts[0][0], p.y - pts[0][1]);
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distanceToSegment(p.x, p.y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (d < best) best = d;
  }
  return best;
}

/** Nearest stroke whose median polyline is within threshold; -1 when none. */
export function pickStroke(p: Point, glyph: GlyphData, threshold = DEFAULT_HIT_THRESHOLD): number {
  let best = -1;
  let bestDist = threshold;
  for (let i = 0; i < glyph.m.length; i++) {
    const d = distanceToPolyline(p, glyph.m[i]);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}
