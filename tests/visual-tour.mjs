// Extra visual checks: 3-char and 5-char boards, small viewport, locked route guard.
// Run against the preview build: node tests/visual-tour.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const levelsFile = JSON.parse(fs.readFileSync(path.join(root, 'packages/data/data/levels.json'), 'utf8'));
const glyphs = JSON.parse(fs.readFileSync(path.join(root, 'packages/data/data/glyphs.json'), 'utf8'));
const BASE = process.env.E2E_BASE ?? 'http://127.0.0.1:5280';
const SHOTS = process.env.E2E_SHOTS ?? path.join(root, 'tests/shots');
const CHROME = process.env.CHROME_PATH ?? '/usr/bin/google-chrome';
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function assert(cond, msg) {
  if (!cond) throw new Error('ASSERT: ' + msg);
  console.log('  ok  ' + msg);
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
async function solve(page, level) {
  for (const ans of level.answers) {
    for (const [ci, st, c] of ans.a[0]) for (let s = st; s < st + c; s++) await clickStroke(page, level, ci, s);
    await page.click('.submit');
    await sleep(20);
  }
  await sleep(800);
}
function seedState(ids) {
  const skipped = {};
  const levels = {};
  for (const id of ids) {
    skipped[id] = true;
    levels[id] = { cleared: true, stars: 3, bestScore: 2000, bestTimeMs: 60000 };
  }
  return JSON.stringify({ state: { skipped, levels }, version: 1 });
}

const errors = [];
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--hide-scrollbars'],
});
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text());
  });

  const order = levelsFile.chapters.flatMap((c) => c.levels);
  const five = levelsFile.levels.find((l) => l.id === '疯狂星期四');
  const three = levelsFile.levels.find((l) => l.id === '奥利给');
  assert(five.chars.length === 5 && three.chars.length === 3, 'test targets: 5-char and 3-char levels');

  // locked route guard: fresh profile must not open a locked level directly
  await page.goto(BASE + '/#/play/疯狂星期四', { waitUntil: 'networkidle0' });
  await sleep(200);
  assert(page.url().includes('#/levels'), 'locked level URL redirects to /levels');

  // unlock up to 疯狂星期四
  await page.evaluate((seed) => localStorage.setItem('chaizi-game-v1', seed), seedState(order.slice(0, order.indexOf('疯狂星期四') + 1)));
  await page.goto('about:blank');
  await page.goto(BASE + '/#/play/疯狂星期四', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.board .cell svg');
  await sleep(150);
  assert((await page.$$('.board .cell')).length === 5, '5-char board renders 5 cells');
  await page.screenshot({ path: path.join(SHOTS, 'game_5char.png') });

  // solve the 5-char level completely
  await solve(page, five);
  const found = await page.$$eval('.tile.found', (els) => els.length);
  assert(found === five.answers.length, `5-char level solved ${found}/${five.answers.length}`);
  await page.screenshot({ path: path.join(SHOTS, 'win_5char.png') });

  // 3-char level
  await page.goto(BASE + '/#/play/奥利给', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.board .cell svg');
  await sleep(150);
  assert((await page.$$('.board .cell')).length === 3, '3-char board renders 3 cells');
  await page.screenshot({ path: path.join(SHOTS, 'game_3char.png') });

  // small viewport: 5-char level must not clip the board or the submit button
  await page.setViewport({ width: 375, height: 667, deviceScaleFactor: 1 });
  await page.goto(BASE + '/#/play/疯狂星期四', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.board .cell svg');
  await sleep(150);
  const fit = await page.evaluate(() => {
    const card = document.querySelector('.card').getBoundingClientRect();
    const cells = [...document.querySelectorAll('.board .cell')].map((c) => c.getBoundingClientRect());
    const submit = document.querySelector('.submit').getBoundingClientRect();
    const top = Math.min(...cells.map((c) => c.top));
    const bottom = Math.max(...cells.map((c) => c.bottom));
    return { cardTop: card.top, cardBottom: card.bottom, top, bottom, submitTop: submit.top, submitBottom: submit.bottom, docH: document.documentElement.scrollHeight };
  });
  assert(fit.top >= fit.cardTop && fit.bottom <= fit.submitTop + 1, `5-char board fits above submit at 375x667 (${JSON.stringify(fit)})`);
  assert(fit.docH <= 668, 'no page scroll at 375x667');
  await page.screenshot({ path: path.join(SHOTS, 'game_5char_375.png') });
  await page.goto(BASE + '/#/', { waitUntil: 'networkidle0' });
  await sleep(150);
  await page.screenshot({ path: path.join(SHOTS, 'home_375.png') });

  assert(errors.length === 0, 'no console/page errors: ' + JSON.stringify(errors.slice(0, 3)));
  console.log('\nVISUAL TOUR PASS');
} catch (e) {
  console.error('\nVISUAL TOUR FAIL:', e.message);
  if (errors.length) console.error('errors:', errors.slice(0, 5));
  process.exitCode = 1;
} finally {
  await browser.close();
}
