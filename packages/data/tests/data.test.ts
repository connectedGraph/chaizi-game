import test from 'node:test';
import assert from 'node:assert/strict';
import { altKeys, canonicalKey, buildAnswerIndex, timeLimitSeconds } from '@chaizi/core';
import { levels, chapters, dailyPool, glyphs, collection, collectibleChars, getLevel } from '../src/index.ts';

test('story: 3 chapters x 4 levels, unique ids, daily pool covers every level', () => {
  assert.equal(chapters.length, 3);
  for (const ch of chapters) assert.equal(ch.levels.length, 4);
  const ids = levels.map((l) => l.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(levels.length >= 12);
  for (const id of dailyPool) assert.ok(getLevel(id), `daily pool level ${id}`);
  assert.equal(new Set(dailyPool).size, dailyPool.length);
  for (const lv of levels) {
    assert.equal(lv.chars.join(''), lv.phrase);
    assert.ok(lv.phrase.length >= 2 && lv.phrase.length <= 5);
    assert.ok(lv.note.length > 0 && lv.chapter.length > 0);
  }
});

test('answers: every alternative references valid strokes and unique characters', () => {
  for (const lv of levels) {
    const seen = new Set<string>();
    for (const ans of lv.answers) {
      assert.ok(!seen.has(ans.c), `${lv.phrase}: duplicate answer ${ans.c}`);
      seen.add(ans.c);
      assert.ok(ans.p.length > 0, `${lv.phrase}: missing pinyin for ${ans.c}`);
      assert.ok(ans.a.length >= 1);
      for (const alt of ans.a) {
        assert.ok(alt.length >= 1);
        for (const [ci, st, c] of alt) {
          assert.ok(Number.isInteger(ci) && ci >= 0 && ci < lv.chars.length, `${lv.phrase} ${ans.c} ci`);
          const n = glyphs[lv.chars[ci]].n;
          assert.ok(c > 0 && st >= 0 && st + c <= n, `${lv.phrase} ${ans.c} range ${st}+${c} > ${n}`);
        }
      }
    }
    // every phrase character is itself an answer via the whole glyph
    for (let ci = 0; ci < lv.chars.length; ci++) {
      const ch = lv.chars[ci];
      const ans = lv.answers.find((a) => a.c === ch);
      assert.ok(ans, `${lv.phrase}: root char ${ch} missing`);
      const full = canonicalKey(altKeys([[ci, 0, glyphs[ch].n]]));
      assert.ok(ans!.a.some((alt) => canonicalKey(altKeys(alt)) === full), `${lv.phrase}: ${ch} full-glyph alt`);
    }
    // index has no cross-answer collisions for distinct characters
    const index = buildAnswerIndex(lv.answers);
    for (const [key, list] of index) {
      if (list.length > 1) {
        const chars = list.map((i) => lv.answers[i].c);
        assert.equal(new Set(chars).size, 1, `${lv.phrase}: ambiguous selection ${key} -> ${chars.join(',')}`);
      }
    }
  }
});

test('glyphs: every phrase char exists, strokes/medians consistent, time budget sane', () => {
  for (const lv of levels) {
    for (const ch of lv.chars) {
      const g = glyphs[ch];
      assert.ok(g, `glyph ${ch}`);
      assert.equal(g.s.length, g.n);
      assert.equal(g.m.length, g.n);
      for (const med of g.m) assert.ok(med.length >= 2);
    }
    assert.ok(lv.answers.length >= 5, `${lv.phrase}: too few answers`);
    assert.ok(timeLimitSeconds(lv.answers.length) >= 120);
  }
});

test('collection: covers every answer char, rarity/from/pinyin populated', () => {
  const all = new Set<string>();
  for (const lv of levels) for (const a of lv.answers) all.add(a.c);
  for (const ch of all) {
    const meta = collection[ch];
    assert.ok(meta, `collection ${ch}`);
    assert.ok(meta.p.length > 0);
    assert.ok(meta.r === 'common' || meta.r === 'radical');
    assert.ok(meta.from.length > 0);
    assert.ok(meta.levels.length > 0);
    for (const id of meta.levels) assert.ok(getLevel(id));
  }
  assert.equal(collectibleChars.length, Object.keys(collection).length);
  assert.ok(collectibleChars.length >= 100);
  // every phrase char must be renderable from stroke data
  for (const lv of levels) for (const ch of lv.chars) assert.ok(glyphs[ch], `glyph ${ch}`);
  // component chars are shown as text in the collection book, no glyph needed
  assert.ok(collectibleChars.length > Object.keys(glyphs).length);
});
