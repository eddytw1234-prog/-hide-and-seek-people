import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import * as SH from './public/shared.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;

// ---------- 靜態檔案 ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
};
const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath === '/') urlPath = '/index.html';
  if (urlPath === '/favicon.ico') { res.writeHead(204); res.end(); return; }
  let file;
  if (urlPath.startsWith('/three/')) file = path.join(__dirname, 'node_modules', 'three', urlPath.slice('/three/'.length));
  else file = path.join(__dirname, 'public', urlPath);
  if (!file.startsWith(__dirname)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// ---------- 場外資料 ----------
const DATA_DIR = path.join(__dirname, 'data');
const META_FILE = path.join(DATA_DIR, 'meta.json');
let metas = {};
try { metas = JSON.parse(fs.readFileSync(META_FILE, 'utf8')); } catch { metas = {}; }
function saveMeta() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(META_FILE, JSON.stringify(metas, null, 1));
  } catch (e) { console.error('saveMeta', e.message); }
}
function getMeta(key) {
  if (!metas[key]) { metas[key] = { coins: SH.START_COINS, owned: [], defaultApp: null }; saveMeta(); }
  return metas[key];
}
const DUP_COINS = SH.DUPLICATE_COINS;

// ---------- 連線與房間 ----------
const clients = new Map(); // connId -> conn
let nextConnId = 1;
let nextPlayerId = 1;
const rooms = new Map(); // weight -> room

const wss = new WebSocketServer({ server });
wss.on('connection', (ws) => {
  const conn = { id: nextConnId++, ws, name: null, metaKey: null, room: null };
  clients.set(conn.id, conn);
  ws.on('message', (buf) => {
    let msg;
    try { msg = JSON.parse(buf.toString()); } catch { return; }
    try { handleMessage(conn, msg); } catch (e) { console.error('msg error', msg.t, e); }
  });
  ws.on('close', () => {
    if (conn.room) leaveRoom(conn, true);
    clients.delete(conn.id);
  });
});

function send(conn, obj) {
  if (conn && conn.ws && conn.ws.readyState === 1) conn.ws.send(JSON.stringify(obj));
}
function sendMeta(conn) {
  const m = conn.meta || (conn.meta = getMeta(conn.metaKey));
  send(conn, { t: 'meta', coins: m.coins, owned: m.owned, defaultApp: m.defaultApp, startCoins: SH.START_COINS,
    maps: Object.values(SH.MAP_DEFS), items: SH.ITEM_LIST, drawCost: SH.DRAW_COST, dupCoins: DUP_COINS });
}
function notice(conn, text, kind = 'info') { send(conn, { t: 'notice', text, kind }); }

function roomOf(conn) { return conn.room || null; }
function getRoom(weight) {
  let room = rooms.get(weight);
  if (!room) {
    room = {
      weight, map: SH.buildMap(weight), state: 'lobby', ownerId: null,
      players: new Map(),       npcs: [], nextNpcId: 1, startedAt: 0, elapsed: 0,
      startCount: 0, spectatorOn: true, waveTriggered: new Set(), nextAmmoAt: 0, lastUpdate: 0,
      nextBehaviorAt: 0,
    };
    rooms.set(weight, room);
  }
  return room;
}

function lobbyPlayers(room) {
  return [...room.players.values()].filter(p => !p.left).map(p => ({
    id: p.id, name: p.name, app: p.choice, isOwner: p.id === room.ownerId,
  }));
}
function syncRoom(room) {
  for (const p of room.players.values()) {
    if (p.left) continue;
    const conn = clients.get(p.connId);
    if (!conn) continue;
    send(conn, {
      t: 'room', yourId: p.id,
      room: { weight: room.weight, name: room.map.name, state: room.state, ownerId: room.ownerId,
        spectatorOn: room.spectatorOn, players: lobbyPlayers(room) },
    });
  }
}

// ---------- 訊息處理 ----------
function handleMessage(conn, msg) {
  const room = roomOf(conn);
  const me = room ? room.players.get(conn.playerId) : null;

  switch (msg.t) {
    case 'hello': {
      const name = String(msg.name || '').trim().slice(0, 12);
      if (!name) return notice(conn, '請輸入名字');
      conn.name = name;
      conn.metaKey = name.toLowerCase();
      conn.meta = getMeta(conn.metaKey);
      sendMeta(conn);
      return;
    }
    case 'draw': {
      if (!conn.meta) return;
      const m = conn.meta;
      if (m.coins < SH.DRAW_COST) return notice(conn, '場外金幣不足');
      m.coins -= SH.DRAW_COST;
      const roll = Math.random();
      let tier = roll < 0.01 ? 'SSR' : roll < 0.10 ? 'SR' : roll < 0.40 ? 'R' : 'N';
      let prize;
      if (tier === 'SSR' || tier === 'SR') {
        const pool = SH.OUTFITS.filter(o => o.tier === tier);
        prize = pool[Math.floor(Math.random() * pool.length)];
      } else {
        prize = SH.COMMON_APPEARANCES[Math.floor(Math.random() * SH.COMMON_APPEARANCES.length)];
      }
      let duplicate = false, refund = 0;
      if (m.owned.includes(prize.id)) {
        duplicate = true;
        refund = DUP_COINS[tier];
        m.coins += refund;
      } else {
        m.owned.push(prize.id);
      }
      saveMeta();
      sendMeta(conn);
      send(conn, { t: 'drawResult', tier, prize: { id: prize.id, name: prize.name, app: prize }, duplicate, refund, coins: m.coins });
      return;
    }
    case 'join': {
      if (!conn.meta) return notice(conn, '請先報名');
      if (room) return;
      const weight = Number(msg.weight);
      if (!SH.MAP_DEFS[weight]) return notice(conn, '地圖不存在');
      if (conn.meta.coins < weight) return notice(conn, '場外金幣不足，無法進入此地圖', 'error');
      const r = getRoom(weight);
      if (r.state !== 'lobby') return notice(conn, '此地圖的房間正在對局中，請稍後再試', 'error');
      if (r.players.size >= 10) return notice(conn, '房間已滿（最多 10 人）', 'error');
      const p = {
        id: nextPlayerId++, connId: conn.id, name: conn.name, metaKey: conn.metaKey,
        choice: conn.meta.defaultApp && conn.meta.owned.includes(conn.meta.defaultApp) ? conn.meta.defaultApp : 'random',
        appearanceId: null, x: 0, z: 0, ry: 0, alive: false, out: false, left: false,
        ammo: 0, coins: 0, armor: 0, invisUntil: 0, kills: 0, deadAt: null, completed: 0, quests: {},
        lastShot: 0,
      };
      r.players.set(p.id, p);
      if (!r.ownerId) r.ownerId = p.id;
      conn.room = r; conn.playerId = p.id;
      syncRoom(r);
      return;
    }
    case 'leaveRoom': {
      if (room) leaveRoom(conn);
      return;
    }
    case 'setDefault': {
      if (!conn.meta) return;
      const id = msg.id;
      if (id !== 'random' && !conn.meta.owned.includes(id)) return notice(conn, '尚未擁有此外貌', 'error');
      conn.meta.defaultApp = id === 'random' ? null : id;
      saveMeta();
      sendMeta(conn);
      if (room && me && room.state === 'lobby') { me.choice = id; syncRoom(room); }
      return;
    }
    case 'chooseAppearance': {
      if (!room || room.state !== 'lobby' || !me) return;
      const id = msg.id;
      if (id !== 'random' && !conn.meta.owned.includes(id)) return notice(conn, '尚未擁有此外貌', 'error');
      me.choice = id;
      conn.meta.defaultApp = id === 'random' ? null : id;
      saveMeta();
      sendMeta(conn);
      syncRoom(room);
      return;
    }
    case 'spectatorSetting': {
      if (!room || !me || room.ownerId !== me.id || room.state !== 'lobby') return;
      room.spectatorOn = !!msg.on;
      syncRoom(room);
      return;
    }
    case 'start': {
      if (!room || !me || room.ownerId !== me.id || room.state !== 'lobby') return;
      startGame(room, conn);
      return;
    }
    case 'endSolo': {
      if (!room || room.state !== 'playing' || room.startCount !== 1) return;
      if (me && me.id !== room.ownerId) return;
      endGame(room, 'solo');
      return;
    }
    case 'move': {
      if (!room || room.state !== 'playing' || !me || me.left) return;
      const lim = room.map.size / 2 - 1;
      me.x = Math.max(-lim, Math.min(lim, Number(msg.x) || 0));
      me.z = Math.max(-lim, Math.min(lim, Number(msg.z) || 0));
      me.ry = Number(msg.ry) || 0;
      return;
    }
    case 'shoot': {
      if (!room || room.state !== 'playing' || !me || !me.alive || me.left) return;
      handleShoot(room, me, msg);
      return;
    }
    case 'interact': {
      if (!room || room.state !== 'playing' || !me || !me.alive || me.left) return;
      handleInteract(room, conn, me, Number(msg.npcId));
      return;
    }
    case 'buy': {
      if (!room || room.state !== 'playing' || !me || !me.alive || me.left) return;
      handleBuy(room, conn, me, String(msg.itemId), Number(msg.npcId));
      return;
    }
    case 'taunt': {
      if (!room || room.state !== 'playing' || !me || me.left) return;
      if (me.role !== 'hider' || !me.alive) return;
      const now = Date.now();
      if (now < (me.tauntCooldownUntil || 0)) return notice(conn, '嘲諷冷卻中', 'warn');
      me.tauntCooldownUntil = now + 10000;
      me.noteUntil = now + 2000;
      const reduce = 1 + Math.floor(Math.random() * 8);
      room.startedAt -= reduce * 1000; // 減少剩餘時間
      broadcast(room, { t: 'taunt', by: me.id, name: me.name, reduce });
      return;
    }
  }
}

function leaveRoom(conn, silent = false) {
  const room = conn.room;
  if (!room) return;
  const p = room.players.get(conn.playerId);
  conn.room = null;
  if (!p) return;
  if (room.state === 'playing') {
    if (!p.left && p.alive) {
      // 角色活著 → 角色轉為 NPC，保留原有 8 個對應 NPC
      room.npcs.push({
        id: room.nextNpcId++, kind: 'copy', app: p.appearanceId, x: p.x, z: p.z, ry: p.ry,
        goal: SH.randomOpenPoint(room.map, Math.random, 6), speed: 1.7, runner: false,
        fleeUntil: 0, marker: '', leaving: false, wave: null, target: null,
        mode: 'wander', modeUntil: 0, modeCount: 0, modeSlot: 0,
      });
    }
    p.left = true; p.alive = false; p.out = true;
    if (!silent) notice(conn, '已中途離場：入場費不退還，也沒有獎勵', 'warn');
    room.players.delete(p.id);
    fixOwner(room);
    return;
  }
  room.players.delete(p.id);
  fixOwner(room);
  if (room.players.size === 0) { rooms.delete(room.weight); return; }
  syncRoom(room);
}

function fixOwner(room) {
  if (!room.players.has(room.ownerId)) {
    const first = room.players.values().next().value;
    room.ownerId = first ? first.id : null;
  }
}

// ---------- 開局 ----------
function startGame(room, starterConn) {
  if (room.players.size < 1) return notice(starterConn, '需要至少 1 位玩家（規格為 3–10 人）', 'error');
  for (const p of room.players.values()) {
    const m = getMeta(p.metaKey);
    if (m.coins < room.weight) return notice(starterConn, `${p.name} 的場外金幣不足，無法開始`, 'error');
  }
  const now = Date.now();
  const n = room.players.size;
  room.state = 'playing';
  room.startedAt = now;
  room.startCount = n;
  room.waveTriggered = new Set();
  room.waveCount = 0;
  room.durationSec = Math.max(3, n) * 60;
  room.npcs = [];
  room.nextNpcId = 1;
  room.map = SH.buildMap(room.weight);
  const map = room.map;

  // 扣入場費
  for (const p of room.players.values()) {
    p.left = false; p.out = false; p.alive = true;
    p.role = 'hider';
    p.convertedKiller = false;
    p.tauntCooldownUntil = 0; p.noteUntil = 0; p.gunCooldownUntil = 0;
    p.ammo = 0; // 殺手才有子彈（無限）
    p.coins = 0; p.armor = 0; p.invisUntil = 0; p.kills = 0; p.deadAt = null;
    p.completed = 0; p.quests = {}; p.lastShot = 0;
    const m = getMeta(p.metaKey);
    m.coins -= room.weight;
    const conn = clients.get(p.connId);
    if (conn) sendMeta(conn);
  }
  saveMeta();

  // 玩家出生點：中央圓形分佈
  let pi = 0;
  for (const p of room.players.values()) {
    const ang = (pi / Math.max(1, n)) * Math.PI * 2;
    p.x = Math.cos(ang) * 5; p.z = Math.sin(ang) * 5; p.ry = Math.atan2(-p.x, -p.z);
    pi++;
    // 決定本局外貌
    if (p.choice === 'random' || !SH.APPEARANCES[p.choice]) {
      p.appearanceId = SH.COMMON_APPEARANCES[Math.floor(Math.random() * SH.COMMON_APPEARANCES.length)].id;
    } else p.appearanceId = p.choice;
  }
  // 隨機一位玩家為初始殺手
  const playerArr = [...room.players.values()];
  if (playerArr.length > 0) {
    const killer = playerArr[playerArr.length - 1];
    killer.role = 'killer';
    killer.ammo = 9999;
  }

  const randomCommon = () => SH.COMMON_APPEARANCES[Math.floor(Math.random() * SH.COMMON_APPEARANCES.length)].id;

  // 對應 NPC：每位玩家 8 個，複製該玩家開局外貌
  const ambient = [];
  for (const p of room.players.values()) {
    for (let i = 0; i < 8; i++) {
      const pt = SH.randomOpenPoint(map, Math.random, 8);
      const npc = {
        id: room.nextNpcId++, kind: 'copy', app: p.appearanceId, x: pt.x, z: pt.z,
        ry: Math.random() * Math.PI * 2, goal: SH.randomOpenPoint(map, Math.random, 8),
        speed: Math.random() < 0.35 ? 3.4 + Math.random() * 0.6 : 1.4 + Math.random() * 0.8,
        runner: false, fleeUntil: 0, marker: '', leaving: false, wave: null, target: null, goalT: 0,
        mode: 'wander', modeUntil: 0, modeCount: 0, modeSlot: 0,
      };
      npc.runner = npc.speed > 3;
      room.npcs.push(npc);
      ambient.push(npc);
    }
  }

  // 玩家人數 < 5 時，額外新增 16 名 NPC（2 種裝扮，各 8 名）
  if (n < 5) {
    const used = new Set([...room.players.values()].map(p => p.appearanceId));
    const pool = SH.COMMON_APPEARANCES.map(a => a.id).filter(id => !used.has(id));
    const pick = () => pool.length ? pool.splice(Math.floor(Math.random() * pool.length), 1)[0] : randomCommon();
    const extraApps = [pick(), pick()];
    if (extraApps[1] === extraApps[0]) extraApps[1] = pick();
    for (let i = 0; i < 16; i++) {
      const app = extraApps[i < 8 ? 0 : 1];
      const pt = SH.randomOpenPoint(map, Math.random, 8);
      const npc = {
        id: room.nextNpcId++, kind: 'copy', app, x: pt.x, z: pt.z,
        ry: Math.random() * Math.PI * 2, goal: SH.randomOpenPoint(map, Math.random, 8),
        speed: Math.random() < 0.35 ? 3.4 + Math.random() * 0.6 : 1.4 + Math.random() * 0.8,
        runner: false, fleeUntil: 0, marker: '', leaving: false, wave: null, target: null, goalT: 0,
        mode: 'wander', modeUntil: 0, modeCount: 0, modeSlot: 0,
      };
      npc.runner = npc.speed > 3;
      room.npcs.push(npc);
      ambient.push(npc);
    }
  }

  // 離場波次：預先決定，維持外貌比例（分層抽樣）
  // 只套用在一般 NPC（複製 NPC）；任務與商人 NPC 留場
  let remaining = [...ambient];
  let wave = 1;
  while (remaining.length > 0 && wave < 50) {
    remaining.sort((a, b) => (a.app < b.app ? -1 : a.app > b.app ? 1 : 0));
    const k = Math.max(1, Math.ceil(remaining.length * 0.2));
    const offset = Math.floor(Math.random() * remaining.length);
    const idxs = new Set();
    for (let i = 0; i < k; i++) idxs.add((offset + Math.floor(i * remaining.length / k)) % remaining.length);
    const picked = [];
    remaining.forEach((npc, i) => { if (idxs.has(i)) { npc.wave = wave; picked.push(npc); } });
    remaining = remaining.filter(npc => npc.wave !== wave);
    wave++;
  }
  room.waveCount = wave - 1;

  // 任務 NPC：8 位（2 組對談、2 位站點、2 位往返）
  const spots = [];
  function pickSpot(minSep, minCenter) {
    for (let tries = 0; tries < 400; tries++) {
      const pt = SH.randomOpenPoint(map, Math.random, minCenter);
      if (spots.every(s => Math.hypot(s.x - pt.x, s.z - pt.z) >= minSep)) { spots.push(pt); return pt; }
    }
    const pt = SH.randomOpenPoint(map, Math.random, minCenter);
    spots.push(pt); return pt;
  }
  const questNpcs = [];
  for (let i = 0; i < 8; i++) {
    const spot = pickSpot(20, 12);
    const qtype = i < 4 ? 'pair' : i < 6 ? 'station' : 'travel';
    const npc = {
      id: room.nextNpcId++, kind: 'quest', app: randomCommon(), x: spot.x, z: spot.z,
      ry: Math.atan2(-spot.x, -spot.z), goal: null, speed: 1.2 + Math.random() * 0.8, runner: false,
      fleeUntil: 0, marker: '?', leaving: false, wave: null, target: null, goalT: 0,
      questType: qtype, partnerNpcId: null, title: '任務 NPC',
    };
    if (qtype === 'pair') npc.title = '配對任務 NPC';
    if (qtype === 'station') npc.title = '站點任務 NPC';
    if (qtype === 'travel') npc.title = '往返任務 NPC';
    if (qtype === 'station' || qtype === 'travel') {
      // 目標點：距離 NPC 至少 15
      for (let tries = 0; tries < 200; tries++) {
        const t = SH.randomOpenPoint(map, Math.random, 4);
        if (Math.hypot(t.x - npc.x, t.z - npc.z) >= 15) { npc.target = t; break; }
      }
      if (!npc.target) npc.target = SH.randomOpenPoint(map, Math.random, 4);
    }
    questNpcs.push(npc);
    room.npcs.push(npc);
  }
  // 配對：0<->1, 2<->3
  questNpcs[0].partnerNpcId = questNpcs[1].id; questNpcs[1].partnerNpcId = questNpcs[0].id;
  questNpcs[2].partnerNpcId = questNpcs[3].id; questNpcs[3].partnerNpcId = questNpcs[2].id;

  // 商人 NPC：額外 4 位
  for (let i = 0; i < 4; i++) {
    const spot = pickSpot(20, 12);
    room.npcs.push({
      id: room.nextNpcId++, kind: 'merchant', app: randomCommon(), x: spot.x, z: spot.z,
      ry: Math.atan2(-spot.x, -spot.z), goal: null, speed: 0, runner: false,
      fleeUntil: 0, marker: '', leaving: false, wave: null, target: null, goalT: 0,
      mode: 'wander', modeUntil: 0, modeCount: 0, modeSlot: 0,
      title: '商人',
    });
  }

  // 通知玩家開始
  for (const p of room.players.values()) {
    const conn = clients.get(p.connId);
    if (!conn) continue;
    send(conn, {
      t: 'started', yourId: p.id, map, time: 0, duration: room.durationSec, waveStart: 360, waveInterval: 60,
      npcs: room.npcs.map(npcPub),
      players: [...room.players.values()].map(pubPlayer),
      self: selfState(room, p),
    });
  }
}

function pubPlayer(p) {
  const now = Date.now();
  return { id: p.id, name: p.name, x: p.x, z: p.z, ry: p.ry, app: p.appearanceId, alive: p.alive, out: p.out, inv: p.invisUntil > now, role: p.role, note: p.noteUntil > now };
}
function npcPub(n) {
  return {
    id: n.id, x: n.x, z: n.z, ry: n.ry, app: n.app, kind: n.kind, marker: n.marker,
    flee: n.fleeUntil > Date.now(), leaving: n.leaving, moving: n.kind === 'copy' || n.kind === 'quest' || n.leaving,
  };
}
function selfState(room, p) {
  const now = Date.now();
  const quests = [];
  for (const [npcIdStr, q] of Object.entries(p.quests)) {
    const npc = room.npcs.find(n => n.id === Number(npcIdStr));
    if (!npc) continue;
    let text;
    if (q.state === 'goB') {
      const partner = room.npcs.find(n => n.id === npc.partnerNpcId);
      text = '與另一位「?」NPC 對談';
    } else if (q.state === 'go') {
      text = npc.questType === 'station' ? '到指定位置站 5 秒' : '到指定地點';
    } else if (q.state === 'return') {
      text = '回原 NPC 提交';
    } else if (q.state === 'returnStation') text = '回原 NPC 提交';
    quests.push({ npcId: npc.id, state: q.state, stand: Math.min(5, q.stand || 0), text: text || '',
      type: npc.questType, target: npc.target ? { x: npc.target.x, z: npc.target.z } : null });
  }
  return {
    id: p.id, x: p.x, z: p.z, ry: p.ry, app: p.appearanceId, alive: p.alive,
    ammo: p.ammo, coins: p.coins, armor: p.armor, invisMs: Math.max(0, p.invisUntil - now),
    completed: p.completed, quests, kills: p.kills, spectator: !p.alive,
    role: p.role, noteUntil: p.noteUntil, tauntCooldownMs: Math.max(0, p.tauntCooldownUntil - now), gunCooldownMs: Math.max(0, p.gunCooldownUntil - now),
  };
}

// ---------- 處理射擊 ----------
function handleShoot(room, p, msg) {
  const now = Date.now();
  if (p.role !== 'killer') return; // 只有殺手可開槍
  if (now < p.gunCooldownUntil) return notice(clients.get(p.connId), `槍冷卻中（${Math.ceil((p.gunCooldownUntil - now) / 1000)} 秒）`, 'warn');
  if (now - p.lastShot < 250) return;
  p.lastShot = now;

  let dx = Number(msg.dx) || 0, dy = Number(msg.dy) || 0, dz = Number(msg.dz) || 0;
  const len = Math.hypot(dx, dy, dz) || 1;
  dx /= len; dy /= len; dz /= len;
  const o = { x: p.x, y: 1.5, z: p.z };
  const d = { x: dx, y: dy, z: dz };
  const MAX = 70;

  let bestT = raycastWall(room.map, o, d, MAX);
  let hitType = bestT < MAX ? 'wall' : null;
  let hitEnt = null;

  for (const other of room.players.values()) {
    if (other.id === p.id || !other.alive || other.left || other.role !== 'hider') continue;
    const t = rayEntity(o, d, other.x, other.z, 0.55, 0.2, 1.9, bestT);
    if (t < bestT) { bestT = t; hitType = 'player'; hitEnt = other; }
  }
  for (const npc of room.npcs) {
    if (npc.leaving) continue;
    const t = rayEntity(o, d, npc.x, npc.z, 0.75, 0, 2.1, bestT);
    if (t < bestT) { bestT = t; hitType = 'npc'; hitEnt = npc; }
  }
  const endT = Math.min(MAX, bestT === Infinity ? MAX : bestT);
  const to = [o.x + d.x * endT, o.y + d.y * endT, o.z + d.z * endT];
  broadcast(room, { t: 'shot', by: p.id, from: [o.x, o.y, o.z], to });

  if (hitType === 'npc') {
    // 射錯人：槍冷卻 10 秒，NPC 從門口復活
    p.gunCooldownUntil = now + 10000;
    notice(clients.get(p.connId), '打到 NPC！槍冷卻 10 秒', 'error');
    const dead = hitEnt;
    const spawn = room.map.exits[Math.floor(Math.random() * room.map.exits.length)] || SH.randomOpenPoint(room.map, Math.random, 8);
    dead.x = spawn.x; dead.z = spawn.z; dead.goal = SH.randomOpenPoint(room.map, Math.random, 6); dead.goalDeadline = 0;
    dead.fleeUntil = 0; dead.mode = 'wander';
    // 附近 NPC 驚嚇跑開 2 秒
    for (const npc of room.npcs) {
      if (npc === dead || npc.kind === 'merchant' || npc.leaving) continue;
      if (Math.hypot(npc.x - dead.x, npc.z - dead.z) < 8) {
        npc.fleeUntil = now + 2000;
        npc.fleeDir = null;
        if (npc.kind === 'copy') npc.marker = '';
      }
    }
  } else if (hitType === 'player') {
    const victim = hitEnt;
    victim.alive = true; victim.deadAt = null; victim.role = 'killer'; victim.convertedKiller = true;
    victim.ammo = 9999; victim.coins = 0; victim.armor = 0; victim.quests = {};
    p.kills++;
    if (p.convertedKiller) {
      const m = getMeta(p.metaKey);
      m.coins += 25;
      saveMeta();
      const c = clients.get(p.connId);
      if (c) sendMeta(c);
    }
    send(clients.get(p.connId), { t: 'hitFeedback', kill: true });
    broadcast(room, { t: 'kill', killerId: p.id, killerName: p.name, victimId: victim.id, victimName: victim.name });
    notice(clients.get(victim.connId), '你被擊殺，變成殺手！去找出剩下的躲藏者。', 'warn');
  }
}

function raycastWall(map, o, d, maxT) {
  let best = maxT;
  for (const b of map.boxes) {
    if (!b.solid) continue;
    const min = [b.x - b.w / 2, 0, b.z - b.d / 2], max = [b.x + b.w / 2, b.h, b.z + b.d / 2];
    let tmin = 0, tmax = best;
    let ok = true;
    for (let i = 0; i < 3; i++) {
      const oi = i === 0 ? o.x : i === 1 ? o.y : o.z;
      const di = i === 0 ? d.x : i === 1 ? d.y : d.z;
      if (Math.abs(di) < 1e-8) { if (oi < min[i] || oi > max[i]) { ok = false; break; } continue; }
      let t1 = (min[i] - oi) / di, t2 = (max[i] - oi) / di;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) { ok = false; break; }
    }
    if (ok && tmin > 0 && tmin < best) best = tmin;
  }
  return best;
}

function rayEntity(o, d, ex, ez, rad, y0, y1, maxT) {
  const denom = d.x * d.x + d.z * d.z;
  if (denom < 1e-8) return Infinity;
  const t = ((ex - o.x) * d.x + (ez - o.z) * d.z) / denom;
  if (t <= 0 || t > maxT) return Infinity;
  const px = o.x + d.x * t, pz = o.z + d.z * t, py = o.y + d.y * t;
  if (Math.hypot(px - ex, pz - ez) > rad) return Infinity;
  if (py < y0 || py > y1) return Infinity;
  return t;
}

function charBlocked(x, z, selfNpc, room) {
  for (const p of room.players.values()) {
    if (p.left || !p.alive) continue;
    if (Math.hypot(p.x - x, p.z - z) < 0.75) return true;
  }
  for (const o of room.npcs) {
    if (o === selfNpc || o.leaving || o.gone) continue;
    if (Math.hypot(o.x - x, o.z - z) < 0.75) return true;
  }
  return false;
}

function broadcast(room, obj) {
  const s = JSON.stringify(obj);
  for (const p of room.players.values()) {
    if (p.left) continue;
    const conn = clients.get(p.connId);
    if (conn && conn.ws && conn.ws.readyState === 1) conn.ws.send(s);
  }
}

// ---------- 互動：任務與商店 ----------
function handleInteract(room, conn, p, npcId) {
  const npc = room.npcs.find(n => n.id === npcId);
  if (!npc || npc.leaving) return;
  if (Math.hypot(npc.x - p.x, npc.z - p.z) > 3.5) return;
  if (npc.kind === 'merchant') {
    send(conn, { t: 'shop', npcId: npc.id, coins: p.coins });
    return;
  }
  if (npc.kind !== 'quest') return;

  // 1) 是否為目前進行中(goB)配對任務的對談對象
  for (const [gidStr, q] of Object.entries(p.quests)) {
    const g = room.npcs.find(n => n.id === Number(gidStr));
    if (!g || !g.partnerNpcId) continue;
    if (q.state === 'goB' && g.partnerNpcId === npc.id) {
      q.state = 'return';
      send(conn, { t: 'dialog', npcId: npc.id, title: npc.title, text: `你與這位 NPC 完成了對談。回去找原來的任務 NPC 提交吧。` });
      return;
    }
  }

  // 2) 自己的任務
  const own = p.quests[npc.id];
  if (own) {
    if (own.state === 'return') {
      p.completed++;
      p.coins += SH.COINS_PER_QUEST;
      delete p.quests[npc.id];
      send(conn, { t: 'dialog', npcId: npc.id, title: npc.title, text: `任務完成！獲得 ${SH.COINS_PER_QUEST} 局內金幣。（本局已完成 ${p.completed}/${SH.MAX_QUESTS}）` });
      return;
    }
    if (own.state === 'goB') {
      const partner = room.npcs.find(n => n.id === npc.partnerNpcId);
      send(conn, { t: 'dialog', npcId: npc.id, title: npc.title, text: `任務進行中：去找另一位頭上有「?」的任務 NPC 對談，再回來找我。` });
      return;
    }
    if (own.state === 'go') {
      const text = npc.questType === 'station'
        ? `任務進行中：到指定位置站 5 秒（已站 ${Math.floor(own.stand || 0)} 秒），再回來找我。`
        : `任務進行中：到指定地點，再回來找我。`;
      send(conn, { t: 'dialog', npcId: npc.id, title: npc.title, text });
      return;
    }
  }

  // 3) 接新任務
  if (p.completed >= SH.MAX_QUESTS) {
    send(conn, { t: 'dialog', npcId: npc.id, title: npc.title, text: `本局已完成 ${SH.MAX_QUESTS} 個任務，不能再接了。` });
    return;
  }
  let text;
  if (npc.questType === 'pair') {
    p.quests[npc.id] = { state: 'goB', stand: 0 };
    text = '已接受任務：去找另一位頭上有「?」的任務 NPC 對談，然後回來找我提交。';
  } else if (npc.questType === 'station') {
    p.quests[npc.id] = { state: 'go', stand: 0 };
    text = '已接受任務：到地圖上標示的地點站 5 秒，然後回來找我提交。';
  } else {
    p.quests[npc.id] = { state: 'go', stand: 0 };
    text = '已接受任務：到地圖上標示的地點，然後回來找我提交。';
  }
  send(conn, { t: 'dialog', npcId: npc.id, title: npc.title, text });
}

function handleBuy(room, conn, p, itemId, npcId) {
  const item = SH.ITEMS[itemId];
  if (!item) return;
  // 需靠近商人
  const merchant = room.npcs.find(n => n.id === npcId && n.kind === 'merchant');
  const nearAny = merchant && Math.hypot(merchant.x - p.x, merchant.z - p.z) <= 4;
  if (!nearAny) return notice(conn, '要靠近商人 NPC 才能購買', 'warn');
  if (p.coins < item.price) return notice(conn, '局內金幣不足', 'warn');
  p.coins -= item.price;
  const now = Date.now();
  if (itemId === 'bullet') p.ammo += 1;
  else if (itemId === 'armor') p.armor += 1;
  else if (itemId === 'invis') p.invisUntil = now + 3000;
  else if (itemId === 'clue') {
    const others = [...room.players.values()].filter(o => o.id !== p.id && o.alive && !o.out && !o.left);
    if (others.length === 0) { p.coins += item.price; return notice(conn, '沒有其他存活玩家可顯示', 'warn'); }
    const target = others[Math.floor(Math.random() * others.length)];
    send(conn, { t: 'clue', app: { ...SH.appearanceOf(target.appearanceId) } });
  } else if (itemId === 'disguise') {
    const ambientNpcs = room.npcs.filter(n => n.kind === 'copy' && !n.leaving);
    if (ambientNpcs.length === 0) { p.coins += item.price; return notice(conn, '場上沒有可複製的 NPC', 'warn'); }
    const target = ambientNpcs[Math.floor(Math.random() * ambientNpcs.length)];
    p.appearanceId = target.app;
    send(conn, { t: 'disguiseResult', app: { ...SH.appearanceOf(target.app) } });
  }
  send(conn, { t: 'shop', npcId, coins: p.coins });
}

// ---------- 對局更新迴圈 ----------
const TICK_MS = 100;
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (room.state !== 'playing') continue;
    const dt = Math.min(0.25, (now - (room.lastUpdate || now)) / 1000) || 0.1;
    room.lastUpdate = now;
    const elapsed = (now - room.startedAt) / 1000;
    room.elapsed = elapsed;
    const map = room.map;

    // --- 隨機觸發群體機制（排隊 / 遊玩）---
    if (!room.nextBehaviorAt) room.nextBehaviorAt = now + 6000 + Math.random() * 6000;
    if (now >= room.nextBehaviorAt) {
      const candidates = room.npcs.filter(n => n.kind === 'copy' && !n.leaving && !(n.fleeUntil > now) && (n.mode || 'wander') === 'wander');
      if (candidates.length >= 3) {
        const count = Math.min(candidates.length, 3 + Math.floor(Math.random() * 4));
        const shuffled = candidates.slice().sort(() => Math.random() - 0.5);
        const group = shuffled.slice(0, count);
        const type = Math.random() < 0.75 ? 'queue' : 'play';
        const center = SH.randomOpenPoint(map, Math.random, 6);
        if (type === 'queue') {
          const ang = Math.random() * Math.PI * 2;
          const dir = { x: Math.cos(ang), z: Math.sin(ang) };
          const qid = `${now}-${Math.random().toString(36).slice(2, 7)}`;
          group.forEach((n, i) => {
            n.mode = 'queue'; n.modeUntil = now + 12000 + Math.random() * 8000;
            n.modeCenter = center; n.modeDir = dir; n.modeSlot = i; n.modeCount = count; n.queueId = qid;
          });
        } else {
          const radius = 4 + Math.random() * 3;
          group.forEach((n, i) => {
            n.mode = 'play'; n.modeUntil = now + 10000 + Math.random() * 6000;
            n.modeCenter = center; n.modeRadius = radius; n.modeSlot = i; n.modeCount = count;
            n.modeAngle = (i / count) * Math.PI * 2;
          });
        }
      }
      room.nextBehaviorAt = now + 12000 + Math.random() * 10000;
    }

    // --- NPC AI ---
    for (const npc of room.npcs) {
      if (npc.kind !== 'copy' && npc.kind !== 'quest') {
        if (npc.fleeUntil && now > npc.fleeUntil) { npc.fleeUntil = 0; }
        continue;
      }
      // 離場波次觸發（僅一般複製 NPC）
      if (npc.kind === 'copy' && !npc.leaving && npc.wave && elapsed >= 360 + (npc.wave - 1) * 60) {
        npc.leaving = true;
        npc.fleeUntil = 0; npc.marker = '';
        // 選最近的出口
        let best = null, bd = Infinity;
        for (const e of map.exits) {
          const dd = Math.hypot(e.x - npc.x, e.z - npc.z);
          if (dd < bd) { bd = dd; best = e; }
        }
        npc.exit = best;
      }
      if (npc.leaving) {
        const e = npc.exit;
        const dx = e.x - npc.x, dz = e.z - npc.z, dist = Math.hypot(dx, dz) || 1;
        npc.ry = Math.atan2(dx, dz);
        npc.x += dx / dist * 4 * dt; npc.z += dz / dist * 4 * dt;
        if (dist < 1.2) { npc.gone = true; }
        continue;
      }
      const fleeing = npc.fleeUntil > now;
      if (npc.fleeUntil && !fleeing) { npc.fleeUntil = 0; if (npc.kind === 'copy') npc.marker = ''; }
      if (npc.mode && npc.mode !== 'wander' && npc.modeUntil && now > npc.modeUntil) npc.mode = 'wander';
      let speed = npc.speed;
      if (fleeing) {
        speed = 4.5;
        if (!npc.fleeDir || Math.random() < 0.05) {
          const ang = Math.random() * Math.PI * 2;
          npc.fleeDir = { x: Math.cos(ang), z: Math.sin(ang) };
          npc.fleeT = now + 350;
        }
        if (now > npc.fleeT) { npc.fleeDir = null; }
        if (npc.fleeDir) {
          const nx = npc.x + npc.fleeDir.x * speed * dt, nz = npc.z + npc.fleeDir.z * speed * dt;
          if (!SH.collide(nx, npc.z, 0.5, map) && !charBlocked(nx, npc.z, npc, room)) npc.x = nx;
          if (!SH.collide(npc.x, nz, 0.5, map) && !charBlocked(npc.x, nz, npc, room)) npc.z = nz;
          npc.ry = Math.atan2(npc.fleeDir.x, npc.fleeDir.z);
        }
        continue;
      }
      // 群體機制：排隊 / 遊玩
      if ((npc.mode === 'queue' || npc.mode === 'play') && !npc.leaving && !fleeing) {
        // 排隊中可隨機自行離隊
        if (npc.mode === 'queue' && Math.random() < 0.0018) { npc.mode = 'wander'; continue; }
        let tx, tz;
        if (npc.mode === 'queue') {
          const c = npc.modeCenter || { x: 0, z: 0 };
          const dir = npc.modeDir || { x: 1, z: 0 };
          const count = npc.modeCount || 1;
          const spacing = 1.5;
          const lineLen = (count - 1) * spacing;
          const slot = npc.modeSlot || 0;
          tx = c.x + dir.x * (slot * spacing - lineLen / 2);
          tz = c.z + dir.z * (slot * spacing - lineLen / 2);
        } else {
          if (npc.modeAngle === undefined) npc.modeAngle = ((npc.modeSlot || 0) / (npc.modeCount || 1)) * Math.PI * 2;
          npc.modeAngle += dt * (0.7 + 0.15 * (npc.modeSlot || 0));
          const c = npc.modeCenter || { x: 0, z: 0 };
          const r = npc.modeRadius || 4;
          tx = c.x + Math.cos(npc.modeAngle) * r;
          tz = c.z + Math.sin(npc.modeAngle) * r;
        }
        const dx = tx - npc.x, dz = tz - npc.z, dist = Math.hypot(dx, dz) || 1;
        npc.ry = Math.atan2(dx, dz);
        const sp = npc.mode === 'play' ? (npc.speed || 1.5) : Math.min(npc.speed || 1.5, 2.0);
        if (dist > 0.35) {
          const nx = npc.x + dx / dist * sp * dt;
          const nz = npc.z + dz / dist * sp * dt;
          if (!SH.collide(nx, npc.z, 0.5, map) && !charBlocked(nx, npc.z, npc, room)) npc.x = nx;
          if (!SH.collide(npc.x, nz, 0.5, map) && !charBlocked(npc.x, nz, npc, room)) npc.z = nz;
        }
        continue;
      }

      // 走到目標點
      if (!npc.goal) npc.goal = SH.randomOpenPoint(map, Math.random, 6);
      if (!npc.goalDeadline) npc.goalDeadline = now + 5000 + Math.random() * 6000;
      const dx = npc.goal.x - npc.x, dz = npc.goal.z - npc.z, dist = Math.hypot(dx, dz);
      if (dist < 0.9 || now > npc.goalDeadline) {
        npc.goal = SH.randomOpenPoint(map, Math.random, 6);
        npc.goalDeadline = now + 5000 + Math.random() * 6000;
        continue;
      }
      npc.ry = Math.atan2(dx, dz);
      const nx = npc.x + dx / dist * speed * dt, nz = npc.z + dz / dist * speed * dt;
      let moved = false;
      if (!SH.collide(nx, npc.z, 0.5, map) && !charBlocked(nx, npc.z, npc, room)) { npc.x = nx; moved = true; }
      if (!SH.collide(npc.x, nz, 0.5, map) && !charBlocked(npc.x, nz, npc, room)) { npc.z = nz; moved = true; }
      if (!moved) { npc.goal = SH.randomOpenPoint(map, Math.random, 6); npc.goalDeadline = now + 4000; }
    }
    room.npcs = room.npcs.filter(n => !n.gone);

    // --- 任務進度（站點 / 到達）---
    for (const p of room.players.values()) {
      if (!p.alive || p.left) continue;
      for (const [gidStr, q] of Object.entries(p.quests)) {
        if (q.state !== 'go') continue;
        const giver = room.npcs.find(n => n.id === Number(gidStr));
        if (!giver || !giver.target) continue;
        const d = Math.hypot(giver.target.x - p.x, giver.target.z - p.z);
        if (giver.questType === 'travel') {
          if (d < 2.5) { q.state = 'return'; notice(clients.get(p.connId), '已到達指定地點，回去找原 NPC 提交'); }
        } else if (giver.questType === 'station') {
          if (d < 2.5) {
            q.stand = (q.stand || 0) + dt;
            if (q.stand >= 5) { q.state = 'return'; notice(clients.get(p.connId), '已站滿 5 秒，回去找原 NPC 提交'); }
          } else if (q.stand) q.stand = 0;
        }
      }
    }

    // --- 6 分鐘後子彈補充（0 發每 30 秒 +1）---
    if (elapsed >= 360 && elapsed >= room.ammoNext) {
      while (elapsed >= room.ammoNext) {
        for (const p of room.players.values()) {
          if (p.alive && !p.left && p.ammo === 0) p.ammo += 1;
        }
        room.ammoNext += 30;
      }
    }

    // --- 勝利判定 ---
    const hidersAlive = [...room.players.values()].filter(p => p.role === 'hider' && p.alive && !p.left);
    const killers = [...room.players.values()].filter(p => p.role === 'killer' && !p.left);
    if (hidersAlive.length === 0) { endGame(room, 'killers'); continue; }
    if (elapsed >= room.durationSec) { endGame(room, hidersAlive.length > 0 ? 'hiders' : 'killers'); continue; }

    // --- 廣播狀態 ---
    const players = [];
    for (const p of room.players.values()) players.push(pubPlayer(p));
    const npcs = room.npcs.map(npcPub);
    for (const p of room.players.values()) {
      if (p.left) continue;
      const conn = clients.get(p.connId);
      if (!conn) continue;
      send(conn, { t: 'tick', time: elapsed, players, npcs, self: selfState(room, p) });
    }
  }
}, TICK_MS);

// ---------- 結算 ----------
function endGame(room, reason) {
  const now = Date.now();
  const ranked = [...room.players.values()].filter(p => !p.left).sort((a, b) => {
    if (a.role !== b.role) return a.role === 'hider' ? -1 : 1;
    return (b.kills || 0) - (a.kills || 0);
  });
  const results = [];
  const hidersWin = reason === 'hiders';
  const killersWin = reason === 'killers';
  for (const p of ranked) {
    let reward = 0;
    if (hidersWin && p.role === 'hider' && p.alive) reward += 200;
    if (killersWin && p.role === 'killer') reward += 200;
    if (reward > 0) {
      const m = getMeta(p.metaKey);
      m.coins += reward;
      saveMeta();
      const conn = clients.get(p.connId);
      if (conn) sendMeta(conn);
    }
    results.push({ id: p.id, name: p.name, role: p.role, reward, kills: p.kills, alive: p.alive });
  }

  broadcast(room, { t: 'gameEnd', weight: room.weight, reason, results });

  // 重置房間回大廳
  room.state = 'lobby';
  room.npcs = [];
  room.waveTriggered = new Set();
  room.elapsed = 0;
  for (const p of [...room.players.values()]) {
    if (p.left) { room.players.delete(p.id); continue; }
    p.alive = false; p.out = false; p.ammo = 0; p.coins = 0; p.armor = 0; p.quests = {}; p.completed = 0; p.kills = 0; p.role = 'hider'; p.convertedKiller = false;
    const conn = clients.get(p.connId);
    if (conn) sendMeta(conn);
  }
  fixOwner(room);
  syncRoom(room);
}

server.listen(PORT, () => console.log(`人物躲貓貓 原型伺服器： http://localhost:${PORT}`));
