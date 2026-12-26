import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../src/app.ts';

const DATE = '2026-03-15';
const DATE_PREV = '2026-03-14';
const CLIENT_A = 'client-aaaaaa';
const CLIENT_B = 'client-bbbbbb';
const CLIENT_C = 'client-cccccc';

interface TestServer {
  baseUrl: string;
  dbPath: string;
  dir: string;
  close: () => Promise<void>;
}

async function startServer(opts: { now?: () => Date } = {}): Promise<TestServer> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chaizi-api-test-'));
  const dbPath = path.join(dir, 'leaderboard.db');
  const app = createApp({ dbPath, now: opts.now });
  const server = http.createServer(app.handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    dbPath,
    dir,
    close: async () => {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
      app.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

let s: TestServer;
// Controllable clock: tests move it forward to exercise timestamps and date windows.
let clock: { current: Date };

beforeEach(async () => {
  clock = { current: new Date(2026, 2, 15, 12, 0, 0) };
  s = await startServer({ now: () => clock.current });
});

afterEach(async () => {
  await s.close();
});

function assertJsonHeaders(res: Response): void {
  assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.equal(res.headers.get('access-control-allow-headers'), 'Content-Type');
  assert.equal(res.headers.get('access-control-allow-methods'), 'GET,POST,OPTIONS');
}

async function get(target: TestServer, pathname: string): Promise<{ res: Response; body: any }> {
  const res = await fetch(target.baseUrl + pathname);
  assertJsonHeaders(res);
  return { res, body: await res.json() };
}

async function post(target: TestServer, pathname: string, body: unknown): Promise<{ res: Response; body: any }> {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  const res = await fetch(target.baseUrl + pathname, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: raw,
  });
  assertJsonHeaders(res);
  return { res, body: await res.json() };
}

function leaderboardUrl(query: Record<string, string | number>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) params.set(key, String(value));
  return `/api/leaderboard?${params.toString()}`;
}

function buildPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    date: DATE,
    clientId: CLIENT_A,
    name: '甲',
    score: 500,
    found: 3,
    total: 5,
    timeMs: 30000,
    stars: 2,
    comboMax: 4,
    ...overrides,
  };
}

/** Expected entry shape (without `mine`) using the default buildPayload values. */
function entryBase(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    rank: 1,
    name: '甲',
    score: 500,
    found: 3,
    total: 5,
    timeMs: 30000,
    stars: 2,
    comboMax: 4,
    at: clock.current.toISOString(),
    ...overrides,
  };
}

function maxScoreFor(total: number): number {
  let combo = 0;
  for (let i = 0; i < total; i++) combo += Math.min(i, 5);
  return total * 100 + 20 * combo + (60 + total * 10) * 5;
}

test('GET /api/health and GET /api', async () => {
  const health = await get(s, '/api/health');
  assert.equal(health.res.status, 200);
  assert.deepEqual(health.body, { ok: true, service: 'chaizi-api' });

  const index = await get(s, '/api');
  assert.equal(index.res.status, 200);
  assert.deepEqual(index.body, { name: 'chaizi-api', endpoints: ['/api/health', '/api/leaderboard'] });
});

test('GET leaderboard is empty for a date with no runs', async () => {
  const plain = await get(s, leaderboardUrl({ date: DATE }));
  assert.equal(plain.res.status, 200);
  assert.deepEqual(plain.body, { date: DATE, total: 0, entries: [], me: null });

  const withClient = await get(s, leaderboardUrl({ date: DATE, clientId: CLIENT_A }));
  assert.equal(withClient.res.status, 200);
  assert.deepEqual(withClient.body, { date: DATE, total: 0, entries: [], me: null });
});

test('POST then GET returns rank 1, mine flag and me entry, without leaking clientId', async () => {
  const posted = await post(s, '/api/leaderboard', buildPayload());
  assert.equal(posted.res.status, 200);
  assert.deepEqual(posted.body, {
    ok: true,
    improved: true,
    rank: 1,
    total: 1,
    entry: entryBase(),
  });
  assert.ok(!('mine' in posted.body.entry));
  assert.ok(!JSON.stringify(posted.body).includes(CLIENT_A));

  const withMe = await get(s, leaderboardUrl({ date: DATE, clientId: CLIENT_A }));
  assert.equal(withMe.res.status, 200);
  assert.deepEqual(withMe.body, {
    date: DATE,
    total: 1,
    entries: [{ ...entryBase(), mine: true }],
    me: { ...entryBase(), mine: true },
  });
  assert.ok(!JSON.stringify(withMe.body).includes(CLIENT_A));

  const anonymous = await get(s, leaderboardUrl({ date: DATE }));
  assert.equal(anonymous.res.status, 200);
  assert.deepEqual(anonymous.body, {
    date: DATE,
    total: 1,
    entries: [{ ...entryBase(), mine: false }],
    me: null,
  });
  assert.ok(!JSON.stringify(anonymous.body).includes(CLIENT_A));

  const otherClient = await get(s, leaderboardUrl({ date: DATE, clientId: CLIENT_B }));
  assert.deepEqual(otherClient.body, {
    date: DATE,
    total: 1,
    entries: [{ ...entryBase(), mine: false }],
    me: null,
  });
});

test('comboMax defaults to 0 and missing name defaults to 无名侠', async () => {
  const payload = buildPayload({ clientId: CLIENT_A });
  delete payload.name;
  delete payload.comboMax;
  const r = await post(s, '/api/leaderboard', payload);
  assert.equal(r.res.status, 200);
  assert.deepEqual(r.body.entry, entryBase({ name: '无名侠', comboMax: 0 }));
});

test('two players are ordered by score descending', async () => {
  const a = await post(s, '/api/leaderboard', buildPayload({ clientId: CLIENT_A, name: '甲', score: 500 }));
  assert.equal(a.body.rank, 1);
  assert.equal(a.body.total, 1);
  // The POST response reports the rank right after this write: 乙 takes rank 1, pushing 甲 to rank 2.
  const b = await post(s, '/api/leaderboard', buildPayload({ clientId: CLIENT_B, name: '乙', score: 800 }));
  assert.equal(b.body.rank, 1);
  assert.equal(b.body.total, 2);

  const list = await get(s, leaderboardUrl({ date: DATE, clientId: CLIENT_A }));
  assert.equal(list.body.total, 2);
  assert.deepEqual(list.body.entries, [
    { ...entryBase({ rank: 1, name: '乙', score: 800 }), mine: false },
    { ...entryBase({ rank: 2, name: '甲', score: 500 }), mine: true },
  ]);
  assert.deepEqual(list.body.me, { ...entryBase({ rank: 2, name: '甲', score: 500 }), mine: true });
  assert.ok(!JSON.stringify(list.body).includes(CLIENT_B));
});

test('tie on score is broken by faster time', async () => {
  const slow = await post(s, '/api/leaderboard', buildPayload({ clientId: CLIENT_A, name: '慢', score: 600, timeMs: 40000 }));
  assert.equal(slow.body.rank, 1);
  const fast = await post(s, '/api/leaderboard', buildPayload({ clientId: CLIENT_B, name: '快', score: 600, timeMs: 30000 }));
  assert.equal(fast.body.rank, 1);
  // Re-submitting the slower run is not an improvement, and its current rank is 2.
  const slowAgain = await post(s, '/api/leaderboard', buildPayload({ clientId: CLIENT_A, name: '慢', score: 600, timeMs: 40000 }));
  assert.equal(slowAgain.body.improved, false);
  assert.equal(slowAgain.body.rank, 2);
  assert.equal(slowAgain.body.total, 2);

  const list = await get(s, leaderboardUrl({ date: DATE }));
  assert.deepEqual(
    list.body.entries.map((e: any) => [e.rank, e.name, e.score, e.timeMs]),
    [
      [1, '快', 600, 30000],
      [2, '慢', 600, 40000],
    ],
  );
});

test('tie on score and time is broken by updated_at then client_id', async () => {
  const t0 = clock.current.getTime();
  const early = await post(s, '/api/leaderboard', buildPayload({ clientId: 'client-aaaaaa', name: '早到', score: 700, timeMs: 20000 }));
  clock.current = new Date(t0 + 10_000);
  const late = await post(s, '/api/leaderboard', buildPayload({ clientId: 'client-bbbbbb', name: '晚到', score: 700, timeMs: 20000 }));
  clock.current = new Date(t0 + 20_000);
  const zzz = await post(s, '/api/leaderboard', buildPayload({ clientId: 'zzz-client', name: 'Z', score: 700, timeMs: 20000 }));
  const aaa = await post(s, '/api/leaderboard', buildPayload({ clientId: 'aaa-client', name: 'A', score: 700, timeMs: 20000 }));

  assert.equal(early.body.rank, 1);
  assert.equal(late.body.rank, 2);
  assert.equal(zzz.body.rank, 3);
  // 'aaa-client' sorts before 'zzz-client' with the same score, time and updated_at.
  assert.equal(aaa.body.rank, 3);
  // Re-submitting zzz (not an improvement) reports its updated rank of 4.
  const zzzAgain = await post(s, '/api/leaderboard', buildPayload({ clientId: 'zzz-client', name: 'Z', score: 700, timeMs: 20000 }));
  assert.equal(zzzAgain.body.improved, false);
  assert.equal(zzzAgain.body.rank, 4);

  const list = await get(s, leaderboardUrl({ date: DATE, limit: 10 }));
  assert.deepEqual(list.body.entries.map((e: any) => e.name), ['早到', '晚到', 'A', 'Z']);
  assert.deepEqual(list.body.entries.map((e: any) => e.rank), [1, 2, 3, 4]);
  assert.equal(list.body.entries[0].at, new Date(t0).toISOString());
  assert.equal(list.body.entries[1].at, new Date(t0 + 10_000).toISOString());
});

test('worse submission does not overwrite the stored run', async () => {
  const first = await post(s, '/api/leaderboard', buildPayload({ clientId: CLIENT_A, name: '好成绩', score: 800, timeMs: 30000 }));
  assert.equal(first.body.improved, true);
  const firstAt = first.body.entry.at;

  clock.current = new Date(clock.current.getTime() + 5000);
  const lowerScore = await post(s, '/api/leaderboard', buildPayload({ clientId: CLIENT_A, name: '坏成绩', score: 700, timeMs: 10000 }));
  assert.equal(lowerScore.res.status, 200);
  assert.equal(lowerScore.body.ok, true);
  assert.equal(lowerScore.body.improved, false);
  assert.equal(lowerScore.body.rank, 1);
  assert.equal(lowerScore.body.total, 1);
  assert.deepEqual(lowerScore.body.entry, entryBase({ name: '好成绩', score: 800, timeMs: 30000, at: firstAt }));

  clock.current = new Date(clock.current.getTime() + 5000);
  const slower = await post(s, '/api/leaderboard', buildPayload({ clientId: CLIENT_A, name: '更慢', score: 800, timeMs: 45000 }));
  assert.equal(slower.body.improved, false);
  assert.equal(slower.body.entry.name, '好成绩');
  assert.equal(slower.body.entry.timeMs, 30000);
  assert.equal(slower.body.entry.at, firstAt);

  const list = await get(s, leaderboardUrl({ date: DATE, clientId: CLIENT_A }));
  assert.equal(list.body.total, 1);
  assert.deepEqual(list.body.entries, [{ ...entryBase({ name: '好成绩', score: 800, timeMs: 30000, at: firstAt }), mine: true }]);
  assert.deepEqual(list.body.me, list.body.entries[0]);
});

test('better submission replaces the stored run, refreshes updated_at and keeps created_at', async () => {
  const t0 = clock.current.getTime();
  const first = await post(s, '/api/leaderboard', buildPayload({ clientId: CLIENT_A, name: '初版', score: 500, timeMs: 30000 }));
  assert.equal(first.body.improved, true);
  assert.equal(first.body.entry.at, new Date(t0).toISOString());

  const t1 = t0 + 5000;
  clock.current = new Date(t1);
  const higher = await post(s, '/api/leaderboard', buildPayload({ clientId: CLIENT_A, name: '新版', score: 700, timeMs: 25000 }));
  assert.equal(higher.body.improved, true);
  assert.equal(higher.body.rank, 1);
  assert.deepEqual(higher.body.entry, entryBase({ name: '新版', score: 700, timeMs: 25000, at: new Date(t1).toISOString() }));

  const t2 = t1 + 5000;
  clock.current = new Date(t2);
  const faster = await post(s, '/api/leaderboard', buildPayload({ clientId: CLIENT_A, name: '新版', score: 700, timeMs: 20000 }));
  assert.equal(faster.body.improved, true);
  assert.equal(faster.body.entry.timeMs, 20000);
  assert.equal(faster.body.entry.at, new Date(t2).toISOString());

  const db = new DatabaseSync(s.dbPath);
  try {
    const row = db
      .prepare('SELECT COUNT(*) AS c, MIN(created_at) AS created_at, MIN(updated_at) AS updated_at FROM leaderboard')
      .get() as { c: number; created_at: number; updated_at: number };
    assert.equal(row.c, 1);
    assert.equal(row.created_at, t0);
    assert.equal(row.updated_at, t2);
  } finally {
    db.close();
  }

  const list = await get(s, leaderboardUrl({ date: DATE }));
  assert.equal(list.body.total, 1);
  assert.deepEqual(list.body.entries, [
    { ...entryBase({ name: '新版', score: 700, timeMs: 20000, at: new Date(t2).toISOString() }), mine: false },
  ]);
});

test('name is sanitized, truncated to 12 code points and defaults to 无名侠', async () => {
  const cases: Array<[Record<string, unknown>, string]> = [
    [{ name: undefined }, '无名侠'],
    [{ name: '   ' }, '无名侠'],
    [{ name: '\u0000\u0001\t\n' }, '无名侠'],
    [{ name: null }, '无名侠'],
    [{ name: '  xiao   ming  ' }, 'xiao ming'],
    [{ name: 'A\u0000B\u001fC\nD\tE' }, 'ABCDE'],
    [{ name: '一二   三四' }, '一二 三四'],
    [{ name: '一二三四五六七八九十甲乙丙丁' }, '一二三四五六七八九十甲乙'],
    [{ name: '😀'.repeat(13) }, '😀'.repeat(12)],
    [{ name: 12345 }, '12345'],
  ];
  const expectedNames: string[] = [];
  for (let i = 0; i < cases.length; i++) {
    const [overrides, expected] = cases[i];
    const clientId = `name-case-${String(i).padStart(2, '0')}`;
    const r = await post(s, '/api/leaderboard', buildPayload({ clientId, ...overrides }));
    assert.equal(r.res.status, 200, `case ${i}`);
    assert.equal(r.body.entry.name, expected, `case ${i}`);
    expectedNames.push(expected);
  }

  const list = await get(s, leaderboardUrl({ date: DATE, limit: 100 }));
  assert.equal(list.body.entries.length, cases.length);
  const actualSorted = list.body.entries.map((e: any) => e.name).sort();
  assert.deepEqual(actualSorted, [...expectedNames].sort());
});

test('GET validates date format and real calendar dates', async () => {
  const missing = await get(s, '/api/leaderboard');
  assert.equal(missing.res.status, 400);
  assert.deepEqual(missing.body, { error: 'invalid_date' });

  const invalid = [
    '2026-02-30',
    '2025-02-29',
    '2026-13-01',
    '2026-00-10',
    '2026-04-31',
    '2026-01-00',
    '2026-3-15',
    '2026/03/15',
    '2026-03-15T00:00:00',
    '20260315',
    '',
    'abcd-ef-gh',
  ];
  for (const date of invalid) {
    const r = await get(s, leaderboardUrl({ date }));
    assert.equal(r.res.status, 400, `date ${JSON.stringify(date)}`);
    assert.deepEqual(r.body, { error: 'invalid_date' });
  }

  // GET has no date window: any real calendar date is accepted.
  for (const date of ['2024-02-29', '2000-02-29', '2026-12-31', '2026-01-01']) {
    const r = await get(s, leaderboardUrl({ date }));
    assert.equal(r.res.status, 200, `date ${date}`);
    assert.deepEqual(r.body, { date, total: 0, entries: [], me: null });
  }
});

test('GET validates clientId when present', async () => {
  for (const clientId of ['abc', 'bad!id', 'a'.repeat(65), '', '有中文的id']) {
    const r = await get(s, leaderboardUrl({ date: DATE, clientId }));
    assert.equal(r.res.status, 400, `clientId ${JSON.stringify(clientId)}`);
    assert.deepEqual(r.body, { error: 'invalid_client' });
  }
  for (const clientId of ['abcdef', 'A'.repeat(64)]) {
    const r = await get(s, leaderboardUrl({ date: DATE, clientId }));
    assert.equal(r.res.status, 200, `clientId ${clientId}`);
    assert.deepEqual(r.body, { date: DATE, total: 0, entries: [], me: null });
  }
});

test('POST enforces calendar validity and the today-2..today+1 window', async () => {
  const invalid: unknown[] = [
    '2026-02-30',
    '2025-02-29',
    '2026-13-01',
    '2026-00-10',
    '2026-3-15',
    '20260315',
    20260315,
    undefined,
    null,
    '',
  ];
  for (const date of invalid) {
    const r = await post(s, '/api/leaderboard', buildPayload({ date }));
    assert.equal(r.res.status, 400, `date ${String(date)}`);
    assert.deepEqual(r.body, { error: 'invalid_date' });
  }

  // Clock is 2026-03-15 12:00 local time: allowed range is 2026-03-13 .. 2026-03-16.
  for (const date of ['2026-03-12', '2026-03-17', '2026-02-27']) {
    const r = await post(s, '/api/leaderboard', buildPayload({ date }));
    assert.equal(r.res.status, 400, `date ${date}`);
    assert.deepEqual(r.body, { error: 'invalid_date' });
  }
  let n = 0;
  for (const date of ['2026-03-13', '2026-03-14', '2026-03-15', '2026-03-16']) {
    const r = await post(s, '/api/leaderboard', buildPayload({ date, clientId: `window-${n++}` }));
    assert.equal(r.res.status, 200, `date ${date}`);
  }

  // Late local evening still counts as the same local calendar day.
  clock.current = new Date(2026, 2, 15, 23, 59, 59);
  const plus1 = await post(s, '/api/leaderboard', buildPayload({ date: '2026-03-16', clientId: 'window-evening' }));
  assert.equal(plus1.res.status, 200);
  const plus2 = await post(s, '/api/leaderboard', buildPayload({ date: '2026-03-17', clientId: 'window-evening' }));
  assert.equal(plus2.res.status, 400);
  assert.deepEqual(plus2.body, { error: 'invalid_date' });

  // Just after local midnight the window shifts with the local date.
  clock.current = new Date(2026, 2, 15, 0, 0, 1);
  const minus2 = await post(s, '/api/leaderboard', buildPayload({ date: '2026-03-13', clientId: 'window-midnight' }));
  assert.equal(minus2.res.status, 200);
  const minus3 = await post(s, '/api/leaderboard', buildPayload({ date: '2026-03-12', clientId: 'window-midnight' }));
  assert.equal(minus3.res.status, 400);
  assert.deepEqual(minus3.body, { error: 'invalid_date' });

  // Month rollover: 2026-03-01 allows 2026-02-27 but not 2026-02-26.
  clock.current = new Date(2026, 2, 1, 0, 0, 1);
  const feb27 = await post(s, '/api/leaderboard', buildPayload({ date: '2026-02-27', clientId: 'window-march' }));
  assert.equal(feb27.res.status, 200);
  const feb26 = await post(s, '/api/leaderboard', buildPayload({ date: '2026-02-26', clientId: 'window-march' }));
  assert.equal(feb26.res.status, 400);
  assert.deepEqual(feb26.body, { error: 'invalid_date' });
});

test('POST validates clientId format', async () => {
  const invalid: unknown[] = ['abcde', 'a'.repeat(65), 'abc$ef', 'abc def', '名字名字', '', 12345678, null, undefined];
  for (const clientId of invalid) {
    const r = await post(s, '/api/leaderboard', buildPayload({ clientId }));
    assert.equal(r.res.status, 400, `clientId ${String(clientId)}`);
    assert.deepEqual(r.body, { error: 'invalid_client' });
  }
  for (const clientId of ['abcdef', 'A'.repeat(64), 'Az09_-', 'abcDEF123_-']) {
    const r = await post(s, '/api/leaderboard', buildPayload({ clientId }));
    assert.equal(r.res.status, 200, `clientId ${clientId}`);
    assert.equal(r.body.ok, true);
    assert.ok(!('clientId' in r.body.entry));
  }
});

test('POST rejects out-of-range score data with the offending field', async () => {
  const invalidCases: Array<[string, Record<string, unknown>]> = [
    ['total', { total: 4 }],
    ['total', { total: 201 }],
    ['total', { total: 5.5 }],
    ['total', { total: '10' }],
    ['total', { total: null }],
    ['total', { total: undefined }],
    ['found', { found: 0 }],
    ['found', { found: 6 }],
    ['found', { found: -1 }],
    ['found', { found: 2.5 }],
    ['found', { found: '3' }],
    ['found', { found: undefined }],
    ['score', { score: -1 }],
    ['score', { score: 1251 }],
    ['score', { score: 12.5 }],
    ['score', { score: '100' }],
    ['score', { score: undefined }],
    ['timeMs', { timeMs: 999 }],
    ['timeMs', { timeMs: 7200001 }],
    ['timeMs', { timeMs: 1000.5 }],
    ['timeMs', { timeMs: '30000' }],
    ['stars', { stars: 4 }],
    ['stars', { stars: -1 }],
    ['stars', { stars: 1.5 }],
    ['stars', { stars: '3' }],
    ['comboMax', { comboMax: -1 }],
    ['comboMax', { comboMax: 10001 }],
    ['comboMax', { comboMax: 1.5 }],
    ['comboMax', { comboMax: '5' }],
    ['comboMax', { comboMax: null }],
  ];
  for (let i = 0; i < invalidCases.length; i++) {
    const [field, overrides] = invalidCases[i];
    const clientId = `invalid-${String(i).padStart(3, '0')}`;
    const r = await post(s, '/api/leaderboard', buildPayload({ clientId, ...overrides }));
    assert.equal(r.res.status, 400, `case ${i} field ${field}`);
    assert.deepEqual(r.body, { error: 'invalid_score_data', field }, `case ${i}`);
  }

  // None of the rejected posts created a row.
  const list = await get(s, leaderboardUrl({ date: DATE }));
  assert.equal(list.body.total, 0);
});

test('POST accepts valid boundary values and computes the score cap from total', async () => {
  const cap5 = maxScoreFor(5);
  assert.equal(cap5, 1250);

  const min = await post(s, '/api/leaderboard', buildPayload({ clientId: 'valid-min-01', name: '下限', total: 5, found: 1, score: 0, timeMs: 1000, stars: 0, comboMax: 0 }));
  assert.equal(min.res.status, 200);
  assert.equal(min.body.entry.score, 0);
  assert.equal(min.body.entry.timeMs, 1000);

  const max5 = await post(s, '/api/leaderboard', buildPayload({ clientId: 'valid-max-01', name: '上限', total: 5, found: 5, score: cap5, timeMs: 7200000, stars: 3, comboMax: 10000 }));
  assert.equal(max5.res.status, 200);
  assert.deepEqual(max5.body.entry, entryBase({ rank: 1, name: '上限', score: cap5, found: 5, total: 5, timeMs: 7200000, stars: 3, comboMax: 10000 }));

  const cap200 = maxScoreFor(200);
  assert.equal(cap200, 50000);
  const max200 = await post(s, '/api/leaderboard', buildPayload({ clientId: 'valid-max-02', total: 200, found: 200, score: cap200 }));
  assert.equal(max200.res.status, 200);
  assert.equal(max200.body.entry.total, 200);
  assert.equal(max200.body.entry.score, cap200);
  assert.equal(max200.body.rank, 1);

  // The cap depends on total: the cap for 200 is rejected when total is 5.
  const crossCap = await post(s, '/api/leaderboard', buildPayload({ clientId: 'valid-max-03', total: 5, found: 5, score: cap200 }));
  assert.equal(crossCap.res.status, 400);
  assert.deepEqual(crossCap.body, { error: 'invalid_score_data', field: 'score' });
});

test('POST rejects malformed JSON and non-object bodies', async () => {
  for (const raw of ['{bad', '', '{"date":', 'not json']) {
    const r = await post(s, '/api/leaderboard', raw);
    assert.equal(r.res.status, 400, `raw ${JSON.stringify(raw)}`);
    assert.deepEqual(r.body, { error: 'invalid_json' });
  }
  for (const raw of ['null', '"text"', '123', 'true', '[1,2,3]']) {
    const r = await post(s, '/api/leaderboard', raw);
    assert.equal(r.res.status, 400, `raw ${raw}`);
    assert.deepEqual(r.body, { error: 'invalid_body' });
  }
});

test('POST rejects payloads over 16384 bytes', async () => {
  const huge = JSON.stringify(buildPayload({ clientId: 'huge-client-01', name: 'x'.repeat(17000) }));
  const tooBig = await post(s, '/api/leaderboard', huge);
  assert.equal(tooBig.res.status, 413);
  assert.deepEqual(tooBig.body, { error: 'payload_too_large' });

  const base = JSON.stringify(buildPayload({ clientId: 'exact-limit-1', name: 'x' }));
  const exact = base + ' '.repeat(16384 - Buffer.byteLength(base));
  assert.equal(Buffer.byteLength(exact), 16384);
  const ok = await post(s, '/api/leaderboard', exact);
  assert.equal(ok.res.status, 200);
  assert.equal(ok.body.improved, true);

  const over = base + ' '.repeat(16385 - Buffer.byteLength(base));
  assert.equal(Buffer.byteLength(over), 16385);
  const rejected = await post(s, '/api/leaderboard', over);
  assert.equal(rejected.res.status, 413);
  assert.deepEqual(rejected.body, { error: 'payload_too_large' });

  const list = await get(s, leaderboardUrl({ date: DATE }));
  assert.equal(list.body.total, 1);
});

test('limit defaults to 20, clamps low values to 1 and garbage to 20', async () => {
  const count = 25;
  for (let i = 0; i < count; i++) {
    const r = await post(s, '/api/leaderboard', buildPayload({ clientId: `player-${String(i).padStart(3, '0')}`, name: `P${i}`, score: 100 + i }));
    assert.equal(r.res.status, 200);
  }

  const all = await get(s, leaderboardUrl({ date: DATE }));
  assert.equal(all.body.total, 25);
  assert.equal(all.body.entries.length, 20);
  assert.deepEqual(all.body.entries.map((e: any) => e.name), Array.from({ length: 20 }, (_, i) => `P${24 - i}`));
  assert.deepEqual(all.body.entries.map((e: any) => e.rank), Array.from({ length: 20 }, (_, i) => i + 1));

  for (const garbage of ['abc', '', '7.5', '1e2', '10px', 'NaN']) {
    const r = await get(s, leaderboardUrl({ date: DATE, limit: garbage }));
    assert.equal(r.res.status, 200, `limit ${JSON.stringify(garbage)}`);
    assert.equal(r.body.entries.length, 20, `limit ${JSON.stringify(garbage)}`);
    assert.equal(r.body.total, 25);
  }

  for (const low of [0, -7]) {
    const r = await get(s, leaderboardUrl({ date: DATE, limit: low }));
    assert.equal(r.res.status, 200, `limit ${low}`);
    assert.equal(r.body.entries.length, 1, `limit ${low}`);
    assert.equal(r.body.entries[0].name, 'P24');
    assert.equal(r.body.total, 25);
  }

  const five = await get(s, leaderboardUrl({ date: DATE, limit: 5 }));
  assert.deepEqual(
    five.body.entries.map((e: any) => [e.rank, e.name]),
    [
      [1, 'P24'],
      [2, 'P23'],
      [3, 'P22'],
      [4, 'P21'],
      [5, 'P20'],
    ],
  );

  const hundred = await get(s, leaderboardUrl({ date: DATE, limit: 100 }));
  assert.equal(hundred.body.entries.length, 25);
  const huge = await get(s, leaderboardUrl({ date: DATE, limit: 999 }));
  assert.equal(huge.body.entries.length, 25);
});

test('limit above 100 is clamped to 100 entries while total stays complete', async () => {
  for (let i = 0; i < 105; i++) {
    const r = await post(s, '/api/leaderboard', buildPayload({ clientId: `many-${String(i).padStart(3, '0')}`, name: `M${i}`, score: 200 + i }));
    assert.equal(r.res.status, 200);
  }
  const r = await get(s, leaderboardUrl({ date: DATE, limit: 999 }));
  assert.equal(r.res.status, 200);
  assert.equal(r.body.total, 105);
  assert.equal(r.body.entries.length, 100);
  assert.equal(r.body.entries[0].name, 'M104');
  assert.equal(r.body.entries[0].rank, 1);
  assert.equal(r.body.entries[99].name, 'M5');
  assert.equal(r.body.entries[99].rank, 100);
  assert.equal(r.body.me, null);
});

test('me is returned with its rank even when it falls outside limit', async () => {
  await post(s, '/api/leaderboard', buildPayload({ clientId: CLIENT_A, name: 'AAA', score: 100 }));
  await post(s, '/api/leaderboard', buildPayload({ clientId: CLIENT_B, name: 'BBB', score: 200 }));
  await post(s, '/api/leaderboard', buildPayload({ clientId: CLIENT_C, name: 'CCC', score: 300 }));

  const first = await get(s, leaderboardUrl({ date: DATE, limit: 1, clientId: CLIENT_A }));
  assert.equal(first.res.status, 200);
  assert.equal(first.body.total, 3);
  assert.deepEqual(first.body.entries, [{ ...entryBase({ rank: 1, name: 'CCC', score: 300 }), mine: false }]);
  assert.deepEqual(first.body.me, { ...entryBase({ rank: 3, name: 'AAA', score: 100 }), mine: true });

  const top = await get(s, leaderboardUrl({ date: DATE, limit: 2, clientId: CLIENT_C }));
  assert.deepEqual(top.body.entries, [
    { ...entryBase({ rank: 1, name: 'CCC', score: 300 }), mine: true },
    { ...entryBase({ rank: 2, name: 'BBB', score: 200 }), mine: false },
  ]);
  assert.deepEqual(top.body.me, { ...entryBase({ rank: 1, name: 'CCC', score: 300 }), mine: true });

  const middle = await get(s, leaderboardUrl({ date: DATE, limit: 2, clientId: CLIENT_B }));
  assert.equal(middle.body.me.rank, 2);
  assert.equal(middle.body.me.mine, true);
  assert.deepEqual(middle.body.entries.map((e: any) => e.mine), [false, true]);
});

test('rank reflects updated standings after another player improves', async () => {
  const a1 = await post(s, '/api/leaderboard', buildPayload({ clientId: CLIENT_A, name: 'A', score: 500 }));
  assert.equal(a1.body.rank, 1);
  const b1 = await post(s, '/api/leaderboard', buildPayload({ clientId: CLIENT_B, name: 'B', score: 600 }));
  assert.equal(b1.body.rank, 1);
  assert.equal(b1.body.total, 2);
  // B is now ahead of A; A's stored rank is reflected on its next write.
  const aStale = await post(s, '/api/leaderboard', buildPayload({ clientId: CLIENT_A, name: 'A', score: 500 }));
  assert.equal(aStale.body.improved, false);
  assert.equal(aStale.body.rank, 2);

  const a2 = await post(s, '/api/leaderboard', buildPayload({ clientId: CLIENT_A, name: 'A', score: 700 }));
  assert.equal(a2.body.improved, true);
  assert.equal(a2.body.rank, 1);
  assert.equal(a2.body.total, 2);

  const meB = await get(s, leaderboardUrl({ date: DATE, clientId: CLIENT_B }));
  assert.equal(meB.body.me.rank, 2);
  const meA = await get(s, leaderboardUrl({ date: DATE, clientId: CLIENT_A }));
  assert.equal(meA.body.me.rank, 1);
  assert.deepEqual(
    meA.body.entries.map((e: any) => [e.rank, e.name, e.score, e.mine]),
    [
      [1, 'A', 700, true],
      [2, 'B', 600, false],
    ],
  );
});

test('leaderboard rows are isolated per date', async () => {
  await post(s, '/api/leaderboard', buildPayload({ date: DATE, clientId: CLIENT_A, name: '今天', score: 500 }));
  await post(s, '/api/leaderboard', buildPayload({ date: DATE_PREV, clientId: CLIENT_B, name: '昨天', score: 900 }));
  // The same client on another date is a separate row.
  await post(s, '/api/leaderboard', buildPayload({ date: DATE_PREV, clientId: CLIENT_A, name: '昨天甲', score: 300 }));

  const today = await get(s, leaderboardUrl({ date: DATE, clientId: CLIENT_B }));
  assert.equal(today.body.total, 1);
  assert.deepEqual(today.body.entries.map((e: any) => e.name), ['今天']);
  assert.equal(today.body.me, null);

  const prev = await get(s, leaderboardUrl({ date: DATE_PREV, clientId: CLIENT_A }));
  assert.equal(prev.body.total, 2);
  assert.deepEqual(
    prev.body.entries.map((e: any) => [e.rank, e.name, e.score, e.mine]),
    [
      [1, '昨天', 900, false],
      [2, '昨天甲', 300, true],
    ],
  );
  assert.equal(prev.body.me.rank, 2);
  assert.equal(prev.body.me.mine, true);
});

test('unknown routes return 404', async () => {
  const cases: Array<[string, string]> = [
    ['GET', '/'],
    ['GET', '/api/unknown'],
    ['GET', '/api/leaderboard/extra'],
    ['GET', '/api/leaderboard/'],
    ['POST', '/api/nope'],
    ['PUT', '/health'],
  ];
  for (const [method, pathname] of cases) {
    const res = await fetch(s.baseUrl + pathname, {
      method,
      ...(method === 'POST' ? { headers: { 'Content-Type': 'application/json' }, body: '{}' } : {}),
    });
    assertJsonHeaders(res);
    assert.equal(res.status, 404, `${method} ${pathname}`);
    assert.deepEqual(await res.json(), { error: 'not_found' });
  }
});

test('known routes with a wrong method return 405', async () => {
  const cases: Array<[string, string]> = [
    ['DELETE', '/api/leaderboard'],
    ['PUT', '/api/leaderboard'],
    ['PATCH', '/api/leaderboard'],
    ['POST', '/api/health'],
    ['POST', '/api'],
    ['DELETE', '/api'],
  ];
  for (const [method, pathname] of cases) {
    const res = await fetch(s.baseUrl + pathname, {
      method,
      ...(method === 'POST' ? { headers: { 'Content-Type': 'application/json' }, body: '{}' } : {}),
    });
    assertJsonHeaders(res);
    assert.equal(res.status, 405, `${method} ${pathname}`);
    assert.deepEqual(await res.json(), { error: 'method_not_allowed' });
  }
});

test('OPTIONS returns 204 with CORS headers and no body', async () => {
  for (const pathname of ['/api/leaderboard', '/api/health', '/api']) {
    const res = await fetch(s.baseUrl + pathname, { method: 'OPTIONS' });
    assert.equal(res.status, 204, pathname);
    assertJsonHeaders(res);
    assert.equal(await res.text(), '');
  }
});

test('rate limit allows 120 requests per minute from one IP, then returns 429', async () => {
  const start = clock.current.getTime();
  for (let i = 0; i < 120; i++) {
    const res = await fetch(`${s.baseUrl}/api/health`);
    assert.equal(res.status, 200, `request ${i + 1}`);
    await res.arrayBuffer();
  }

  const limited = await fetch(`${s.baseUrl}/api/health`);
  assertJsonHeaders(limited);
  assert.equal(limited.status, 429);
  assert.deepEqual(await limited.json(), { error: 'rate_limited' });

  const limitedGet = await fetch(`${s.baseUrl}/api/leaderboard?date=${DATE}`);
  assertJsonHeaders(limitedGet);
  assert.equal(limitedGet.status, 429);
  assert.deepEqual(await limitedGet.json(), { error: 'rate_limited' });

  // Still inside the 60-second sliding window.
  clock.current = new Date(start + 59_000);
  const stillLimited = await fetch(`${s.baseUrl}/api/health`);
  assert.equal(stillLimited.status, 429);
  await stillLimited.arrayBuffer();

  // Once the window slides past the burst, requests are allowed again.
  clock.current = new Date(start + 61_000);
  const allowed = await fetch(`${s.baseUrl}/api/health`);
  assert.equal(allowed.status, 200);
  assert.deepEqual(await allowed.json(), { ok: true, service: 'chaizi-api' });
});
