// 原型伺服器煙霧測試：node tools/smoke.mjs（需先以 PORT=3999 node server.js 啟動）
import WebSocket from 'ws';
import * as SH from '../public/shared.js';

const URL = process.env.SMOKE_URL || 'ws://localhost:3999';
let failed = 0;
function ok(cond, label) {
  if (cond) console.log('PASS', label);
  else { console.log('FAIL', label); failed++; }
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function makeClient(name) {
  const ws = new WebSocket(URL);
  const all = [];
  const waits = [];
  ws.on('message', (buf) => {
    const msg = JSON.parse(buf.toString());
    all.push(msg);
    for (let i = waits.length - 1; i >= 0; i--) {
      const w = waits[i];
      if (w.type === msg.t && (!w.pred || w.pred(msg))) {
        clearTimeout(w.timer); waits.splice(i, 1); w.resolve(msg);
      }
    }
  });
  const c = {
    name, ws, all,
    ready: new Promise(res => ws.on('open', res)),
    send(o) { ws.send(JSON.stringify(o)); },
    wait(type, pred, timeout = 3000, existing = false) {
      if (existing) {
        const found = [...all].reverse().find(m => m.t === type && (!pred || pred(m)));
        if (found) return Promise.resolve(found);
      }
      return new Promise((resolve, reject) => {
        const w = { type, pred, resolve, reject };
        w.timer = setTimeout(() => {
          const idx = waits.indexOf(w); if (idx >= 0) waits.splice(idx, 1);
          reject(new Error(`${name} timeout waiting ${type}`));
        }, timeout);
        waits.push(w);
      });
    },
    lastTick() { return [...all].reverse().find(m => m.t === 'tick'); },
  };
  return c;
}

const A = makeClient('Alice');
const B = makeClient('Bob');
await Promise.all([A.ready, B.ready]);

// --- hello ---
A.send({ t: 'hello', name: 'Alice' });
B.send({ t: 'hello', name: 'Bob' });
const mA = await A.wait('meta'), mB = await B.wait('meta');
ok(mA.coins >= 100, `Alice 取得場外金幣 (${mA.coins})`);

// --- 抽獎盤 ---
const metaDrawP = A.wait('meta', m => m.coins !== mA.coins);
const drawP = A.wait('drawResult');
A.send({ t: 'draw' });
const dr = await drawP;
ok(['SSR', 'SR', 'R', 'N'].includes(dr.tier), `抽獎結果等級 ${dr.tier} / ${dr.prize.name} / 重複=${dr.duplicate} / 退=${dr.refund}`);
const metaAfterDraw = await metaDrawP;
ok(metaAfterDraw.coins === mA.coins - 500 + (dr.duplicate ? dr.refund : 0), `抽獎扣款與退款正確 (${metaAfterDraw.coins})`);

// 若 Alice 錢不足 100 再加入（測試環境：初始 600 抽一次後 100+）
// --- 加入房間 ---
const roomA = A.wait('room', m => m.room.players.length === 2);
A.send({ t: 'join', weight: 100 });
await A.wait('room');
B.send({ t: 'join', weight: 100 });
const rA = await roomA;
ok(rA.room.players.length === 2 && rA.room.name === '郊區街區', `兩人進入房間 ${rA.room.name}`);

// --- 開始對局 ---
const startA = A.wait('started'), startB = B.wait('started');
A.send({ t: 'start' });
const sA = await startA, sB = await startB;
ok(sA.npcs.length === 2 * 8 + 16 + 8 + 4, `NPC 總數 = 人數×8 + 16 額外 + 8 任務 + 4 商人 (${sA.npcs.length})`);
ok(sA.self.ammo === Math.floor(2 / 2) + 1, `初始子彈 floor(2/2)+1 = ${sA.self.ammo}`);
ok(sA.players.length === 2 && sB.players.length === 2, '兩位玩家都收到開局');
const questNpcs = sA.npcs.filter(n => n.kind === 'quest');
const merchants = sA.npcs.filter(n => n.kind === 'merchant');
const copyNpcs = sA.npcs.filter(n => n.kind === 'copy');
ok(questNpcs.length === 8 && merchants.length === 4 && copyNpcs.length === 32, '任務 8、商人 4、複製 NPC 32');
ok(questNpcs.every(n => n.marker === '?') && merchants.every(n => n.marker === ''), '任務 NPC 頭上有 ?');

// --- 對應 NPC 外貌複製玩家 ---
const apps = new Set(sA.players.map(p => p.app));
const playerCopyNpcs = copyNpcs.filter(n => apps.has(n.app));
const copyAppsOk = playerCopyNpcs.length === 2 * 8 && [...apps].every(app => playerCopyNpcs.filter(n => n.app === app).length === 8);
ok(copyAppsOk, '每位玩家各有 8 個相同外貌的 NPC');

// --- 移動 ---
A.send({ t: 'move', x: 5, z: 0, ry: 0 });
B.send({ t: 'move', x: -5, z: 0, ry: 0 });
await sleep(250);
const tk = await A.wait('tick');
const pa = tk.players.find(p => p.name === 'Alice');
ok(pa && Math.abs(pa.x - 5) < 0.01 && Math.abs(pa.z) < 0.01, '位置同步正常');

// --- 射擊玩家：Bob 射 Alice ---
const killP = B.wait('kill');
const shotP = A.wait('shot');
B.send({ t: 'shoot', dx: 1, dy: 0, dz: 0 });
const kill = await killP;
await shotP;
ok(kill.killerName === 'Bob' && kill.victimName === 'Alice', 'Bob 擊殺 Alice');
const endP = A.wait('gameEnd');
const end = await endP;
ok(end.results.length === 2 && end.results[0].name === 'Bob' && end.results[0].reward === 300 && end.results[1].reward === 200, `結算名次獎金正確：${end.results.map(r => `${r.rank}.${r.name}:${r.reward}`).join(' ')}`);
const metaB = await B.wait('meta', m => m.coins === mB.coins - 100 + 300, 1500, true);
ok(metaB.coins === mB.coins - 100 + 300, `Bob 場外金幣 = 入場扣 100 + 獎金 300 (${metaB.coins})`);

// --- 第二局：測試 NPC、任務、商店、道具 ---
await A.wait('room', m => m.room.state === 'lobby', 3000, true);
const s2A = A.wait('started'), s2B = B.wait('started');
A.send({ t: 'start' });
const g = await s2A; await s2B;
const qNpcs = g.npcs.filter(n => n.kind === 'quest');
const merch = g.npcs.filter(n => n.kind === 'merchant');
const copies = g.npcs.filter(n => n.kind === 'copy');
ok(g.self.ammo === 2, `第二局初始子彈 ${g.self.ammo}`);

// 射 NPC：傳送到 NPC 附近 8 單位外同一直線上
function findOpenShot(tx, tz) {
  // 從 NPC 往外找一個沒有牆阻擋的站位
  for (const dx of [6, -6, 0, 0]) for (const dz of [0, 0, 6, -6]) {
    for (let dd = 0; dd < 6; dd += 1) {
      const sx = tx + dx * (1 + dd * 0.05), sz = tz + dz * (1 + dd * 0.05);
      return { sx, sz };
    }
  }
}
// 直接把 Bob 放在 NPC 附近並朝 NPC 開槍；找最近且在空曠處的複製 NPC
function clearLine(map, x1, z1, x2, z2) {
  for (const b of map.boxes) {
    if (!b.solid) continue;
    const minX = b.x - b.w / 2, maxX = b.x + b.w / 2, minZ = b.z - b.d / 2, maxZ = b.z + b.d / 2;
    let t0 = 0, t1 = 1, ok = true;
    for (const [p, d, lo, hi] of [[x1, x2 - x1, minX, maxX], [z1, z2 - z1, minZ, maxZ]]) {
      if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) { ok = false; break; } continue; }
      let a = (lo - p) / d, c = (hi - p) / d;
      if (a > c) { const tmp = a; a = c; c = tmp; }
      if (a > t0) t0 = a;
      if (c < t1) t1 = c;
      if (t0 > t1) { ok = false; break; }
    }
    if (ok) return false;
  }
  return true;
}
let targetNpc = null, standPos = null;
for (const n of copies) {
  for (const dist of [4, 5, 3, 6]) {
    for (let ai = 0; ai < 16 && !targetNpc; ai++) {
      const a = ai * Math.PI / 8;
      const sx = n.x + Math.cos(a) * dist, sz = n.z + Math.sin(a) * dist;
      if (SH.collide(sx, sz, 0.6, g.map)) continue;
      if (!clearLine(g.map, sx, sz, n.x, n.z)) continue;
      targetNpc = n; standPos = { x: sx, z: sz }; break;
    }
    if (targetNpc) break;
  }
  if (targetNpc) break;
}
if (!targetNpc) { console.log('FAIL 找不到可射擊 NPC 的站位'); failed++; }
B.send({ t: 'move', x: standPos.x, z: standPos.z, ry: 0 });
await sleep(250);
// 射擊方向：從 (stand.x,1.5,stand.z) 到 NPC 的位置；NPC 會走動，用最新 tick 的位置
const latestTick = B.lastTick();
const liveTarget = latestTick.npcs.find(n => n.id === targetNpc.id);
let dx = liveTarget.x - standPos.x, dy = 1.2 - 1.5, dz = liveTarget.z - standPos.z;
const dl = Math.hypot(dx, dy, dz);
B.send({ t: 'shoot', dx: dx / dl, dy: dy / dl, dz: dz / dl });
let deadGone = false, ammoAfterNpcShot = null, noBang = true;
for (let i = 0; i < 20 && !deadGone; i++) {
  const tk = await B.wait('tick', () => true, 1500);
  ammoAfterNpcShot = tk.self.ammo;
  deadGone = !tk.npcs.some(n => n.id === targetNpc.id);
  if (tk.npcs.some(n => n.marker === '!')) noBang = false;
}
ok(ammoAfterNpcShot === 1, `射擊 NPC 只扣子彈（剩 ${ammoAfterNpcShot} 發）`);
ok(deadGone, '擊中 NPC 後 NPC 死亡消失');
ok(noBang, '驚嚇 NPC 頭上不出現「!」');

// --- 任務：對談型（第 1、2 位）---
const Q0 = qNpcs[0], Q1 = qNpcs[1], Q2 = qNpcs[2], Q3 = qNpcs[3];
const Q4 = qNpcs[4], Q5 = qNpcs[5], Q6 = qNpcs[6], Q7 = qNpcs[7];
function tp(c, x, z) { c.send({ t: 'move', x, z, ry: 0 }); }
async function talk(c, npc) {
  // 任務 NPC 會走動，用最新 tick 的位置靠近
  const live = (c.lastTick()?.npcs || []).find(n => n.id === npc.id) || npc;
  tp(c, live.x + 0.8, live.z);
  await sleep(180);
  const now2 = (c.lastTick()?.npcs || []).find(n => n.id === npc.id) || live;
  tp(c, now2.x + 0.8, now2.z);
  await sleep(60);
  const d = c.wait('dialog');
  c.send({ t: 'interact', npcId: npc.id });
  return await d;
}
let dlg = await talk(B, Q0);
ok(dlg.text.includes('已接受任務'), `接配對任務：${dlg.text.slice(0, 18)}…`);
let dlg2 = await talk(B, Q1);
ok(dlg2.text.includes('完成了對談'), `與配對對象對談：${dlg2.text.slice(0, 18)}…`);
let dlg3 = await talk(B, Q0);
ok(dlg3.text.includes('任務完成') && dlg3.text.includes('10'), `提交配對任務 +10：${dlg3.text}`);
await sleep(180);
let coinsNow = B.lastTick().self.coins;
ok(coinsNow === 10, `局內金幣 = ${coinsNow}`);
// 重複接同一個任務（達上限 6 次）
let completed = 1;
for (let i = 0; i < 5; i++) {
  await talk(B, Q0); await talk(B, Q1); const d = await talk(B, Q0);
  if (d.text.includes('任務完成')) completed++;
}
ok(completed === 6, `可重複接同一任務，本局完成 ${completed} 次`);
let dlgLimit = await talk(B, Q4);
ok(dlgLimit.text.includes('不能再接') || dlgLimit.text.includes('完成 6 個任務'), `達 6 次上限後不能再接：${dlgLimit.text.slice(0, 16)}…`);
await sleep(180);
const coinsAfter6 = B.lastTick().self.coins;
ok(coinsAfter6 === 60, `完成 6 個任務共 ${coinsAfter6} 局內金幣`);

// --- 商店：購買子彈、線索卡、防彈衣 ---
const M0 = merch[0];
tp(B, M0.x + 1.4, M0.z);
await sleep(180);
let shopP = B.wait('shop');
B.send({ t: 'interact', npcId: M0.id });
let shop = await shopP;
ok(shop.coins === 60, `開啟商店，局內金幣 ${shop.coins}`);
let shopP2 = B.wait('shop');
B.send({ t: 'buy', itemId: 'bullet', npcId: M0.id });
shop = await shopP2;
ok(shop.coins === 50, `買子彈 ×1 扣 10（剩 ${shop.coins}）`);
await sleep(150);
ok(B.lastTick().self.ammo === 2, `子彈數 +1 = ${B.lastTick().self.ammo}`);
const clueP = B.wait('clue');
B.send({ t: 'buy', itemId: 'clue', npcId: M0.id });
const clue = await clueP;
ok(clue.app && clue.app.id && clue.app.id !== B.lastTick().self.app, `線索卡顯示存活玩家外貌：${clue.app.name}`);
shopP = B.wait('shop', m => m.coins === 10);
B.send({ t: 'buy', itemId: 'armor', npcId: M0.id });
shop = await shopP;
await sleep(150);
ok(shop.coins === 10, `買防彈衣扣 20（剩 ${shop.coins}）`);

// 商店金幣不足
const noticeP = B.wait('notice');
B.send({ t: 'buy', itemId: 'invis', npcId: M0.id });
const notice = await noticeP;
ok(notice.text.includes('不足'), `金幣不足購買被拒：${notice.text}`);

// --- 任務：站點型（第 5 位，index 4）需另一玩家付款測試：Alice 先完成兩個配對任務拿錢 ---
// Alice 目前 0 金幣；用 Alice 做站點任務驗證 5 秒：先做配對拿 10 金幣太慢，直接驗證站點流程
let dlgA = await talk(A, Q4);
ok(dlgA.text.includes('已接受任務'), 'Alice 接站點任務');
// 等 tick 取得 target
let target = null;
for (let i = 0; i < 15 && !target; i++) {
  await sleep(150);
  const t = A.lastTick();
  const q = t.self.quests.find(x => x.npcId === Q4.id);
  if (q && q.target) target = q.target;
}
ok(!!target, '收到站點任務目標座標');
tp(A, target.x, target.z);
await sleep(1500);
let qState = A.lastTick().self.quests.find(x => x.npcId === Q4.id);
ok(qState.state === 'go' && qState.stand > 0.5, `站點累積中：${qState.stand.toFixed(1)} 秒`);
await sleep(4200);
qState = A.lastTick().self.quests.find(x => x.npcId === Q4.id);
ok(qState.state === 'return', '站滿 5 秒後可提交');
dlgA = await talk(A, Q4);
ok(dlgA.text.includes('任務完成') && dlgA.text.includes('10'), `站點任務提交完成 +10：${dlgA.text}`);

// --- 任務：往返型（第 7 位 index 6）---
dlgA = await talk(A, Q6);
ok(dlgA.text.includes('已接受任務'), 'Alice 接往返任務');
target = null;
for (let i = 0; i < 15 && !target; i++) {
  await sleep(150);
  const q = A.lastTick().self.quests.find(x => x.npcId === Q6.id);
  if (q && q.target) target = q.target;
}
tp(A, target.x, target.z);
await sleep(300);
qState = A.lastTick().self.quests.find(x => x.npcId === Q6.id);
ok(qState.state === 'return', '到達指定地點後可提交');
dlgA = await talk(A, Q6);
ok(dlgA.text.includes('任務完成'), `往返任務提交完成：${dlgA.text}`);

// --- 防彈衣擋子彈 ---
// Alice 先買防彈衣（Alice 有 20 金幣）
tp(A, M0.x + 1.4, M0.z);
await sleep(180);
shopP = A.wait('shop');
A.send({ t: 'interact', npcId: M0.id });
await shopP;
shopP = A.wait('shop');
A.send({ t: 'buy', itemId: 'armor', npcId: M0.id });
await shopP;
await sleep(150);
ok(A.lastTick().self.armor === 1, 'Alice 穿上防彈衣');
// Bob 傳到 Alice 右側射擊；先等路線上的 NPC 走開，避免子彈打到 NPC
tp(A, 0, 0); tp(B, 5, 0);
for (let i = 0; i < 40; i++) {
  await sleep(250);
  const t = B.lastTick();
  const blocked = t.npcs.some(n => {
    const u = Math.max(0, Math.min(1, n.x / 5));
    return Math.abs(n.z) < 3.2 && u > -0.05 && u < 1.05;
  });
  if (!blocked) break;
  tp(A, 0, 0); tp(B, 5, 0);
}
tp(A, 0, 0); tp(B, 5, 0);
await sleep(120);
const atkTick = B.lastTick();
const aPos = atkTick.players.find(p => p.name === 'Alice');
const armorNotice = A.wait('notice');
B.send({ t: 'shoot', dx: -1, dy: 0, dz: 0 });
await armorNotice;
await sleep(200);
const afterA = A.lastTick();
ok(afterA.self.alive === true && afterA.self.armor === 0, `防彈衣擋下 1 發，Alice 存活 (armor=${afterA.self.armor})`);
// 再射一次（等射擊冷卻 280ms）
await sleep(400);
const kill2 = B.wait('kill');
B.send({ t: 'shoot', dx: -1, dy: 0, dz: 0 });
const k2 = await kill2;
ok(k2.victimName === 'Alice', '第二發擊殺 Alice');

// --- 結算與返回大廳 ---
const end2 = await B.wait('gameEnd');
await sleep(200);
ok(end2.results.length >= 1, '第二局結算完成');

// --- 第三局：中途離場，存活者自動獲勝 ---
// 直接重新開始
await A.wait('room', m => m.room.state === 'lobby', 3000, true);
const s3 = A.wait('started'), s3b = B.wait('started');
A.send({ t: 'start' });
const g3 = await s3; await s3b;
ok(g3.npcs.length === 44, '第三局開始');
// 中途離場：Alice 離場，房間剩 Bob，Bob 成為最後存活者
A.send({ t: 'leaveRoom' });
const end3 = await B.wait('gameEnd', () => true, 3000);
ok(end3.results.length === 1 && end3.results[0].name === 'Bob', '剩最後一位玩家自動結算獲勝');

// --- 第四局：單人測試局可手動結束 ---
await B.wait('room', m => m.room.state === 'lobby', 3000, true);
const s4 = B.wait('started');
B.send({ t: 'start' });
await s4;
const end4P = B.wait('gameEnd');
B.send({ t: 'endSolo' });
const end4 = await end4P;
ok(end4.results.length === 1 && end4.results[0].rank === 1, '單人結束對局可結算');

// --- 第五局：三人局，Alice 中途離場後角色轉為 NPC 並保留原有 NPC ---
await B.wait('room', m => m.room.state === 'lobby', 3000, true);
const C = makeClient('Charlie');
await C.ready;
let mC = C.wait('meta');
C.send({ t: 'hello', name: 'Charlie' });
await mC;
const roomB = B.wait('room', m => m.room.players.length === 3, 3000);
A.send({ t: 'join', weight: 100 });
await A.wait('room', () => true, 1500).catch(() => null);
C.send({ t: 'join', weight: 100 });
await roomB;
const s5A = A.wait('started'), s5B = B.wait('started'), s5C = C.wait('started');
B.send({ t: 'start' });
const g5 = await s5A; await s5B; await s5C;
ok(g5.npcs.filter(n => n.kind === 'copy').length === 40 && g5.self.ammo === Math.floor(3 / 2) + 1, `三人局：NPC=40、初始子彈 ${g5.self.ammo}`);
A.send({ t: 'leaveRoom' });
const tickAfterLeave = await B.wait('tick', m => m.players.length === 2, 2000);
ok(tickAfterLeave.players.length === 2, '三人局 Alice 中途離場後剩 2 位玩家');
ok(tickAfterLeave.npcs.filter(n => n.kind === 'copy').length === 41, `離場玩家角色轉為 NPC（40 + 1 = ${tickAfterLeave.npcs.filter(n => n.kind === 'copy').length}）`);
// Bob 也離開，剩下 Charlie 獲勝
const end5P = C.wait('gameEnd');
B.send({ t: 'leaveRoom' });
const end5 = await end5P;
ok(end5.results.length === 1 && end5.results[0].name === 'Charlie', '最後存活玩家 Charlie 獲勝');

for (const c of [A, B, C]) { try { c.ws.close(); } catch {} }
console.log(failed === 0 ? '\nALL PASS' : `\n${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
