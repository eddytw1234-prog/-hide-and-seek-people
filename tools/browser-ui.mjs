// 兩個瀏覽器分頁的介面檢查：對話框、商店、線索卡、結算
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const BASE = process.env.BASE_URL || 'http://localhost:3992';
const SHOTS = 'tools/shots';
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let failed = 0;
const ok = (c, label) => { console.log(c ? 'PASS' : 'FAIL', label); if (!c) failed++; };
const errors = [];

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: 'new',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--window-size=1280,800'],
});

async function newPage() {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  return page;
}
async function enter(page, name, weight) {
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await sleep(300);
  await page.type('#nameInput', name);
  await page.click('#helloBtn');
  await sleep(400);
  await page.click(`#mapCards button[data-weight="${weight}"]`);
  await sleep(500);
}

const p1 = await newPage();
await enter(p1, 'UI_A' + Math.floor(Math.random() * 1e5), 100);
const p2 = await newPage();
await enter(p2, 'UI_B' + Math.floor(Math.random() * 1e5), 100);

const lobbyText = await p1.$eval('#lobbyPlayers', el => el.textContent);
ok(lobbyText.includes('UI_B'), '兩位玩家都在大廳列表');

await p1.click('#startBtn');
await sleep(1800);
for (const p of [p1, p2]) {
  ok(await p.$eval('#hud', el => !el.classList.contains('hidden')), '對局中 HUD 顯示');
}

// 對話框
const npcs = await p2.evaluate(() => window.__hns.npcs());
const quest = npcs.find(n => n.npcKind === 'quest');
ok(!!quest, `找到任務 NPC (${npcs.length} 個 NPC)`);
await p2.evaluate((n) => { window.__hns.teleport(n.x + 1.2, n.z); window.__hns.setLook(0.8, 0); }, quest);
await sleep(400);
await p2.keyboard.press('KeyE');
await sleep(500);
const dialogVisible = await p2.$eval('#dialogModal', el => !el.classList.contains('hidden'));
ok(dialogVisible, '按 E 開啟任務對話框');
if (dialogVisible) {
  const dialogText = await p2.$eval('#dialogText', el => el.textContent);
  ok(dialogText.includes('已接受任務'), `接受任務文字：${dialogText.slice(0, 24)}…`);
  // 再次互動，確認任務進度面板出現
  await p2.click('#closeDialogBtn');
  await sleep(200);
  await p2.keyboard.press('KeyE');
  await sleep(400);
  const dialogText2 = await p2.$eval('#dialogText', el => el.textContent);
  ok(dialogText2.includes('任務進行中'), `進行中提示：${dialogText2.slice(0, 24)}…`);
  await p2.screenshot({ path: `${SHOTS}/06-dialog.png` });
  await p2.click('#closeDialogBtn');
  await sleep(250);
  const questBoxVisible = await p2.$eval('#questBox', el => !el.classList.contains('hidden'));
  ok(questBoxVisible, 'HUD 顯示任務進度面板');
}

// 商店
const merchant = npcs.find(n => n.npcKind === 'merchant');
ok(!!merchant, '找到商人 NPC');
await p2.evaluate((n) => { window.__hns.teleport(n.x + 1.4, n.z); }, merchant);
await sleep(400);
await p2.keyboard.press('KeyE');
await sleep(500);
const shopVisible = await p2.$eval('#shopModal', el => !el.classList.contains('hidden'));
ok(shopVisible, '按 E 開啟商店');
if (shopVisible) {
  const items = await p2.$$eval('#shopItems .shop-item', els => els.length);
  ok(items === 5, `商店 5 種道具 (${items})`);
  await p2.screenshot({ path: `${SHOTS}/07-shop.png` });
  await p2.click('#closeShopBtn');
  await sleep(200);
}

// 線索卡外觀圖（正面與背面），測試時裝與常見外貌
await p2.evaluate(() => window.__hns.previewClue('o1'));
await sleep(400);
ok(await p2.$eval('#clueModal', el => !el.classList.contains('hidden')), '線索卡彈窗顯示');
await p2.screenshot({ path: `${SHOTS}/08-clue.png` });
await p2.click('#closeClueBtn');
await sleep(200);

// 第一人稱畫面（新密度地圖）
await p1.evaluate(() => window.__hns.setLook(0, 0));
await sleep(500);
await p1.screenshot({ path: `${SHOTS}/09-game-first.png` });
// 第三人稱畫面，看得見另一位玩家與 NPC
await p1.evaluate(() => { window.__hns.teleport(1, 2); window.__hns.setLook(0, 0); });
await sleep(600);
await p1.keyboard.press('KeyV');
await sleep(500);
await p1.screenshot({ path: `${SHOTS}/10-third.png` });
await p1.keyboard.press('KeyV');

// 第二個分頁關閉 → 模擬中途離場 → 第一分頁應收到結算
await p2.close();
await sleep(1200);
const endVisible = await p1.$eval('#endModal', el => !el.classList.contains('hidden'));
ok(endVisible, '對手斷線離場後顯示結算畫面');
if (endVisible) {
  const endText = await p1.$eval('#endTable', el => el.textContent);
  ok(endText.includes('第 1 名'), `結算名次：${endText.replace(/\s+/g, ' ').slice(0, 40)}`);
  await p1.screenshot({ path: `${SHOTS}/11-end.png` });
  await p1.click('#closeEndBtn');
  await sleep(500);
  ok(await p1.$eval('#lobby', el => !el.classList.contains('hidden')), '按返回大廳回到家廳畫面');
}

console.log('errors:', errors.length ? errors : 'none');
await browser.close();
console.log(failed === 0 && errors.length === 0 ? 'UI OK' : 'UI FAILED');
process.exit(failed === 0 && errors.length === 0 ? 0 : 1);
