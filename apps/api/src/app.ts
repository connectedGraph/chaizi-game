import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DEFAULT_DB_PATH = path.resolve(import.meta.dirname, '../data/leaderboard.db');
const DEFAULT_NAME = '无名侠';
const NAME_MAX_CODE_POINTS = 12;

const MAX_BODY_BYTES = 16384;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 120;

const DEFAULT_LIMIT = 20;
const MIN_LIMIT = 1;
const MAX_LIMIT = 100;

const TOTAL_MIN = 5;
const TOTAL_MAX = 200;
const TIME_MS_MIN = 1000;
const TIME_MS_MAX = 7200000;
const STARS_MAX = 3;
const COMBO_MAX = 10000;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CLIENT_ID_RE = /^[A-Za-z0-9_-]{6,64}$/;

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
};

export interface AppOptions {
  dbPath?: string;
  now?: () => Date;
}

export interface App {
  handler: (req: IncomingMessage, res: ServerResponse) => void;
  close: () => void;
}

interface LeaderboardRow {
  date: string;
  client_id: string;
  name: string;
  score: number;
  found: number;
  total: number;
  time_ms: number;
  stars: number;
  combo_max: number;
  created_at: number;
  updated_at: number;
}

interface EntryBase {
  rank: number;
  name: string;
  score: number;
  found: number;
  total: number;
  timeMs: number;
  stars: number;
  comboMax: number;
  at: string;
}

interface Entry extends EntryBase {
  mine: boolean;
}

type BodyResult = { ok: true; text: string } | { ok: false; status: 400 | 413; error: string };

const COLUMNS =
  'date, client_id, name, score, found, total, time_ms, stars, combo_max, created_at, updated_at';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  if (res.writableEnded) return;
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    ...CORS_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

function sendNoContent(res: ServerResponse): void {
  if (res.writableEnded) return;
  res.writeHead(204, {
    ...CORS_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
  });
  res.end();
}

function isValidDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(2000, month - 1, day));
  probe.setUTCFullYear(year);
  return (
    probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day
  );
}

function formatLocalDate(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Local calendar date shifted by a number of days, formatted as YYYY-MM-DD. */
function shiftedLocalDate(date: Date, deltaDays: number): string {
  return formatLocalDate(new Date(date.getFullYear(), date.getMonth(), date.getDate() + deltaDays, 12));
}

function sanitizeName(input: unknown): string {
  if (input === undefined || input === null) return DEFAULT_NAME;
  const cleaned = String(input)
    .replace(/\p{Cc}/gu, '')
    .trim()
    .replace(/\s+/g, ' ');
  const truncated = Array.from(cleaned).slice(0, NAME_MAX_CODE_POINTS).join('');
  return truncated.length > 0 ? truncated : DEFAULT_NAME;
}

/** Upper bound of a plausible run score for a puzzle with `total` answers. */
function maxScore(total: number): number {
  let comboPoints = 0;
  for (let i = 0; i < total; i++) comboPoints += Math.min(i, 5);
  return total * 100 + 20 * comboPoints + (60 + total * 10) * 5;
}

function parseLimit(raw: string | null): number {
  if (raw === null || !/^[+-]?\d+$/.test(raw)) return DEFAULT_LIMIT;
  const value = Number(raw);
  if (!Number.isFinite(value)) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(MIN_LIMIT, value));
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function toEntryBase(row: LeaderboardRow, rank: number): EntryBase {
  return {
    rank,
    name: row.name,
    score: row.score,
    found: row.found,
    total: row.total,
    timeMs: row.time_ms,
    stars: row.stars,
    comboMax: row.combo_max,
    at: new Date(row.updated_at).toISOString(),
  };
}

function readBody(req: IncomingMessage): Promise<BodyResult> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let tooLarge = false;
    let settled = false;
    const finish = (result: BodyResult): void => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    req.on('data', (chunk: Buffer) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) {
        finish({ ok: false, status: 413, error: 'payload_too_large' });
        return;
      }
      finish({ ok: true, text: Buffer.concat(chunks).toString('utf8') });
    });
    req.on('error', () => finish({ ok: false, status: 400, error: 'invalid_json' }));
    req.on('aborted', () => finish({ ok: false, status: 400, error: 'invalid_json' }));
  });
}

export function createApp(opts: AppOptions = {}): App {
  const dbPath = opts.dbPath ?? DEFAULT_DB_PATH;
  const now = opts.now ?? ((): Date => new Date());

  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS leaderboard (
      date TEXT NOT NULL,
      client_id TEXT NOT NULL,
      name TEXT NOT NULL,
      score INTEGER NOT NULL,
      found INTEGER NOT NULL,
      total INTEGER NOT NULL,
      time_ms INTEGER NOT NULL,
      stars INTEGER NOT NULL,
      combo_max INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (date, client_id)
    );
  `);

  const upsertStmt = db.prepare(`
    INSERT INTO leaderboard (${COLUMNS})
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(date, client_id) DO UPDATE SET
      name = excluded.name,
      score = excluded.score,
      found = excluded.found,
      total = excluded.total,
      time_ms = excluded.time_ms,
      stars = excluded.stars,
      combo_max = excluded.combo_max,
      updated_at = excluded.updated_at
    WHERE excluded.score > leaderboard.score
       OR (excluded.score = leaderboard.score AND excluded.time_ms < leaderboard.time_ms)
  `);
  const listStmt = db.prepare(`
    SELECT ${COLUMNS} FROM leaderboard
    WHERE date = ?
    ORDER BY score DESC, time_ms ASC, updated_at ASC, client_id ASC
  `);
  const getStmt = db.prepare(`SELECT ${COLUMNS} FROM leaderboard WHERE date = ? AND client_id = ?`);
  const countStmt = db.prepare('SELECT COUNT(*) AS c FROM leaderboard WHERE date = ?');
  const betterCountStmt = db.prepare(`
    SELECT COUNT(*) AS c FROM leaderboard
    WHERE date = ?
      AND (
        score > ?
        OR (score = ? AND time_ms < ?)
        OR (score = ? AND time_ms = ? AND updated_at < ?)
        OR (score = ? AND time_ms = ? AND updated_at = ? AND client_id < ?)
      )
  `);

  // Per-IP sliding-window rate limiter, keyed by remote address.
  const rateHits = new Map<string, number[]>();

  function allowRequest(ip: string, nowMs: number): boolean {
    const cutoff = nowMs - RATE_LIMIT_WINDOW_MS;
    const hits = rateHits.get(ip);
    const active: number[] = [];
    if (hits) {
      for (const ts of hits) {
        if (ts > cutoff) active.push(ts);
      }
    }
    if (active.length >= RATE_LIMIT_MAX_REQUESTS) {
      rateHits.set(ip, active);
      return false;
    }
    active.push(nowMs);
    rateHits.set(ip, active);
    if (rateHits.size > 4096) {
      for (const [key, stamps] of rateHits) {
        if (stamps.length === 0 || stamps[stamps.length - 1] <= cutoff) rateHits.delete(key);
      }
    }
    return true;
  }

  function handleGetLeaderboard(res: ServerResponse, url: URL): void {
    const date = url.searchParams.get('date');
    if (!isValidDateString(date)) {
      sendJson(res, 400, { error: 'invalid_date' });
      return;
    }
    const rawClientId = url.searchParams.get('clientId');
    let clientId: string | null = null;
    if (rawClientId !== null) {
      if (!CLIENT_ID_RE.test(rawClientId)) {
        sendJson(res, 400, { error: 'invalid_client' });
        return;
      }
      clientId = rawClientId;
    }
    const limit = parseLimit(url.searchParams.get('limit'));

    const rows = listStmt.all(date) as unknown as LeaderboardRow[];
    const entries: Entry[] = [];
    let me: Entry | null = null;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rank = i + 1;
      const mine = clientId !== null && row.client_id === clientId;
      if (mine) {
        me = { ...toEntryBase(row, rank), mine: true };
      }
      if (rank <= limit) {
        entries.push({ ...toEntryBase(row, rank), mine });
      }
    }
    sendJson(res, 200, { date, total: rows.length, entries, me });
  }

  async function handlePostLeaderboard(
    req: IncomingMessage,
    res: ServerResponse,
    current: Date,
  ): Promise<void> {
    const body = await readBody(req);
    if (!body.ok) {
      sendJson(res, body.status, { error: body.error });
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(body.text);
    } catch {
      sendJson(res, 400, { error: 'invalid_json' });
      return;
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      sendJson(res, 400, { error: 'invalid_body' });
      return;
    }
    const input = parsed as Record<string, unknown>;

    const date = input.date;
    if (!isValidDateString(date)) {
      sendJson(res, 400, { error: 'invalid_date' });
      return;
    }
    const earliest = shiftedLocalDate(current, -2);
    const latest = shiftedLocalDate(current, 1);
    if (date < earliest || date > latest) {
      sendJson(res, 400, { error: 'invalid_date' });
      return;
    }

    const clientId = input.clientId;
    if (typeof clientId !== 'string' || !CLIENT_ID_RE.test(clientId)) {
      sendJson(res, 400, { error: 'invalid_client' });
      return;
    }

    const badField = (field: string): void => {
      sendJson(res, 400, { error: 'invalid_score_data', field });
    };

    const total = input.total;
    if (!isIntInRange(total, TOTAL_MIN, TOTAL_MAX)) return badField('total');
    const found = input.found;
    if (!isIntInRange(found, 1, total)) return badField('found');
    const score = input.score;
    if (!isIntInRange(score, 0, maxScore(total))) return badField('score');
    const timeMs = input.timeMs;
    if (!isIntInRange(timeMs, TIME_MS_MIN, TIME_MS_MAX)) return badField('timeMs');
    const stars = input.stars;
    if (!isIntInRange(stars, 0, STARS_MAX)) return badField('stars');
    const comboRaw = input.comboMax;
    const comboMax = comboRaw === undefined ? 0 : comboRaw;
    if (!isIntInRange(comboMax, 0, COMBO_MAX)) return badField('comboMax');

    const name = sanitizeName(input.name);
    const ts = current.getTime();

    // Returns changes = 1 when the row was inserted or replaced, 0 when the stored run is better.
    const result = upsertStmt.run(
      date,
      clientId,
      name,
      score,
      found,
      total,
      timeMs,
      stars,
      comboMax,
      ts,
      ts,
    );
    const improved = Number(result.changes) > 0;

    const row = getStmt.get(date, clientId) as unknown as LeaderboardRow;
    const countRow = countStmt.get(date) as unknown as { c: number | bigint };
    const betterRow = betterCountStmt.get(
      date,
      row.score,
      row.score,
      row.time_ms,
      row.score,
      row.time_ms,
      row.updated_at,
      row.score,
      row.time_ms,
      row.updated_at,
      row.client_id,
    ) as unknown as { c: number | bigint };
    const rank = Number(betterRow.c) + 1;
    const participantCount = Number(countRow.c);

    sendJson(res, 200, {
      ok: true,
      improved,
      rank,
      total: participantCount,
      entry: toEntryBase(row, rank),
    });
  }

  function methodNotAllowed(req: IncomingMessage, res: ServerResponse): void {
    req.resume();
    sendJson(res, 405, { error: 'method_not_allowed' });
  }

  function handler(req: IncomingMessage, res: ServerResponse): void {
    try {
      const current = now();
      const ip = req.socket.remoteAddress ?? 'unknown';
      if (!allowRequest(ip, current.getTime())) {
        req.resume();
        sendJson(res, 429, { error: 'rate_limited' });
        return;
      }

      const method = (req.method ?? 'GET').toUpperCase();
      if (method === 'OPTIONS') {
        sendNoContent(res);
        return;
      }

      let url: URL;
      try {
        url = new URL(req.url ?? '/', 'http://localhost');
      } catch {
        req.resume();
        sendJson(res, 404, { error: 'not_found' });
        return;
      }
      const pathname = url.pathname;

      if (pathname === '/api/health') {
        if (method !== 'GET') return methodNotAllowed(req, res);
        sendJson(res, 200, { ok: true, service: 'chaizi-api' });
        return;
      }
      if (pathname === '/api') {
        if (method !== 'GET') return methodNotAllowed(req, res);
        sendJson(res, 200, { name: 'chaizi-api', endpoints: ['/api/health', '/api/leaderboard'] });
        return;
      }
      if (pathname === '/api/leaderboard') {
        if (method === 'GET') {
          handleGetLeaderboard(res, url);
          return;
        }
        if (method === 'POST') {
          handlePostLeaderboard(req, res, current).catch(() => {
            if (!res.headersSent) sendJson(res, 500, { error: 'internal_error' });
            else if (!res.writableEnded) res.end();
          });
          return;
        }
        methodNotAllowed(req, res);
        return;
      }

      req.resume();
      sendJson(res, 404, { error: 'not_found' });
    } catch {
      if (!res.headersSent) sendJson(res, 500, { error: 'internal_error' });
      else if (!res.writableEnded) res.end();
    }
  }

  let closed = false;
  function close(): void {
    if (closed) return;
    closed = true;
    rateHits.clear();
    try {
      db.close();
    } catch {
      // Closing an already-closed database is a no-op for callers.
    }
  }

  return { handler, close };
}
