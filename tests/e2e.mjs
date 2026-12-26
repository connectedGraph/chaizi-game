// End-to-end smoke test with puppeteer-core against the preview build.
// Prerequisites: API on :8686 and `npm run preview` / `npm run dev` on :5280.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const levelsFile = JSON.parse(fs.readFileSync(path.join(root, 'packages/data/data/levels.json'), 'utf8'));
const glyphs = JSON.parse(fs.readFileSync(path.join(root, 'packages/data/data/glyphs.json'), 'utf8'));
const BASE = process.env.E2E_BASE ?? 'http://127.0.0.1:5280';
const API = process.env.E2E_API ?? 'http://127.0.0.1:8686';
const SHOTS = process.env.E2E_SHOTS ?? path.join(root, 'tests/shots');
const CHROME = process.env.CHROME_PATH ?? '/usr/bin/google-chrome';
fs.mkdirSync(SHOTS, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function assert(cond, msg) {
  if (!cond) throw new Error('ASSERT: ' + msg);
  console.log('  ok  ' + msg);
}

function dateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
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
async function solveLevel(page, level) {
  for (const ans of level.answers) {
    const alt = ans.a[0];
    for (const [ci, st, c] of alt) for (let s = st; s < st + c; s++) await clickStroke(page, level, ci, s);
    await page.click('.submit');
    await sleep(20);
  }
  await sleep(800);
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

  console.log('home');
  await page.goto(BASE + '/', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.home-hero h1');
  assert((await page.$eval('.home-hero h1', (e) => e.textContent)) === '拆字大王', 'home title');
  await page.screenshot({ path: path.join(SHOTS, 'home.png') });

  console.log('story level 1');
  await clickText(page, 'button', '开始闯关');
  await page.waitForSelector('.board .cell svg');
  assert((await page.$eval('.g-title', (e) => e.textContent)) === '第1关', 'level title 第1关');
  const lv1 = levelsFile.levels.find((l) => l.id === levelsFile.chapters[0].levels[0]);
  assert(lv1.phrase === '鸡你太美', 'first level is 鸡你太美');
  await page.screenshot({ path: path.join(SHOTS, 'game_start.png') });

  // hint & reset before solving
  await clickText(page, '.tool', '提示');
  await sleep(80);
  assert((await page.$('.tile.py-on')) !== null, 'hint reveals a pinyin tile');
  await clickText(page, '.tool', '重置');
  await sleep(50);

  await solveLevel(page, lv1);
  const found = await page.$$eval('.tile.found', (els) => els.length);
  assert(found === lv1.answers.length, `level 1 found all ${found}/${lv1.answers.length}`);
  assert((await page.$eval('.panel h2', (e) => e.textContent)).includes('恭喜过关'), 'win overlay shown');
  await sleep(500);
  await page.screenshot({ path: path.join(SHOTS, 'win.png') });

  await clickText(page, '.btn-primary', '下一关');
  await page.waitForFunction(() => document.querySelector('.g-title')?.textContent === '第2关');
  assert(true, 'next level navigates to 第2关');

  console.log('daily');
  const today = dateKey(new Date());
  const dailyId = dailyLevelId(today, levelsFile.dailyPool);
  const dailyLv = levelsFile.levels.find((l) => l.id === dailyId);
  await page.goto(BASE + '/#/daily', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.daily-card');
  await page.type('#nick', '测试玩家');
  await page.screenshot({ path: path.join(SHOTS, 'daily.png') });
  await clickText(page, '.btn-primary', '开始挑战');
  await page.waitForSelector('.board .cell svg');
  assert((await page.$eval('.g-title', (e) => e.textContent)) === '每日一题', 'daily game title');
  await solveLevel(page, dailyLv);
  await page.waitForFunction(
    () => /已上榜|暂时连不上/.test(document.querySelector('.board-msg')?.textContent ?? ''),
    { timeout: 8000 },
  );
  const boardMsg = await page.$eval('.board-msg', (e) => e.textContent);
  assert(boardMsg.includes('已上榜'), 'daily score submitted: ' + boardMsg);
  await page.screenshot({ path: path.join(SHOTS, 'daily_win.png') });

  const lb = await (await fetch(`${API}/api/leaderboard?date=${today}`)).json();
  assert(
    lb.total >= 1 && lb.entries[0].name === '测试玩家' && lb.entries[0].score > 0,
    `leaderboard has entry (${lb.entries[0]?.name} ${lb.entries[0]?.score})`,
  );

  await clickText(page, '.btn-primary', '查看排行榜');
  await page.waitForSelector('.lb-list li', { timeout: 8000 });
  assert((await page.$eval('.board-panel h2', (e) => e.textContent)) === '今日排行榜', 'leaderboard panel opens');
  assert((await page.$eval('.lb-list li.mine', (e) => e.textContent)).includes('测试玩家'), 'leaderboard highlights me');
  await page.screenshot({ path: path.join(SHOTS, 'leaderboard.png') });
  await clickText(page, '.btn-primary', '关闭');

  console.log('collection / achievements / levels');
  await page.goto(BASE + '/#/collection', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.col-grid');
  const ownedCells = await page.$$('.col-cell:not(.missing)');
  const expectedChars = new Set([...lv1.answers.map((a) => a.c), ...dailyLv.answers.map((a) => a.c)]);
  assert(ownedCells.length === expectedChars.size, `collection holds ${ownedCells.length}/${expectedChars.size} distinct chars`);
  await page.screenshot({ path: path.join(SHOTS, 'collection.png') });
  await ownedCells[0].click();
  await page.waitForSelector('.col-detail');
  await page.screenshot({ path: path.join(SHOTS, 'collection_detail.png') });
  await clickText(page, '.col-detail .btn-primary', '关闭');

  await page.goto(BASE + '/#/achievements', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.ach-card');
  const achOn = await page.$$eval('.ach-card.on', (els) => els.length);
  assert(achOn >= 1, `achievements unlocked: ${achOn}`);
  await page.screenshot({ path: path.join(SHOTS, 'achievements.png') });

  await page.goto(BASE + '/#/levels', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.lv-card');
  assert((await page.$$('.lv-card:not(.locked)')).length === 2, 'two levels unlocked after clearing the first');
  await page.screenshot({ path: path.join(SHOTS, 'levels.png') });

  console.log('persistence / pwa');
  await page.goto(BASE + '/#/', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.stat-strip');
  const homeText = await page.$eval('.home-actions', (e) => e.textContent);
  assert(homeText.includes('继续闯关'), 'progress persisted after reload (' + homeText.slice(0, 30) + ')');
  const manifest = await page.$eval('link[rel="manifest"]', (e) => e.getAttribute('href'));
  assert(!!manifest, 'manifest link present: ' + manifest);
  const sw = await fetch(BASE + '/sw.js');
  assert(sw.status === 200, 'service worker file served');
  const man = await (await fetch(BASE + '/manifest.webmanifest')).json();
  assert(man.name === '拆字大王' && man.icons.length === 3, 'manifest name and icons');
  const swReg = await page.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration();
    return !!r;
  });
  assert(swReg, 'service worker registered');

  assert(errors.length === 0, 'no console/page errors: ' + JSON.stringify(errors.slice(0, 3)));
  console.log('\nE2E PASS');
} catch (e) {
  console.error('\nE2E FAIL:', e.message);
  if (errors.length) console.error('errors:', errors.slice(0, 5));
  process.exitCode = 1;
} finally {
  await browser.close();
}
