// 用 Chrome 實際開網頁檢查用戶端：node tools/browser-check.mjs（需先啟動伺服器，SMOKE_URL 指定網址）
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const BASE = process.env.BASE_URL || 'http://localhost:3990';
const SHOTS = 'tools/shots';
fs.mkdirSync(SHOTS, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1280,800'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('requestfailed', (r) => errors.push('requestfailed: ' + r.url()));

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let failed = 0;
const ok = (c, label) => { console.log(c ? 'PASS' : 'FAIL', label); if (!c) failed++; };

await page.goto(BASE, { waitUntil: 'networkidle0' });
await sleep(500);
await page.screenshot({ path: `${SHOTS}/01-menu.png` });
ok(await page.$eval('#loginStep', el => !el.classList.contains('hidden')), '先顯示輸入名字介面');
ok(await page.$eval('#mapStep', el => el.classList.contains('hidden')), '選地圖介面在輸入名字前隱藏');

// 報名
await page.type('#nameInput', 'Tester' + Math.floor(Math.random() * 1e6));
await page.click('#helloBtn');
await sleep(500);
ok(await page.$eval('#mapStep', el => !el.classList.contains('hidden')), '確認名字後顯示選地圖介面');
ok(await page.$eval('#loginStep', el => el.classList.contains('hidden')), '確認名字後隱藏輸入名字介面');
const coins = await page.$eval('#menuCoins', el => el.textContent);
ok(Number(coins) >= 0, `主選單場外金幣：${coins}`);

// 抽獎盤
await page.click('#openDrawBtn');
await sleep(200);
await page.click('#drawBtn');
await sleep(600);
const drawText = await page.$eval('#drawResult', el => el.textContent);
ok(drawText.length > 3, `抽獎盤顯示結果：${drawText.replace(/\s+/g, ' ').trim()}`);
await page.screenshot({ path: `${SHOTS}/02-draw.png` });
await page.click('#closeDrawBtn');
await sleep(150);

// 進入地圖 100
await page.click('#mapCards button[data-weight="100"]');
await sleep(600);
const lobbyVisible = await page.$eval('#lobby', el => !el.classList.contains('hidden'));
ok(lobbyVisible, '進入大廳');
const lobbyTitle = await page.$eval('#lobbyTitle', el => el.textContent);
ok(lobbyTitle.includes('郊區街區'), `大廳標題：${lobbyTitle}`);
await page.screenshot({ path: `${SHOTS}/03-lobby.png` });

// 開始對局（單人測試）
await page.click('#startBtn');
for (let i = 0; i < 40; i++) {
  await sleep(250);
  if (await page.$eval('#hud', el => !el.classList.contains('hidden'))) break;
}
await sleep(800);
const hudVisible = await page.$eval('#hud', el => !el.classList.contains('hidden'));
ok(hudVisible, 'HUD 顯示');
const ammo = await page.$eval('#hudAmmo', el => el.textContent);
const timer = await page.$eval('#hudTimer', el => el.textContent);
ok(ammo === '20', `單人測試初始子彈 ${ammo}（固定 20）`);
ok(timer !== '00:00', `計時器：${timer}`);
await page.screenshot({ path: `${SHOTS}/04-game.png` });

// 第三人稱截圖（直接改狀態較難，改用鍵盤事件觸發 V：需通過 anyModalOpen 與 inGame，可先鎖定指標）
await page.evaluate(() => document.getElementById('game').click());
await sleep(300);
await page.keyboard.press('KeyV');
await sleep(600);
await page.screenshot({ path: `${SHOTS}/05-third-person.png` });

// 等 1.5 秒看 NPC 有在動
const pos1 = await page.evaluate(() => window.__debugNpcPos ? window.__debugNpcPos() : null);

console.log('errors:', errors.length ? errors : 'none');
await browser.close();
console.log(failed === 0 && errors.length === 0 ? 'BROWSER OK' : 'BROWSER FAILED');
process.exit(failed === 0 && errors.length === 0 ? 0 : 1);
