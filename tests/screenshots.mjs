// Generate curated README screenshots into docs/screenshots (390x844 @2x).
// Requires API (:8686) and preview (:5280) running. Synthetic leaderboard rows are posted to the API.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const levelsFile = JSON.parse(fs.readFileSync(path.join(root, 'packages/data/data/levels.json'), 'utf8'));
const glyphs = JSON.parse(fs.readFileSync(path.join(root, 'packages/data/data/glyphs.json'), 'utf8'));
const BASE = process.env.E2E_BASE ?? 'http://127.0.0.1:5280';
const API = process.env.E2E_API ?? 'http://127.0.0.1:8686';
const OUT = path.join(root, 'docs/screenshots');
const CHROME = process.env.CHROME_PATH ?? '/usr/bin/google-chrome';
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function dateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addDays(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return dateKey(new Date(y, m - 1, d + delta));
}
function dailyLevelId(date, pool) {
  const s = `chaizi-daily-v1:${date}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return pool[(h >>> 0) % pool.length];
}
function midPoint(med) {
  let total = 0;
  for (let i = 1; i < med.length; i++) total += Math.hypot(med[i][0] - med[i - 1][0], med[i][1] - med[i - 1][1]);
  let target = total / 2;
  for (let i = 1; i < med.length; i++) {
    const seg = Math.hypot(med[i][0] - med[i - 1][0], med[i][1] - med[i - 1][1]);
    if (target <= seg || i === med.length - 1) {
      const t = seg ? Math.min(1, target / seg) : 0;
      return [med[i - 1][0] + (med[i][0] - med[i - 1][0]) * t, med[i - 1][1] + (med[i][1] - med[i - 1][1]) * t];
    }
    target -= seg;
  }
  return med[0];
}
async function clickStroke(page, level, ci, si) {
  const boxes = await page.$$eval('.board .cell svg', (els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    }),
  );
  const b = boxes[ci];
  const [x, y] = midPoint(glyphs[level.chars[ci]].m[si]);
  await page.mouse.click(b.x + (x / 1024) * b.w, b.y + ((900 - y) / 1024) * b.h);
}
async function clickText(page, sel, text) {
  const ok = await page.evaluate(
    (sel, text) => {
      const el = [...document.querySelectorAll(sel)].find((e) => e.textContent.includes(text));
      if (el) {
        el.click();
        return true;
      }
      return false;
    },
    sel,
    text,
  );
  if (!ok) throw new Error(`clickText: no ${sel} containing ${text}`);
}
async function findAnswer(page, level, ans) {
  for (const [ci, st, c] of ans.a[0]) for (let s = st; s < st + c; s++) await clickStroke(page, level, ci, s);
  await page.click('.submit');
  await sleep(25);
}

const order = levelsFile.chapters.flatMap((c) => c.levels);
const byId = Object.fromEntries(levelsFile.levels.map((l) => [l.id, l]));
const clearedIds = order.slice(0, 10);
const starsFor = [3, 2, 3, 2, 2, 3, 2, 2, 3, 2];
const now = Date.now();

function seededState() {
  const levels = {};
  const collection = {};
  let totalFound = 0;
  clearedIds.forEach((id, i) => {
    const lv = byId[id];
    levels[id] = { cleared: true, stars: starsFor[i], bestScore: 1800 + i * 130, bestTimeMs: (80 - i * 4) * 1000 };
    totalFound += lv.answers.length;
    for (const a of lv.answers) {
      if (collection[a.c] === undefined) collection[a.c] = now - (150 - i * 10) * 3600_000;
    }
  });
  const perfect = {};
  clearedIds.forEach((id, i) => {
    if (starsFor[i] === 3) perfect[id] = true;
  });
  const yesterday = addDays(dateKey(new Date()), -1);
  return {
    state: {
      levels,
      skipped: {},
      perfect,
      collection,
      achievements: {
        'first-clear': now - 9 * 86400_000,
        'star-10': now - 5 * 86400_000,
        'combo-5': now - 9 * 86400_000,
        'combo-10': now - 3 * 86400_000,
        'collect-30': now - 8 * 86400_000,
        'collect-100': now - 2 * 86400_000,
        'nohint-3': now - 2 * 86400_000,
      },
      daily: { lastDate: yesterday, streak: 2, completed: [addDays(yesterday, -1), yesterday], best: {} },
      settings: { sound: true, vibrate: true },
      profile: { clientId: 'shotclient0001', name: '拆字小能手' },
      stats: { totalFound, maxCombo: 12 },
      pending: [],
    },
    version: 1,
  };
}

async function postScore(payload) {
  const res = await fetch(`${API}/api/leaderboard`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`POST leaderboard ${res.status}: ${await res.text()}`);
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--hide-scrollbars'],
});
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  const shot = (name) => page.screenshot({ path: path.join(OUT, name) });

  const today = dateKey(new Date());
  const dailyId = dailyLevelId(today, levelsFile.dailyPool);
  const dailyLv = byId[dailyId];
  const total = dailyLv.answers.length;
  let comboSum = 0;
  for (let i = 0; i < total; i++) comboSum += Math.min(i, 5);
  const cap = total * 100 + 20 * comboSum + (60 + total * 10) * 5;
  const demo = [
    { name: '汉字课代表', score: Math.floor(cap * 0.98), timeMs: 84000, stars: 3 },
    { name: '偏旁部首通', score: Math.floor(cap * 0.93), timeMs: 97000, stars: 3 },
    { name: '拆字小能手', score: Math.floor(cap * 0.85), timeMs: 112000, stars: 2 },
    { name: '摸鱼选手', score: Math.floor(cap * 0.77), timeMs: 150000, stars: 2 },
    { name: '路人甲', score: Math.floor(cap * 0.64), timeMs: 186000, stars: 1 },
  ];
  for (let i = 0; i < demo.length; i++) {
    const d = demo[i];
    await postScore({
      date: today,
      clientId: i === 2 ? 'shotclient0001' : `demo${String(i).padStart(4, '0')}client`,
      name: d.name,
      score: d.score,
      found: total,
      total,
      timeMs: d.timeMs,
      stars: d.stars,
      comboMax: 8 - i,
    });
  }

  // seed local progress
  await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
  await page.evaluate((seed) => localStorage.setItem('chaizi-game-v1', JSON.stringify(seed)), seededState());
  await page.goto('about:blank');
  await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.home-hero h1');
  await sleep(250);
  await shot('home.png');

  await page.goto(BASE + '/#/levels', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.lv-card');
  await sleep(150);
  await shot('levels.png');

  // gameplay: 蓝瘦香菇 with some found and one answer selected but not submitted
  const gameLv = byId['蓝瘦香菇'];
  await page.goto(BASE + '/#/play/蓝瘦香菇', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.board .cell svg');
  await sleep(150);
  for (const ch of ['又', '皿', '女', '十', '木', '广']) {
    await findAnswer(page, gameLv, gameLv.answers.find((a) => a.c === ch));
  }
  const pendingAns = gameLv.answers.find((a) => a.c === '香');
  for (const [ci, st, c] of pendingAns.a[0]) for (let s = st; s < st + c; s++) await clickStroke(page, gameLv, ci, s);
  await sleep(180);
  await shot('game.png');

  // finish the level -> win overlay (3 stars)
  await page.click('.submit');
  await sleep(120);
  for (const ans of gameLv.answers) {
    const tileIdx = gameLv.answers.indexOf(ans);
    const done = await page.evaluate((i) => document.querySelectorAll('.tile')[i].classList.contains('found'), tileIdx);
    if (!done) await findAnswer(page, gameLv, ans);
  }
  await sleep(1100);
  await shot('win.png');

  // daily: intro -> play -> win overlay -> leaderboard
  await page.goto(BASE + '/#/daily', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.daily-card');
  await sleep(200);
  await shot('daily.png');
  await clickText(page, '.btn-primary', '开始挑战');
  await page.waitForSelector('.board .cell svg');
  await sleep(120);
  for (const ans of dailyLv.answers) await findAnswer(page, dailyLv, ans);
  await page.waitForFunction(() => /已上榜|暂时连不上/.test(document.querySelector('.board-msg')?.textContent ?? ''), { timeout: 8000 });
  await sleep(400);
  await shot('daily_win.png');
  await clickText(page, '.btn-primary', '查看排行榜');
  await page.waitForSelector('.lb-list li', { timeout: 8000 });
  await sleep(250);
  await shot('leaderboard.png');
  await clickText(page, '.btn-primary', '关闭');

  await page.goto(BASE + '/#/collection', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.col-grid');
  await sleep(200);
  await shot('collection.png');
  const clicked = await page.evaluate(() => {
    const el = [...document.querySelectorAll('.col-cell:not(.missing)')].find((e) => e.querySelector('b')?.textContent === '香');
    if (el) {
      el.click();
      return true;
    }
    return false;
  });
  if (clicked) {
    await page.waitForSelector('.col-detail');
    await sleep(200);
    await shot('collection_detail.png');
  }

  await page.goto(BASE + '/#/achievements', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.ach-card');
  await sleep(200);
  await shot('achievements.png');

  console.log('screenshots written to', OUT);
  console.log(fs.readdirSync(OUT).sort().join(' '));
} catch (e) {
  console.error('SCREENSHOT FAIL:', e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
