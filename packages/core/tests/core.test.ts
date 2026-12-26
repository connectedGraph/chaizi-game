import test from 'node:test';
import assert from 'node:assert/strict';
import {
  strokeKey, altKeys, canonicalKey, buildAnswerIndex, findMatches,
  clientToGlyph, distanceToSegment, pickStroke,
  timeLimitSeconds, findPoints, timeBonus, computeStars, maxPlausibleScore,
  dateKey, addDays, isValidDateKey, dailyIndex, dailyLevelId, msUntilNextLocalMidnight,
  evaluateAchievements, ACHIEVEMENTS,
} from '../src/index.ts';
import type { AnswerData, GlyphData } from '../src/index.ts';

test('keys: strokeKey and altKeys expand runs', () => {
  assert.equal(strokeKey(1, 2), 102);
  assert.deepEqual(altKeys([[0, 0, 2], [1, 3, 1]]), [0, 1, 103]);
});

test('matching: selection equals an alternative exactly', () => {
  const answers: AnswerData[] = [
    { c: '又', p: 'yòu', a: [[[0, 0, 2]]] },
    { c: '一', p: 'yī', a: [[[0, 6, 1]], [[2, 0, 1]]] },
    { c: '二', p: 'èr', a: [[[0, 6, 1], [0, 7, 1]]] },
  ];
  const index = buildAnswerIndex(answers);
  assert.deepEqual(findMatches(index, [1, 0]), [0]);          // order-free
  assert.deepEqual(findMatches(index, [6]), [1]);              // 一 via first alt
  assert.deepEqual(findMatches(index, [200]), [1]);            // 一 via second alt
  assert.deepEqual(findMatches(index, [6, 7]), [2]);
  assert.deepEqual(findMatches(index, [0]), []);               // prefix is not enough
  assert.deepEqual(findMatches(index, []), []);
  assert.equal(canonicalKey([3, 1, 3, 2]), '1,2,3');
});

test('hit: pointer mapping flips the y axis and picks the nearest median', () => {
  const rect = { left: 100, top: 50, width: 512, height: 512 };
  // glyph point (512, 450) -> view (512, 450) -> client (100+256, 50+225)
  const p = clientToGlyph(356, 275, rect);
  assert.ok(Math.abs(p.x - 512) < 1e-6 && Math.abs(p.y - 450) < 1e-6);
  assert.equal(distanceToSegment(0, 0, 10, 0, 20, 0), 10);
  const glyph: GlyphData = {
    s: ['', ''],
    m: [[[0, 0], [100, 0]], [[0, 200], [100, 200]]],
    n: 2,
  };
  assert.equal(pickStroke({ x: 50, y: 20 }, glyph), 0);
  assert.equal(pickStroke({ x: 50, y: 170 }, glyph), 1);
  assert.equal(pickStroke({ x: 50, y: 100 }, glyph), -1);
  assert.equal(pickStroke({ x: 50, y: 60 }, glyph, 70), 0);
});

test('scoring: combo bonus, time bonus, stars', () => {
  assert.equal(timeLimitSeconds(15), 210);
  assert.equal(findPoints(0), 100);
  assert.equal(findPoints(3), 160);
  assert.equal(findPoints(50), 200);                // capped
  assert.equal(timeBonus(30.7), 150);
  assert.equal(timeBonus(-5), 0);
  assert.equal(computeStars({ completed: false, timeRatio: 1, hintsUsed: 0 }), 0);
  assert.equal(computeStars({ completed: true, timeRatio: 0.5, hintsUsed: 0 }), 3);
  assert.equal(computeStars({ completed: true, timeRatio: 0.5, hintsUsed: 1 }), 2);
  assert.equal(computeStars({ completed: true, timeRatio: 0.1, hintsUsed: 0 }), 1);
  assert.equal(computeStars({ completed: true, timeRatio: 0.5, hintsUsed: 3 }), 1);
  const cap = maxPlausibleScore(15);
  let run = 0;
  for (let i = 0; i < 15; i++) run += findPoints(i);
  assert.equal(cap, run + timeBonus(timeLimitSeconds(15)));
  assert.ok(cap < 15 * 400);
});

test('daily: deterministic date -> level, date arithmetic', () => {
  assert.equal(dateKey(new Date(2026, 11, 27)), '2026-12-27');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.ok(isValidDateKey('2026-02-28'));
  assert.ok(!isValidDateKey('2026-02-30'));
  assert.ok(!isValidDateKey('20261227'));
  const pool = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  assert.equal(dailyLevelId('2026-12-27', pool), dailyLevelId('2026-12-27', pool));
  const seen = new Set<string>();
  for (let i = 0; i < 60; i++) seen.add(dailyLevelId(addDays('2026-12-01', i), pool));
  assert.equal(seen.size, pool.length);            // spread over the pool
  assert.throws(() => dailyIndex('2026-12-27', 0));
  const now = new Date(2026, 11, 27, 23, 0, 0);
  assert.equal(msUntilNextLocalMidnight(now), 60 * 60 * 1000);
});

test('achievements: unlock when metric reaches target', () => {
  const stats = {
    completedLevels: 1, totalStars: 3, threeStarLevels: 1, collectedCount: 31,
    maxCombo: 5, dailyStreak: 1, dailyCompleted: 1, totalFound: 20, perfectLevels: 0,
  };
  const states = evaluateAchievements(stats, {});
  const byId = Object.fromEntries(states.map((s) => [s.id, s]));
  assert.equal(states.length, ACHIEVEMENTS.length);
  assert.ok(byId['first-clear'].unlocked);
  assert.ok(byId['combo-5'].unlocked);
  assert.ok(byId['collect-30'].unlocked);
  assert.ok(!byId['combo-10'].unlocked);
  assert.equal(byId['star-3x5'].progress, 1);
  assert.ok(!byId['star-3x5'].unlocked);
  const stored = evaluateAchievements(stats, { 'star-3x5': 123 });
  assert.ok(stored.find((s) => s.id === 'star-3x5')!.unlocked);
});
