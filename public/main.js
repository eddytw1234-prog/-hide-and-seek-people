import * as THREE from 'three';
import { GLTFLoader } from '/three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from '/three/examples/jsm/utils/SkeletonUtils.js';
import * as SH from '/shared.js';

const $ = (id) => document.getElementById(id);

// ============================================================
// 狀態
// ============================================================
let ws = null;
let myId = null;
let meta = { coins: 0, owned: [], defaultApp: null };
let roomInfo = null;        // 最近一次房間資訊
let inGame = false;
let self = null;            // 伺服器給自己的狀態
let gameMap = null;         // 目前地圖資料
let gameDurationSec = 180;
let mapsBuilt = false;
let shopNpcId = null;

const local = { x: 0, z: 0, yaw: 0, pitch: 0, thirdPerson: false };
const keys = {};
let pointerLocked = false;
let lastShotAt = 0;
let lastMoveSent = 0;
let lastSentX = 0, lastSentZ = 0, lastSentRy = 0;
let endOpen = false;

// three
let renderer, scene, camera;
let mapGroup = null, charGroup = null, effectGroup = null, beaconGroup = null;
let chars = new Map();      // key -> char object
let tracers = [];           // {line, born}
let dyingChars = [];       // {c, group, start, fade, remove}
let chatBubbles = [];      // {sprite, group, expiry}
let lastChatCheck = 0;
let beacons = new Map();    // npcId -> mesh
let weaponGroup = null;
let aimLine = null;
let selfYawForFacing = 0;
let clockLast = performance.now();

const savedName = localStorage.getItem('hns_name') || '';
const canvas = document.getElementById('game');

// ============================================================
// 音效與背景音樂
// ============================================================
const SFX_FILES = {
  shoot: '/assets/audio/sfx/shoot.wav',
  hit: '/assets/audio/sfx/hit.wav',
  kill: '/assets/audio/sfx/kill.wav',
  death: '/assets/audio/sfx/death.wav',
  coin: '/assets/audio/sfx/coin.wav',
  ui: '/assets/audio/sfx/ui.wav',
  open: '/assets/audio/sfx/open.wav',
  draw: '/assets/audio/sfx/draw.wav',
  countdown: '/assets/audio/sfx/countdown.wav',
  flee: '/assets/audio/sfx/flee.wav',
  invis: '/assets/audio/sfx/invis.wav',
  armor: '/assets/audio/sfx/armor.ogg',
  footstep_grass: [0, 1, 2, 3, 4].map(i => `/assets/audio/sfx/footstep_grass_${i}.ogg`),
  footstep_concrete: [0, 1, 2, 3, 4].map(i => `/assets/audio/sfx/footstep_concrete_${i}.ogg`),
};
// 前 6 分鐘循環同一首，6 分鐘後換節奏較快的曲目
const BGM_EARLY = '/assets/audio/music/thin-ocarina.mp3';
const BGM_LATE = '/assets/audio/music/full-ensemble.mp3';
let audioMuted = localStorage.getItem('hns_mute') === '1';
let bgm = null, bgmLate = false, gameElapsed = 0;
function playSfx(name, vol = 0.7) {
  if (audioMuted) return;
  const file = SFX_FILES[name];
  if (!file) return;
  const url = Array.isArray(file) ? file[Math.floor(Math.random() * file.length)] : file;
  try {
    const a = new Audio(url);
    a.volume = vol;
    a.play().catch(() => {});
  } catch { /* 忽略音效錯誤 */ }
}
function playBgmTrack(late) {
  if (bgm) { bgm.pause(); bgm = null; }
  bgmLate = late;
  const a = new Audio(late ? BGM_LATE : BGM_EARLY);
  a.loop = true;
  a.volume = 0.3;
  bgm = a;
  a.play().catch(() => { bgm = null; });
}
function startBgm() {
  if (audioMuted || bgm) return;
  playBgmTrack(bgmLate);
}
function setBgmPhase(late) {
  if (bgmLate === late) return;
  bgmLate = late;
  if (bgm) playBgmTrack(late);
}
function updateMuteBtn() {
  const b = document.getElementById('muteBtn');
  if (b) b.textContent = audioMuted ? '🔇 音效關' : '🔊 音效開';
}
function setMuted(m) {
  audioMuted = !!m;
  localStorage.setItem('hns_mute', audioMuted ? '1' : '0');
  if (audioMuted && bgm) { bgm.pause(); bgm = null; }
  else if (!audioMuted) startBgm();
  updateMuteBtn();
}
document.getElementById('muteBtn')?.addEventListener('click', (e) => {
  e.stopPropagation();
  setMuted(!audioMuted);
});
document.addEventListener('pointerdown', () => startBgm());
document.addEventListener('keydown', () => startBgm());
document.addEventListener('click', (e) => {
  if (e.target.closest && e.target.closest('button') && e.target.id !== 'muteBtn') playSfx('ui', 0.5);
});
updateMuteBtn();

// ============================================================
// WebSocket
// ============================================================
function send(obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}

function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  ws.onopen = () => {
    if (savedName && !$('nameInput').value) $('nameInput').value = savedName;
  };
  ws.onmessage = (e) => { try { handle(JSON.parse(e.data)); } catch (err) { console.error(err); } };
  ws.onclose = () => {
    toast('連線中斷，重新連線中…', 'error');
    inGame = false; self = null; roomInfo = null;
    setTimeout(() => { connect(); }, 1500);
  };
}

function handle(msg) {
  switch (msg.t) {
    case 'meta': onMeta(msg); break;
    case 'room': onRoom(msg); break;
    case 'started': onStarted(msg); break;
    case 'tick': onTick(msg); break;
    case 'shot': onShot(msg); break;
    case 'hitFeedback': onHitFeedback(msg); break;
    case 'kill': onKill(msg); break;
    case 'taunt': toast(`${msg.name} 使用嘲諷，時間 -${msg.reduce} 秒`); break;
    case 'dialog': openDialog(msg); break;
    case 'shop': onShop(msg); break;
    case 'clue': showClue(msg.app); break;
    case 'disguiseResult': toast(`外貌已更換為：${msg.app.name}`); break;
    case 'drawResult': onDrawResult(msg); break;
    case 'gameEnd': onGameEnd(msg); break;
    case 'notice': toast(msg.text, msg.kind); break;
  }
}

// ============================================================
// 主選單 / 場外資料
// ============================================================
function doHello() {
  const name = $('nameInput').value.trim();
  if (!name) { toast('請輸入名字', 'warn'); return; }
  localStorage.setItem('hns_name', name);
  send({ t: 'hello', name });
}

function showLoginStep() {
  $('mapStep').classList.add('hidden');
  $('loginStep').classList.remove('hidden');
  $('menu').classList.remove('hidden');
}
function showMapStep() {
  $('loginStep').classList.add('hidden');
  $('mapStep').classList.remove('hidden');
  $('menu').classList.remove('hidden');
}

let metaLoaded = false;
function onMeta(msg) {
  if (metaLoaded && msg.coins > meta.coins) playSfx('coin', 0.5);
  metaLoaded = true;
  meta = { coins: msg.coins, owned: msg.owned, defaultApp: msg.defaultApp };
  $('menuCoins').textContent = meta.coins;
  $('lobbyCoins').textContent = meta.coins;
  $('drawCoins').textContent = meta.coins;
  const nm = $('nameInput').value.trim();
  $('helloStatus').textContent = nm ? '已報名：' + nm : '';
  $('playerName').textContent = nm;
  refreshOwnedUI();
  refreshMapCards();
  $('drawBtn').disabled = meta.coins < SH.DRAW_COST;
  // 輸入名字並收到場外資料後，才顯示選擇地圖介面
  if (!$('loginStep').classList.contains('hidden')) showMapStep();
}

function appOptionLabel(id) {
  const a = SH.APPEARANCES[id];
  if (!a) return id;
  return a.type === 'outfit' ? `【${a.tier}】時裝：${a.name}` : a.name;
}

function fillAppSelect(container, current) {
  container.innerHTML = '';
  const picked = current && (current === 'random' || meta.owned.includes(current)) ? current : 'random';
  container.dataset.value = picked;
  const onPick = (id) => {
    container.dataset.value = id;
    container.querySelectorAll('.app-card').forEach(c => c.classList.toggle('picked', c.dataset.id === id));
    if (container.id === 'defaultAppList') send({ t: 'setDefault', id });
    if (container.id === 'lobbyAppList') send({ t: 'chooseAppearance', id });
  };
  const addCard = (id, label, app) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'app-card' + (id === picked ? ' picked' : '');
    card.dataset.id = id;
    const cv = document.createElement('canvas');
    cv.width = 120; cv.height = 160;
    cv.className = 'app-card-cv';
    if (app) renderModelPreview(cv, app);
    else drawRandomPreview(cv);
    const name = document.createElement('div');
    name.className = 'app-card-name';
    name.textContent = label;
    card.appendChild(cv);
    card.appendChild(name);
    card.addEventListener('click', () => onPick(id));
    container.appendChild(card);
  };
  addCard('random', '隨機常見外貌', null);
  const owned = [...meta.owned].sort((a, b) => {
    const ta = SH.APPEARANCES[a]?.type === 'outfit' ? 0 : 1;
    const tb = SH.APPEARANCES[b]?.type === 'outfit' ? 0 : 1;
    return ta - tb || a.localeCompare(b);
  });
  for (const id of owned) {
    const a = SH.APPEARANCES[id];
    if (!a) continue;
    addCard(id, a.type === 'outfit' ? `【${a.tier}】${a.name}` : a.name, a);
  }
  if (!container.dataset.dragInit) {
    container.dataset.dragInit = '1';
    let isDown = false, startX = 0, scrollLeft = 0, moved = false;
    container.addEventListener('mousedown', (e) => {
      isDown = true; moved = false;
      container.classList.add('dragging');
      startX = e.pageX - container.offsetLeft;
      scrollLeft = container.scrollLeft;
    });
    const endDrag = () => { isDown = false; container.classList.remove('dragging'); };
    container.addEventListener('mouseleave', endDrag);
    container.addEventListener('mouseup', endDrag);
    container.addEventListener('mousemove', (e) => {
      if (!isDown) return;
      e.preventDefault();
      const x = e.pageX - container.offsetLeft;
      const walk = (x - startX) * 1.2;
      if (Math.abs(walk) > 3) moved = true;
      container.scrollLeft = scrollLeft - walk;
    });
    container.addEventListener('click', (e) => {
      if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; }
    }, true);
  }
}

function drawRandomPreview(canvas) {
  const g = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#fffdf5'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#3b4a66';
  g.font = 'bold 52px sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('?', W / 2, H / 2 - 8);
  g.font = '14px sans-serif';
  g.fillText('隨機', W / 2, H / 2 + 36);
}

function refreshOwnedUI() {
  const def = meta.defaultApp || 'random';
  fillAppSelect($('defaultAppList'), def);
  const lobbySel = $('lobbyAppList');
  const lobbyCurrent = roomInfo ? (roomInfo.players.find(p => p.id === myId)?.app) : def;
  fillAppSelect(lobbySel, lobbyCurrent);
  const ownedList = meta.owned.length
    ? meta.owned.map(id => appOptionLabel(id)).join('、')
    : '（尚未擁有任何外貌或時裝）';
  $('ownedList').textContent = ownedList;
}

const MAP_ICONS = { stalls: '🏘️', fair: '🏙️', expo: '🏰' };
const MAP_THEME_NAME = { stalls: '郊區街區', fair: '市中心慶典', expo: '古堡防線' };
const MAP_BG = {
  stalls: 'linear-gradient(135deg,#86b04a,#c9c2b0)',
  fair: 'linear-gradient(135deg,#5c6b7a,#d6cbb2)',
  expo: 'linear-gradient(135deg,#546e7a,#b3a98f)',
};

function refreshMapCards() {
  if (mapsBuilt) {
    for (const w of Object.keys(SH.MAP_DEFS)) {
      const btn = document.querySelector(`#mapCards button[data-weight="${w}"]`);
      if (btn) btn.disabled = meta.coins < Number(w);
    }
    return;
  }
  mapsBuilt = true;
  const wrap = $('mapCards');
  wrap.innerHTML = '';
  for (const def of Object.values(SH.MAP_DEFS)) {
    const card = document.createElement('div');
    card.className = 'map-card';
    card.innerHTML = `
      <div class="theme" style="background:${MAP_BG[def.theme]}">${MAP_ICONS[def.theme]}</div>
      <b>${def.name}</b>
      <span class="fee">入場費：<b>${def.weight}</b> 場外金幣</span>
      <span class="fee">第 1 名 ${def.weight * 3} ・ 第 2 名 ${def.weight * 2} ・ 第 3 名 ${def.weight}</span>
      <button data-weight="${def.weight}">進入地圖</button>`;
    card.querySelector('button').addEventListener('click', () => {
      if (!ws || ws.readyState !== 1) return;
      if (!$('nameInput').value.trim()) { toast('請先輸入名字並按確認', 'warn'); return; }
      send({ t: 'join', weight: def.weight });
    });
    wrap.appendChild(card);
  }
  refreshMapCards();
}

$('helloBtn').addEventListener('click', doHello);
$('nameInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') doHello(); });
$('changeNameBtn').addEventListener('click', () => {
  if (roomInfo) { send({ t: 'leaveRoom' }); roomInfo = null; }
  showLoginStep();
  $('nameInput').focus();
});

$('openDrawBtn').addEventListener('click', () => {
  $('drawModal').classList.remove('hidden');
  $('drawCoins').textContent = meta.coins;
  $('drawBtn').disabled = meta.coins < SH.DRAW_COST;
});
$('closeDrawBtn').addEventListener('click', () => $('drawModal').classList.add('hidden'));
$('drawBtn').addEventListener('click', () => {
  if (meta.coins < SH.DRAW_COST) return;
  $('drawResult').innerHTML = '<span class="sub">抽取中…</span>';
  send({ t: 'draw' });
});
// 選取由 fillAppSelect 內的卡片點擊處理

let pendingDraw = null;
function showDrawResult(msg) {
  playSfx('draw', 0.8);
  const p = msg.prize;
  const app = (p && p.app) ? p.app : SH.appearanceOf(p.id);
  $('drawResult').innerHTML = `
    <div class="tier tier-${msg.tier}">${msg.tier}</div>
    <div>${p.name}</div>
    <div class="sub" style="margin:4px 0 0">${msg.duplicate ? `重複獎品 → 轉換 ${msg.refund} 場外金幣` : '新獎品！已加入收藏'}</div>
    <canvas id="drawPreviewCanvas" width="160" height="200" style="margin-top:10px;border-radius:8px;background:#fffdf5;"></canvas>`;
  $('drawCoins').textContent = msg.coins;
  const cv = $('drawPreviewCanvas');
  if (cv) renderModelPreview(cv, app);
  $('drawBtn').disabled = meta.coins < SH.DRAW_COST;
}
function onDrawResult(msg) {
  pendingDraw = msg;
  $('drawBtn').disabled = true;
  $('drawResult').innerHTML = `
    <div class="draw-anim">
      <div class="draw-wheel-wrap">
        <div class="draw-pointer"></div>
        <div class="draw-wheel" id="drawWheel">
          <span class="draw-wheel-label" style="transform:translate(-50%,-50%) rotate(9deg) translateY(-72px) rotate(-9deg);">SSR</span>
          <span class="draw-wheel-label" style="transform:translate(-50%,-50%) rotate(34deg) translateY(-72px) rotate(-34deg);">SR</span>
          <span class="draw-wheel-label" style="transform:translate(-50%,-50%) rotate(104deg) translateY(-72px) rotate(-104deg);">R</span>
          <span class="draw-wheel-label" style="transform:translate(-50%,-50%) rotate(259deg) translateY(-72px) rotate(-259deg);">N</span>
        </div>
        <div class="draw-wheel-center"></div>
      </div>
      <div class="sub" style="margin-top:8px">轉盤抽取中…</div>
    </div>`;
  const wheel = $('drawWheel');
  // 依等級停在對應區塊（指針在正上方）
  const tierAngle = { SSR: 9, SR: 34, R: 104, N: 259 }[msg.tier] ?? 259;
  const final = 1440 + (360 - tierAngle);
  requestAnimationFrame(() => { wheel.style.transform = `rotate(${final}deg)`; });
  setTimeout(() => showDrawResult(pendingDraw), 2400);
}

// ============================================================
// 大廳
// ============================================================
function onRoom(msg) {
  roomInfo = msg.room;
  myId = msg.yourId;
  if (roomInfo.state === 'playing') {
    if (!inGame) showHudOnly();
    return;
  }
  // 大廳狀態
  inGame = false;
  if (endOpen) { renderLobby(); return; }   // 結算畫面還開著，等玩家按返回
  disposeWorld();
  $('hud').classList.add('hidden');
  $('menu').classList.add('hidden');
  $('lobby').classList.remove('hidden');
  renderLobby();
}

function renderLobby() {
  if (!roomInfo) return;
  $('lobbyTitle').textContent = `${roomInfo.name}（權重 ${roomInfo.weight}）`;
  $('lobbyFee').textContent = `入場費 ${roomInfo.weight} 場外金幣 ・ 第 1 名 ${roomInfo.weight * 3} ・ 第 2 名 ${roomInfo.weight * 2} ・ 第 3 名 ${roomInfo.weight}`;
  $('lobbyCoins').textContent = meta.coins;
  const isOwner = roomInfo.ownerId === myId;
  const tbody = $('lobbyPlayers');
  tbody.innerHTML = '';
  for (const p of roomInfo.players) {
    const tr = document.createElement('tr');
    const tags = [];
    if (p.isOwner) tags.push('<span class="tag owner">房主</span>');
    if (p.id === myId) tags.push('<span class="tag">你</span>');
    tr.innerHTML = `<td>${escapeHtml(p.name)}</td><td>${escapeHtml(appOptionLabel(p.app) === p.app && p.app === 'random' ? '每局隨機' : appOptionLabel(p.app))}</td><td>${tags.join('')}</td>`;
    tbody.appendChild(tr);
  }
  const me = roomInfo.players.find(p => p.id === myId);
  fillAppSelect($('lobbyAppList'), me ? me.app : 'random');
  $('spectatorCheck').checked = roomInfo.spectatorOn;
  $('spectatorCheck').disabled = !isOwner;
  $('startBtn').classList.toggle('hidden', !isOwner);
  $('startBtn').disabled = roomInfo.players.length < 1;
  $('startBtn').textContent = roomInfo.players.length === 1 ? '開始對局（單人測試）' : `開始對局（${roomInfo.players.length} 人）`;
  $('lobbyCoins').textContent = meta.coins;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// 選取由 fillAppSelect 內的卡片點擊處理
$('spectatorCheck').addEventListener('change', (e) => send({ t: 'spectatorSetting', on: e.target.checked }));
$('startBtn').addEventListener('click', () => {
  send({ t: 'start' });
  try { const p = canvas.requestPointerLock?.(); if (p && p.catch) p.catch(() => {}); } catch { /* 忽略 */ }
});
$('leaveRoomBtn').addEventListener('click', () => {
  send({ t: 'leaveRoom' });
  gameElapsed = 0;
  setBgmPhase(false);
  roomInfo = null;
  $('lobby').classList.add('hidden');
  showMapStep();
});

// ============================================================
// 彈窗
// ============================================================
function openDialog(msg) {
  playSfx('open', 0.5);
  $('dialogTitle').textContent = msg.title || '任務 NPC';
  $('dialogText').textContent = msg.text || '';
  closeAllModalsExcept($('dialogModal'));
  $('dialogModal').classList.remove('hidden');
  document.exitPointerLock?.();
}
$('closeDialogBtn').addEventListener('click', closeModals);

function onShop(msg) {
  playSfx('open', 0.5);
  shopNpcId = msg.npcId;
  $('shopCoins').textContent = msg.coins;
  closeAllModalsExcept($('shopModal'));
  $('shopModal').classList.remove('hidden');
  document.exitPointerLock?.();
  renderShop();
}
function renderShop() {
  const wrap = $('shopItems');
  wrap.innerHTML = '';
  for (const item of SH.ITEM_LIST) {
    const row = document.createElement('div');
    row.className = 'shop-item';
    row.innerHTML = `<div class="name">${item.name}</div><div class="desc">${item.desc}</div><div class="coin">${item.price}</div>`;
    const btn = document.createElement('button');
    btn.className = 'small';
    btn.textContent = '購買';
    btn.addEventListener('click', () => send({ t: 'buy', itemId: item.id, npcId: shopNpcId }));
    row.appendChild(btn);
    wrap.appendChild(row);
  }
}
$('closeShopBtn').addEventListener('click', closeModals);

function showClue(app) {
  playSfx('open', 0.5);
  drawAppearanceCard($('clueFront'), app, false);
  drawAppearanceCard($('clueBack'), app, true);
  closeAllModalsExcept($('clueModal'));
  $('clueModal').classList.remove('hidden');
  document.exitPointerLock?.();
}
$('closeClueBtn').addEventListener('click', closeModals);

function closeAllModalsExcept(keep) {
  for (const id of ['drawModal', 'shopModal', 'dialogModal', 'clueModal']) {
    if ($(id) !== keep) $(id).classList.add('hidden');
  }
}
function closeModals() {
  if ($('dialogModal').classList.contains('hidden') === false ||
      $('shopModal').classList.contains('hidden') === false ||
      $('clueModal').classList.contains('hidden') === false) {
    $('dialogModal').classList.add('hidden');
    $('shopModal').classList.add('hidden');
    $('clueModal').classList.add('hidden');
    relockPointer();
  }
}
// 關閉面板後自動重新鎖定滑鼠，不必再點一次畫面
function relockPointer() {
  if (!inGame || !self || anyModalOpen()) return;
  if (document.pointerLockElement === canvas) return;
  try {
    const p = canvas.requestPointerLock?.();
    if (p && p.catch) p.catch(() => {});
  } catch { /* 忽略，玩家可點畫面重新鎖定 */ }
}
function anyModalOpen() {
  return ['menu', 'drawModal', 'lobby', 'shopModal', 'dialogModal', 'clueModal', 'endModal']
    .some(id => !$(id).classList.contains('hidden'));
}

function onGameEnd(msg) {
  endOpen = true;
  inGame = false;
  gameElapsed = 0;
  setBgmPhase(false);
  self = null;
  document.exitPointerLock?.();
  $('hud').classList.add('hidden');
  closeModals();
  const weight = msg.weight;
  $('endSub').textContent = `結果：${msg.reason === 'hiders' ? '躲藏者勝利（時間到仍有存活）' : '殺手勝利（全部躲藏者被抓）'}`;
  const tbody = $('endTable');
  tbody.innerHTML = '';
  for (const r of msg.results) {
    const tr = document.createElement('tr');
    if (r.id === myId) tr.className = 'me';
    const role = r.role === 'killer' ? '殺手' : '躲藏者';
    tr.innerHTML = `<td>${role}</td><td>${escapeHtml(r.name)}${r.id === myId ? '（你）' : ''}</td><td>${r.kills}</td><td class="coin">+${r.reward}</td>`;
    tbody.appendChild(tr);
  }
  if (msg.results.length === 0) tbody.innerHTML = '<tr><td colspan="4">沒有結算資料</td></tr>';
  $('endModal').classList.remove('hidden');
}
$('closeEndBtn').addEventListener('click', () => {
  $('endModal').classList.add('hidden');
  endOpen = false;
  inGame = false;
  disposeWorld();
  $('hud').classList.add('hidden');
  if (roomInfo && roomInfo.state === 'lobby') {
    $('menu').classList.add('hidden');
    $('lobby').classList.remove('hidden');
    renderLobby();
  } else {
    showMapStep();
  }
  $('hud').classList.add('hidden');
});

function showHudOnly() {
  $('menu').classList.add('hidden');
  $('lobby').classList.add('hidden');
  $('endModal').classList.add('hidden');
  $('hud').classList.remove('hidden');
}

function toast(text, kind = 'info') {
  const d = document.createElement('div');
  d.className = 'toast ' + (kind === 'warn' ? 'warn' : kind === 'error' ? 'error' : '');
  d.textContent = text;
  $('toasts').appendChild(d);
  setTimeout(() => d.remove(), 3300);
}

// ============================================================
// 3D：初始化
// ============================================================
function initRenderer() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 400);
  camera.rotation.order = 'YXZ';
  window.addEventListener('resize', () => {
    if (!renderer) return;
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  });
}

function disposeGroup(g) {
  if (!g) return;
  g.traverse(o => {
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    if (o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m.userData.shared) continue;
        if (m.map && !m.map.userData.shared) m.map.dispose();
        m.dispose();
      }
    }
  });
}

// ============================================================
// 外部模型（Kenney Mini Characters、KayKit Medieval Hexagon Pack）
// ============================================================
const gltfLoader = new GLTFLoader();
const gltfCache = new Map();   // url -> Promise<gltf>
const gltfLoaded = new Map();  // url -> 已載入的 gltf
function getGltf(url) { return gltfLoaded.get(url) || null; }
function cloneMat(mat) {
  const m = mat.clone();
  m.userData.shared = false; // 這份材質屬於單一角色，可安全釋放
  return m;
}
function loadGLTF(url) {
  if (!gltfCache.has(url)) {
    gltfCache.set(url, gltfLoader.loadAsync(url).then(g => {
      g.scene.traverse(o => {
        if (!o.isMesh) return;
        if (o.geometry) o.geometry.userData.shared = true;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          m.userData.shared = true;
          if (m.map) m.map.userData.shared = true;
        }
      });
      gltfLoaded.set(url, g);
      return g;
    }));
  }
  return gltfCache.get(url);
}

const CHAR_SCALE = 2.45;
// 常見外貌只用一般角色（13 個，循環使用）；時裝用特殊角色（8 個不同剪影）
const COMMON_CHARS = [
  'character-male-a', 'character-male-b', 'character-male-c', 'character-male-d', 'character-male-e', 'character-male-f', 'character-male-g',
  'character-female-a', 'character-female-b', 'character-female-c', 'character-female-d', 'character-female-e', 'character-female-f',
];
const OUTFIT_CHARS = {
  o1: 'character-raider', o2: 'character-knight', o3: 'character-robot', o4: 'character-female-c',
  o5: 'character-alien', o6: 'character-soldier', o7: 'character-zombie', o8: 'character-worker',
};
function charModelName(app) {
  if (app.type === 'outfit') return OUTFIT_CHARS[app.id] || 'character-knight';
  const idx = SH.COMMON_APPEARANCES.findIndex(a => a.id === app.id);
  return COMMON_CHARS[(idx >= 0 ? idx : 0) % COMMON_CHARS.length];
}
const charUrl = (name) => `/assets/characters/${name}.glb`;
const MAP_MODELS = {
  suburban: ['building_type_b', 'building_type_d', 'building_type_f', 'building_type_n', 'building_type_s', 'building_type_t', 'fence_1x4', 'fence_1x3', 'planter'],
  car: ['sedan', 'taxi', 'delivery', 'van', 'police', 'suv', 'hatchback_sports', 'truck', 'race', 'suv_luxury', 'sedan_sports', 'cone'],
  commercial: ['building_a', 'building_b', 'building_c', 'building_d', 'building_e', 'building_f', 'building_g', 'building_h', 'building_i', 'building_j', 'building_k', 'building_l', 'building_m', 'building_n', 'building_skyscraper_a', 'building_skyscraper_b', 'building_skyscraper_c', 'building_skyscraper_d', 'building_skyscraper_e', 'detail_parasol_a', 'detail_parasol_b'],
  castle: ['wall', 'siege_catapult', 'siege_trebuchet', 'siege_ballista', 'siege_tower', 'flag_banner_long', 'flag_wide', 'flag_pennant', 'tree_large', 'tree_small', 'rocks_large', 'rocks_small', 'ground_hills'],
  defense: ['tower_square_build_d', 'tower_square_build_e', 'tower_round_build_d', 'tower_round_build_f', 'weapon_turret', 'weapon_ballista', 'weapon_cannon', 'weapon_catapult', 'detail_crystal_large', 'detail_crystal', 'detail_rocks_large', 'detail_rocks', 'detail_tree', 'tile_tree'],
};
const MAP_PATHS = {};
for (const [pack, names] of Object.entries(MAP_MODELS)) {
  for (const n of names) MAP_PATHS[n] = `${pack}/${n.replace(/_/g, '-')}`;
}
const mapUrl = (name) => `/assets/map/${MAP_PATHS[name]}.glb`;

let mapTemplates = new Map();
function buildMapTemplates(names) {
  mapTemplates = new Map();
  for (const name of names) {
    const gltf = getGltf(mapUrl(name));
    if (!gltf) continue;
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const size = box.getSize(new THREE.Vector3());
    gltf.scene.updateMatrixWorld(true);
    mapTemplates.set(name, { scene: gltf.scene, w: size.x, h: size.y, d: size.z, minY: box.min.y, cx: (box.min.x + box.max.x) / 2, cz: (box.min.z + box.max.z) / 2 });
    gltf.scene.traverse(o => { if (o.isMesh) o.frustumCulled = true; });
  }
}
function hash01(x, z) {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}
function placeBoxModel(g, name, b) {
  const t = mapTemplates.get(name);
  if (!t || t.w <= 0 || t.d <= 0 || t.h <= 0) return false;
  let mw = t.w, md = t.d, rotY = 0;
  if (b.rot !== undefined) {
    rotY = b.rot;
    if (Math.abs(Math.sin(rotY)) > 0.7) { mw = t.d; md = t.w; }
  } else if ((b.w >= b.d) !== (mw >= md)) {
    rotY = Math.PI / 2; const sw = mw; mw = md; md = sw;
  }
  const s = Math.min(b.w / mw, b.d / md, (b.h * 1.1) / t.h);
  const cos = Math.cos(rotY), sin = Math.sin(rotY);
  const c = t.scene.clone(true);
  c.position.set(b.x - (t.cx * cos + t.cz * sin) * s, -t.minY * s, b.z - (-t.cx * sin + t.cz * cos) * s);
  c.rotation.y = rotY + ((b.kind === 'tree' || b.kind === 'scenery') ? hash01(b.x, b.z) * Math.PI * 2 : 0);
  c.scale.setScalar(s);
  g.add(c);
  return true;
}
function placeWallBox(g, b, theme) {
  const name = b.model || (theme === 'expo' ? 'wall_straight' : 'fence_wood_straight');
  const t = mapTemplates.get(name);
  if (!t || t.h <= 0) return false;
  const longX = b.w >= b.d;
  const len = longX ? b.w : b.d, thick = longX ? b.d : b.w;
  const modelLongX = t.w >= t.d;
  const along = modelLongX ? t.w : t.d, across = modelLongX ? t.d : t.w;
  const tiles = Math.max(1, Math.round(len / (b.tile || (theme === 'expo' ? 4.0 : 3.0))));
  const tileLen = len / tiles;
  for (let i = 0; i < tiles; i++) {
    const off = -len / 2 + tileLen * (i + 0.5);
    const wrap = new THREE.Group();
    wrap.position.set(longX ? b.x + off : b.x, 0, longX ? b.z : b.z + off);
    wrap.rotation.y = longX === modelLongX ? 0 : Math.PI / 2;
    const c = t.scene.clone(true);
    const sAlong = (tileLen * 1.02) / along, sY = b.h / t.h, sAcross = Math.min(thick / across, 2.5);
    if (modelLongX) c.scale.set(sAlong, sY, sAcross); else c.scale.set(sAcross, sY, sAlong);
    c.position.y = -t.minY * sY;
    wrap.add(c);
    g.add(wrap);
  }
  return true;
}

function disposeWorld() {
  if (!scene) return;
  chars.clear();
  tracers = [];
  beacons.clear();
  mapGroup = charGroup = effectGroup = beaconGroup = null;
}

// 材料和幾何工具（地圖用，快取材質）
const matCache = new Map();
function lambert(color) {
  let m = matCache.get(color);
  if (!m) { m = new THREE.MeshLambertMaterial({ color }); matCache.set(color, m); }
  return m;
}
function addBox(group, w, h, d, x, y, z, color, mr) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mr || lambert(color));
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}
function addCyl(group, rt, rb, h, x, y, z, color, seg = 14, mr) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mr || lambert(color));
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}
function addSphere(group, r, x, y, z, color, sx = 1, sy = 1, sz = 1) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), lambert(color));
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  group.add(mesh);
  return mesh;
}

function makeTextSprite(text, bg, fg = '#ffffff', size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.font = `900 ${Math.floor(size * 0.72)}px sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = size * 0.09; g.strokeStyle = 'rgba(0,0,0,.85)';
  g.strokeText(text, size / 2, size / 2 + size * 0.04);
  g.fillStyle = fg;
  g.fillText(text, size / 2, size / 2 + size * 0.04);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  return sp;
}

function buildMapInto(mapData) {
  const g = mapGroup;
  const S = mapData.size;
  // 地面（比地圖大一圈，讓外圍造景有地面）
  const GS = S + 36;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(GS, GS), new THREE.MeshLambertMaterial({ color: mapData.ground }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  g.add(ground);
  // 廣場與道路（貼在地面上的薄面，依序微調高度避免重疊閃爍）
  (mapData.paths || []).forEach((p, i) => {
    const geo = p.r ? new THREE.CircleGeometry(p.r, 44) : new THREE.PlaneGeometry(p.w, p.d);
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: p.color }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(p.x, 0.012 + i * 0.006, p.z);
    g.add(mesh);
  });
  // 地面中央圓形起始區標記
  const ring = new THREE.Mesh(new THREE.RingGeometry(6.4, 6.8, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; g.add(ring);

  for (const b of mapData.boxes) {
    if (b.kind === 'gate') continue;
    const { x, z, w, d, h, color, kind } = b;
    if (kind === 'wall') {
      if (placeWallBox(g, b, mapData.theme)) continue;
      if (b.solid) addBox(g, w, h, d, x, h / 2, z, color);
      continue;
    }
    if (b.model && placeBoxModel(g, b.model, b)) continue;
    // 模型載入失敗的備援
    if (b.solid && kind !== 'tree') addBox(g, w, h, d, x, h / 2, z, color);
  }

}

// ============================================================
// 角色模型（Kenney Mini Characters：骨架 + 32 段動畫）
// ============================================================
function buildFallbackCharacter(app) {
  const g = new THREE.Group();
  const m = (c) => new THREE.MeshLambertMaterial({ color: c });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.7, 4, 10), m(app.top)); body.position.y = 1.05; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 12), m(app.skin)); head.position.y = 1.68; g.add(head);
  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.6, 0.4), m(app.bottom)); legs.position.y = 0.3; g.add(legs);
  return g;
}

function buildCharacter(app) {
  const g = new THREE.Group();
  const modelName = charModelName(app);
  const gltf = getGltf(charUrl(modelName));
  let model = null;
  const actions = {};
  let mixer = null;
  if (gltf) {
    model = cloneSkinned(gltf.scene);
    model.traverse(o => {
      if (o.isMesh) {
        o.material = Array.isArray(o.material) ? o.material.map(mat => cloneMat(mat)) : cloneMat(o.material);
      }
    });
    model.scale.setScalar(CHAR_SCALE);
    g.add(model);
    mixer = new THREE.AnimationMixer(model);
    for (const clip of gltf.animations) actions[clip.name] = mixer.clipAction(clip);
    if (actions.idle) actions.idle.play();
  } else {
    model = buildFallbackCharacter(app);
    g.add(model);
  }

  // 頭頂圖示（? 與 !）
  const qSprite = makeTextSprite('?', '#000', '#ffeb3b', 128);
  qSprite.scale.set(0.9, 0.9, 1);
  qSprite.position.set(0, 2.4, 0);
  qSprite.visible = false;
  g.add(qSprite);
    const bangSprite = makeTextSprite('!', '#000', '#ff5252', 128);
  bangSprite.scale.set(0.85, 0.85, 1);
  bangSprite.position.set(0, 2.4, 0);
  bangSprite.visible = false;
  g.add(bangSprite);
  const noteSprite = makeTextSprite('♪', '#000', '#ffd54f', 128);
  noteSprite.scale.set(0.9, 0.9, 1);
  noteSprite.position.set(0, 2.6, 0);
  noteSprite.visible = false;
  g.add(noteSprite);
  g.userData = { limbs: null, mixer, actions, qSprite, bangSprite, noteSprite, appId: app.id, model, animName: '' };
  return g;
}

function setCharOpacity(group, alpha) {
  group.traverse(o => {
    if (o.isMesh) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m.userData.baseOpacity === undefined) m.userData.baseOpacity = m.opacity;
        m.transparent = alpha < 1;
        m.opacity = alpha < 1 ? alpha : m.userData.baseOpacity;
        m.depthWrite = alpha >= 1;
      }
    }
  });
}

// ============================================================
// 開局 / 世界建立
// ============================================================
async function onStarted(msg) {
  initRenderer();
  endOpen = false;
  self = msg.self;
  gameMap = msg.map;
  gameDurationSec = msg.duration || Math.max(3, msg.players?.length || 3) * 60;
  gameElapsed = 0;
  setBgmPhase(false);
  local.x = self.x; local.z = self.z;
  local.yaw = self.ry + Math.PI;
  local.pitch = 0;
  prevHudCoins = self.coins || 0; prevInvisMs = 0; prevGameTime = 0; footAccum = 0;

  // 先載入這一局需要的模型（角色、商人、地圖物件）
  toast('載入模型中…', 'info');
  const appIds = new Set([...msg.players.map(p => p.app), ...msg.npcs.map(n => n.app)]);
  const urls = new Set([charUrl('weapon-shooter')]);
  for (const id of appIds) urls.add(charUrl(charModelName(SH.appearanceOf(id))));
  const modelNames = [...new Set(gameMap.boxes.filter(b => b.kind !== 'gate' && b.model).map(b => b.model))];
  for (const name of modelNames) urls.add(mapUrl(name));
  await Promise.all([...urls].map(u => loadGLTF(u).catch(err => {
    console.warn('模型載入失敗', u, err);
    toast('部分模型載入失敗，使用簡易模型', 'warn');
  })));
  if (endOpen || !self) return;
  buildMapTemplates(modelNames);

  // 建立場景
  scene = new THREE.Scene();
  scene.background = new THREE.Color(gameMap.sky);
  scene.fog = new THREE.Fog(gameMap.fog, 28, 68);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x4a5a6a, 1.15));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(24, 44, 16);
  scene.add(sun);

  mapGroup = new THREE.Group();
  charGroup = new THREE.Group();
  effectGroup = new THREE.Group();
  beaconGroup = new THREE.Group();
  scene.add(mapGroup, charGroup, effectGroup, beaconGroup);
  chars = new Map();
  tracers = [];
  beacons = new Map();
  buildMapInto(gameMap);
  // 第三人稱射擊線
  const aimGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  aimLine = new THREE.Line(aimGeo, new THREE.LineBasicMaterial({ color: '#ff5252', transparent: true, opacity: 0.9, depthTest: false }));
  aimLine.frustumCulled = false;
  aimLine.renderOrder = 10;
  aimLine.visible = false;
  scene.add(aimLine);
  scene.add(camera);

  // 第一人稱武器（Kenney weapon-shooter + 手臂）
  if (weaponGroup) { camera.remove(weaponGroup); }
  weaponGroup = new THREE.Group();
  const wgltf = getGltf(charUrl('weapon-shooter'));
  if (wgltf) {
    const gun = wgltf.scene.clone(true);
    gun.traverse(o => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(mat => cloneMat(mat)) : cloneMat(o.material); });
    gun.rotation.y = Math.PI;
    gun.scale.setScalar(1.25);
    gun.position.set(0.02, 0.0, 0.06);
    weaponGroup.add(gun);
  } else {
    const wmat = new THREE.MeshLambertMaterial({ color: '#455a64' });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.42), wmat);
    body.position.set(0.02, -0.02, -0.1); weaponGroup.add(body);
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, 0.24), new THREE.MeshLambertMaterial({ color: '#78909c' }));
    barrel.position.set(0.02, 0.0, -0.4); weaponGroup.add(barrel);
  }
  weaponGroup.position.set(0.42, -0.4, -1.05);
  weaponGroup.scale.setScalar(0.75);
  camera.add(weaponGroup);

  // 角色
  for (const p of msg.players) upsertPlayer(p);
  for (const n of msg.npcs) upsertNpc(n);

  inGame = true;
  showHudOnly();
  updateHudStatic();
  // 開局自動鎖定滑鼠到畫面中心並隱藏游標
  try { const p = canvas.requestPointerLock?.(); if (p && p.catch) p.catch(() => {}); } catch { /* 忽略 */ }
}

function upsertPlayer(p) {
  const key = 'p' + p.id;
  const app = SH.appearanceOf(p.app);
  let c = chars.get(key);
  if (c && c.appId !== app.id) { charGroup.remove(c.group); chars.delete(key); c = null; }
  if (!c) {
    const group = buildCharacter(app);
    charGroup.add(group);
    c = { key, id: p.id, kind: 'player', group, appId: app.id, x: p.x, z: p.z, tx: p.x, tz: p.z, ry: p.ry, try_: p.ry, alive: p.alive, inv: p.inv, isSelf: p.id === myId, npcKind: null, marker: '', flee: false, curSpeed: 0, lastX: p.x, lastZ: p.z, invisibleOwn: false, role: p.role, noteUntil: 0 };
    chars.set(key, c);
  }
  const prevAlive = c.alive;
  c.alive = p.alive; c.inv = p.inv; c.role = p.role;
  c.tx = p.x; c.tz = p.z; c.try_ = p.ry;
  if (p.note && !(c.noteUntil > performance.now())) c.noteUntil = performance.now() + 2000;
  if (!c.isSelf && prevAlive && !c.alive && !c.deathStart) {
    c.deathStart = performance.now();
    dyingChars.push({ c, group: c.group, start: performance.now(), fadeDur: 1200, remove: false });
    const g = c.group;
    const ud = g.userData;
    if (ud && ud.mixer && ud.actions && ud.actions.die) {
      const act = ud.actions.die;
      act.reset(); act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; act.play();
      c.animName = 'die';
    }
  }
  if (c.isSelf) { c.x = local.x; c.z = local.z; c.tx = local.x; c.tz = local.z; }
  return c;
}

function upsertNpc(n) {
  const key = 'n' + n.id;
  const app = SH.appearanceOf(n.app);
  let c = chars.get(key);
  if (!c) {
    const group = buildCharacter(app);
    charGroup.add(group);
    c = { key, id: n.id, kind: 'npc', group, appId: app.id, x: n.x, z: n.z, tx: n.x, tz: n.z, ry: n.ry, try_: n.ry, alive: true, inv: false, isSelf: false, npcKind: n.kind, marker: '', flee: false, leaving: false, curSpeed: 0, lastX: n.x, lastZ: n.z };
    chars.set(key, c);
  }
  c.tx = n.x; c.tz = n.z; c.try_ = n.ry;
  c.marker = n.marker; c.flee = n.flee; c.leaving = n.leaving;
  return c;
}

function removeChar(key) {
  const c = chars.get(key);
  if (!c) return;
  charGroup.remove(c.group);
  disposeGroup(c.group);
  chars.delete(key);
}

// ============================================================
// tick / 事件
// ============================================================
let lastTickTime = 0;
let alivePlayerCount = 0;
let prevHudCoins = 0, prevInvisMs = 0, prevGameTime = 0, footAccum = 0;

function onTick(msg) {
  if (!inGame) return;
  self = msg.self;
  lastTickTime = msg.time;
  alivePlayerCount = msg.players.filter(p => p.alive).length;

  const seenP = new Set(), seenN = new Set();
  for (const p of msg.players) {
    if (p.id === myId) {
      // 自己由本地預測控制
      upsertPlayer(p);
      continue;
    }
    seenP.add('p' + p.id);
    upsertPlayer(p);
  }
  for (const n of msg.npcs) {
    seenN.add('n' + n.id);
    upsertNpc(n);
  }
  for (const key of [...chars.keys()]) {
    const c = chars.get(key);
    if (key.startsWith('n') && !seenN.has(key)) {
      if (c && c.leaving) { removeChar(key); continue; }
      if (c && !c.dying) {
        c.dying = true;
        c.deathStart = performance.now();
        chars.delete(key);
        dyingChars.push({ c, group: c.group, start: performance.now(), fadeDur: 1300, remove: true });
        const g = c.group;
        const ud = g.userData;
        if (ud && ud.mixer && ud.actions && ud.actions.die) {
          const act = ud.actions.die;
          act.reset(); act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; act.play();
          c.animName = 'die';
        }
      }
      continue;
    }
    if (key.startsWith('p') && !seenP.has(key) && !chars.get(key)?.isSelf) removeChar(key);
  }

  updateHudDynamic(msg);
  updateBeacons();
}

function onShot(msg) {
  if (!inGame || !effectGroup) return;
  const from = new THREE.Vector3(...msg.from), to = new THREE.Vector3(...msg.to);
  const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
  const mat = new THREE.LineBasicMaterial({ color: '#ffe082', transparent: true, opacity: 0.9 });
  const line = new THREE.Line(geo, mat);
  effectGroup.add(line);
  tracers.push({ line, born: performance.now() });
}

function onHitFeedback(msg) {
  playSfx(msg.kill ? 'kill' : 'hit', 0.8);
  const ch = $('crosshair');
  ch.classList.add('hit');
  setTimeout(() => ch.classList.remove('hit'), msg.kill ? 300 : 150);
}

function onKill(msg) {
  const feed = $('killfeed');
  const d = document.createElement('div');
  d.className = 'k';
  const k = msg.killerId === myId ? `${msg.killerName}（你）` : msg.killerName;
  const v = msg.victimId === myId ? `${msg.victimName}（你被擊殺）` : msg.victimName;
  d.textContent = `💀 ${k} 擊殺了 ${v}`;
  feed.prepend(d);
  while (feed.children.length > 5) feed.lastChild.remove();
  setTimeout(() => d.remove(), 7000);
  if (msg.victimId === myId) {
    playSfx('death', 0.8);
    document.exitPointerLock?.();
    toast('你被擊殺了 — 現在是旁觀模式', 'warn');
  }
}

function updateHudStatic() {
  $('hud').classList.remove('hidden');
}

function updateHudDynamic(msg) {
  const s = self;
  if (!s) return;
  $('hudAmmo').textContent = s.role === 'killer' ? '∞' : '—';
  $('hudCoins').textContent = s.coins;
  $('hudAlive').textContent = alivePlayerCount;
  const roleEl = $('hudRole');
  if (roleEl) roleEl.textContent = s.role === 'killer' ? '殺手' : '躲藏者';
  if (s.coins > prevHudCoins) playSfx('coin', 0.45);
  prevHudCoins = s.coins;
  if (s.invisMs > 0 && prevInvisMs <= 0) playSfx('invis', 0.6);
  prevInvisMs = s.invisMs;
  if (msg.time >= 360 && prevGameTime < 360) playSfx('countdown', 0.6);
  prevGameTime = msg.time;
  gameElapsed = msg.time;
  setBgmPhase(msg.time >= 360);
  const remain = Math.max(0, gameDurationSec - msg.time);
  const rt = Math.floor(remain);
  const rmm = String(Math.floor(rt / 60)).padStart(2, '0'), rss = String(rt % 60).padStart(2, '0');
  $('hudTimer').textContent = `${rmm}:${rss}`;
  $('hudSub').textContent = `躲藏者存活即獲勝 ・ 殺手需找出全部躲藏者`;
  const tc = s.tauntCooldownMs || 0;
  const tauntEl = $('hudTaunt');
  if (tauntEl) tauntEl.textContent = s.role === 'hider' ? (tc > 0 ? `${Math.ceil(tc / 1000)}s` : '就緒 (Q)') : '—';
  $('spectatorBanner').classList.remove('hidden');
  $('spectatorBanner').textContent = s.role === 'killer' ? '你是殺手：找出並擊殺躲藏者' : '你是躲藏者：活到時間結束';
  if (s.gunCooldownMs > 0) {
    $('invisBanner').textContent = `槍冷卻中 ${Math.ceil(s.gunCooldownMs / 1000)} 秒（射錯 NPC）`;
    $('invisBanner').classList.remove('hidden');
  } else $('invisBanner').classList.add('hidden');
  // 結束單人測試按鈕
  const owner = roomInfo && roomInfo.ownerId === myId;
  $('soloEndBtn').classList.toggle('hidden', !(owner && alivePlayerCount <= 1 && s.alive && alivePlayerCount >= 1 && isSoloGame()));
  // 任務面板
  const qb = $('questBox');
  if (s.quests.length > 0 || s.completed > 0) {
    qb.classList.remove('hidden');
    const list = $('questList');
    list.innerHTML = '';
    for (const q of s.quests) {
      const d = document.createElement('div');
      d.className = 'q';
      let extra = '';
      if (q.type === 'station' && q.state === 'go') extra = `（已站 ${q.stand.toFixed(1)} / 5 秒）`;
      d.innerHTML = `<b>任務 #${q.npcId}</b>：${escapeHtml(q.text)}${extra}`;
      list.appendChild(d);
    }
    $('questCount').textContent = `本局已完成 ${s.completed} / ${SH.MAX_QUESTS}`;
  } else {
    qb.classList.add('hidden');
  }
}

let soloFlagCache = null;
function isSoloGame() {
  if (soloFlagCache === null) soloFlagCache = true;
  return true;
}
$('soloEndBtn').addEventListener('click', () => send({ t: 'endSolo' }));

function updateBeacons() {
  if (!self || !beaconGroup) return;
  const active = new Set();
  for (const q of self.quests) {
    if (q.state === 'go' && q.target) {
      active.add(q.npcId);
      let tm = beacons.get(q.npcId);
      if (!tm) {
        tm = new THREE.Group();
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.14, 8, 28), new THREE.MeshBasicMaterial({ color: '#ffd54f' }));
        ring.rotation.x = Math.PI / 2; ring.position.y = 0.15; tm.add(ring);
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 7, 20, 1, true), new THREE.MeshBasicMaterial({ color: '#ffe082', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
        beam.position.y = 3.5; tm.add(beam);
        tm.position.set(q.target.x, 0, q.target.z);
        beaconGroup.add(tm);
        beacons.set(q.npcId, tm);
      }
    }
  }
  for (const [id, tm] of beacons) {
    if (!active.has(id)) { beaconGroup.remove(tm); disposeGroup(tm); beacons.delete(id); }
  }
}

// ============================================================
// 操作
// ============================================================

canvas.addEventListener('click', () => {
  if (inGame && self && !anyModalOpen()) {
    if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.();
  }
});
document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
  if (!pointerLocked) { for (const k of Object.keys(keys)) keys[k] = false; }
});
document.addEventListener('mousemove', (e) => {
  if (!pointerLocked || !inGame || !self) return;
  const sens = 0.0023;
  local.yaw -= e.movementX * sens;
  if (!local.thirdPerson) {
    local.pitch -= e.movementY * sens;
    local.pitch = Math.max(-1.45, Math.min(1.45, local.pitch));
  } else {
    local.pitch = 0;
  }
});
canvas.addEventListener('mousedown', (e) => {
  if (e.button === 0 && pointerLocked) tryShoot();
});
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    if (!$('dialogModal').classList.contains('hidden') || !$('shopModal').classList.contains('hidden') || !$('clueModal').classList.contains('hidden')) {
      closeModals();
    }
    return;
  }
  if (anyModalOpen() || !inGame) return;
  keys[e.code] = true;
  if (e.code === 'KeyE') { doInteract(); e.preventDefault(); }
  if (e.code === 'KeyV') { local.thirdPerson = !local.thirdPerson; }
  if (e.code === 'KeyQ') { send({ t: 'taunt' }); }
  if (e.code === 'Space') e.preventDefault();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

function tryShoot() {
  if (!inGame || !self || !self.alive || anyModalOpen()) return;
  if (self.role !== 'killer') { toast('只有殺手可以開槍', 'warn'); return; }
  const now = performance.now();
  if (now < lastShotAt + 280) return;
  if (self.gunCooldownMs > 0) { toast('槍冷卻中', 'warn'); return; }
  lastShotAt = now;
  playSfx('shoot', 0.6);
  let dir;
  if (local.thirdPerson && self.alive) {
    // 第三人稱：水平射擊正前方
    dir = new THREE.Vector3(-Math.sin(local.yaw), 0, -Math.cos(local.yaw));
  } else {
    camera.updateMatrixWorld();
    dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
  }
  send({ t: 'shoot', dx: dir.x, dy: dir.y, dz: dir.z });
}

function doInteract() {
  if (!inGame || !self || !self.alive) return;
  let best = null, bd = 3.6;
  for (const c of chars.values()) {
    if (c.kind !== 'npc') continue;
    if (c.npcKind !== 'quest' && c.npcKind !== 'merchant') continue;
    const d = Math.hypot(c.x - local.x, c.z - local.z);
    if (d < bd) { bd = d; best = c; }
  }
  if (best) {
    send({ t: 'interact', npcId: best.id });
  } else {
    toast('附近沒有可互動的 NPC', 'info');
  }
}

// ============================================================
// 每幀更新
// ============================================================
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - clockLast) / 1000 || 0.016);
  clockLast = now;

  if (!renderer || !scene || !camera || !inGame || !self) {
    if (renderer) renderer.render(scene || new THREE.Scene(), camera);
    return;
  }

  // --- 本地移動 ---
  const alive = self.alive;
  let mf = 0, mr = 0;
  if (pointerLocked) {
    if (keys['KeyW'] || keys['ArrowUp']) mf += 1;
    if (keys['KeyS'] || keys['ArrowDown']) mf -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) mr += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) mr -= 1;
  }
  const running = (keys['ShiftLeft'] || keys['ShiftRight']);
  const speed = alive ? (running ? 7.6 : 4.4) : 6.0;
  const fwdX = -Math.sin(local.yaw), fwdZ = -Math.cos(local.yaw);
  const rightX = Math.cos(local.yaw), rightZ = -Math.sin(local.yaw);
  let mvx = fwdX * mf + rightX * mr, mvz = fwdZ * mf + rightZ * mr;
  const mlen = Math.hypot(mvx, mvz);
  let localSpeed = 0;
  if (mlen > 0) {
    mvx /= mlen; mvz /= mlen;
    const nx = local.x + mvx * speed * dt, nz = local.z + mvz * speed * dt;
    if (!SH.collide(nx, local.z, 0.45, gameMap)) local.x = nx;
    if (!SH.collide(local.x, nz, 0.45, gameMap)) local.z = nz;
    localSpeed = speed;
    selfYawForFacing = Math.atan2(mvx, mvz);
  } else if (alive) {
    selfYawForFacing = local.yaw + Math.PI;
  } else {
    selfYawForFacing = local.yaw + Math.PI;
  }
  if (now - lastMoveSent > 70 && (Math.abs(local.x - lastSentX) > 0.01 || Math.abs(local.z - lastSentZ) > 0.01 || Math.abs(selfYawForFacing - lastSentRy) > 0.05)) {
    send({ t: 'move', x: local.x, z: local.z, ry: selfYawForFacing });
    lastMoveSent = now; lastSentX = local.x; lastSentZ = local.z; lastSentRy = selfYawForFacing;
  }
  // 腳步聲
  if (localSpeed > 0 && alive) {
    footAccum += localSpeed * dt;
    if (footAccum > (running ? 2.6 : 2.0)) {
      footAccum = 0;
      playSfx(gameMap && gameMap.theme === 'expo' ? 'footstep_concrete' : 'footstep_grass', 0.35);
    }
  } else {
    footAccum = 0;
  }

  // --- 相機 ---
  const third = local.thirdPerson && alive;
  if (third) {
    const fwdX = -Math.sin(local.yaw), fwdZ = -Math.cos(local.yaw);
    // 相機固定在玩家正後方，不隨俯仰或移動偏移
    camera.position.set(local.x - fwdX * 3.6, 2.35, local.z - fwdZ * 3.6);
    camera.rotation.set(0, local.yaw, 0);
    camera.rotation.order = 'YXZ';
    // 第三人稱不顯示紅線，改用紅色十字準星（CSS #crosshair.third）
    if (aimLine) aimLine.visible = false;
  } else {
    camera.position.set(local.x, alive ? 1.6 : 1.6 + 1.2, local.z);
    camera.rotation.set(local.pitch, local.yaw, 0);
    camera.rotation.order = 'YXZ';
    if (aimLine) aimLine.visible = false;
  }
  if (weaponGroup) weaponGroup.visible = !third && alive;
  if (weaponGroup && !third && alive) {
    const moving = !!(keys.w || keys.a || keys.s || keys.d || keys.W || keys.A || keys.S || keys.D);
    const t = performance.now() * 0.001;
    const rate = moving ? 9 : 2.2;
    const amp = moving ? 0.018 : 0.006;
    const rotAmp = moving ? 0.025 : 0.008;
    weaponGroup.position.x = 0.42 + Math.sin(t * rate * 0.7) * (amp * 0.5);
    weaponGroup.position.y = -0.4 + Math.sin(t * rate) * amp;
    weaponGroup.rotation.z = Math.sin(t * rate * 0.8) * rotAmp;
    weaponGroup.rotation.x = Math.sin(t * rate * 0.5) * (rotAmp * 0.6);
  }
  const crosshair = $('crosshair');
  crosshair.classList.toggle('third', !!third);
  crosshair.style.display = alive ? 'block' : 'none';

  // --- 角色更新 ---
  let promptText = '', promptNpc = null;
  const spectating = !alive;
  for (const c of chars.values()) {
    const g = c.group;
    let targetRy = c.try_;
    if (c.isSelf) {
      c.x = local.x; c.z = local.z;
      targetRy = selfYawForFacing;
      c.ry = targetRy;
      g.position.set(c.x, 0, c.z);
      g.rotation.y = c.ry; // 模型面向 +Z，轉成面向移動方向
      g.visible = local.thirdPerson && alive;
      // 隱形：第三人稱半透明
      const invisible = self.invisMs > 0;
      if (invisible !== c.invisibleOwn) {
        c.invisibleOwn = invisible;
        setCharOpacity(g, invisible ? 0.28 : 1);
        g.userData.qSprite.visible = false; g.userData.bangSprite.visible = false;
      }
      // 走路動畫
      updateCharAnimation(g, localSpeed, alive, now, dt, c);
      continue;
    }
    // 遠端角色插值
    const k = Math.min(1, dt * 11);
    c.x += (c.tx - c.x) * k;
    c.z += (c.tz - c.z) * k;
    let dr = targetRy - c.ry;
    while (dr > Math.PI) dr -= Math.PI * 2;
    while (dr < -Math.PI) dr += Math.PI * 2;
    c.ry += dr * k;
    g.position.set(c.x, 0, c.z);
    g.rotation.y = c.ry;

    const dist = Math.hypot(c.x - local.x, c.z - local.z);
    let vis = true;
    if (c.kind === 'player') {
      if (!c.alive && !(c.deathStart && performance.now() - c.deathStart < 1300)) vis = false;
      else if (c.inv) vis = false;
      else if (!spectating && dist > 44) vis = false;
      // 旁觀者：看得到所有存活玩家的位置（距離不限）
    } else {
      if (!spectating && dist > 44) vis = false;
      if (spectating && dist > 60) vis = false;
    }
    g.visible = vis;
    // 速度與擺動
    const moved = Math.hypot(c.x - c.lastX, c.z - c.lastZ) / Math.max(dt, 0.001);
    c.curSpeed += (moved - c.curSpeed) * Math.min(1, dt * 10);
    c.lastX = c.x; c.lastZ = c.z;
    updateCharAnimation(g, c.curSpeed, c.kind === 'npc' ? true : c.alive, now, dt, c);
    if (c.kind === 'npc') {
      if (c.flee && !c.fleePrev && dist < 14) playSfx('flee', 0.55);
      c.fleePrev = c.flee;
    }
    // 頭頂圖示
    const q = g.userData.qSprite, bang = g.userData.bangSprite;
    if (c.kind === 'npc') {
      q.visible = vis && c.marker === '?';
      bang.visible = false;
    } else { q.visible = false; bang.visible = false; }
    if (g.userData.noteSprite) g.userData.noteSprite.visible = c.kind === 'player' && vis && c.noteUntil && performance.now() < c.noteUntil;
    // 互動提示（僅任務/商人，靠最近）
    if (c.kind === 'npc' && alive && (c.npcKind === 'quest' || c.npcKind === 'merchant') && dist < 3.6) {
      if (!promptNpc || dist < promptNpc._d) {
        promptNpc = c; promptNpc._d = dist;
        promptText = c.npcKind === 'merchant' ? '按 E 打開商店' : '按 E 與任務 NPC 對談';
      }
    }
  }
  const ip = $('interactPrompt');
  if (promptText && pointerLocked) { ip.textContent = promptText; ip.classList.remove('hidden'); }
  else ip.classList.add('hidden');

  // --- 子彈軌跡淡出 ---
  for (let i = tracers.length - 1; i >= 0; i--) {
    const tr = tracers[i];
    const age = (now - tr.born) / 130;
    if (age >= 1) {
      effectGroup.remove(tr.line);
      tr.line.geometry.dispose(); tr.line.material.dispose();
      tracers.splice(i, 1);
    } else {
      tr.line.material.opacity = 0.9 * (1 - age);
    }
  }

  // --- 信標脈動 ---
  for (const tm of beacons.values()) {
    const s = 1 + Math.sin(now * 0.005) * 0.08;
    tm.scale.set(s, 1, s);
  }

  // 小地圖
  const mmCanvas = $('minimap');
  if (mmCanvas && gameMap) {
    const mctx = mmCanvas.getContext('2d');
    const S = gameMap.size;
    const sc = mmCanvas.width / S;
    mctx.clearRect(0, 0, mmCanvas.width, mmCanvas.height);
    mctx.fillStyle = '#1c2433'; mctx.fillRect(0, 0, mmCanvas.width, mmCanvas.height);
    mctx.fillStyle = 'rgba(180,190,210,0.45)';
    for (const b of gameMap.boxes) {
      if (!b.solid) continue;
      const x = (b.x - b.w / 2 + S / 2) * sc;
      const z = (b.z - b.d / 2 + S / 2) * sc;
      mctx.fillRect(x, z, Math.max(1, b.w * sc), Math.max(1, b.d * sc));
    }
    if (self && self.quests) {
      mctx.fillStyle = '#ffd54f';
      for (const q of self.quests) {
        if (q.target) {
          const tx = (q.target.x + S / 2) * sc;
          const tz = (q.target.z + S / 2) * sc;
          mctx.beginPath(); mctx.arc(tx, tz, 3, 0, Math.PI * 2); mctx.fill();
        }
      }
    }
    // 任務 NPC 位置
    mctx.fillStyle = '#ffeb3b';
    for (const c of chars.values()) {
      if (c.kind !== 'npc' || c.npcKind !== 'quest') continue;
      const qx = (c.x + S / 2) * sc;
      const qz = (c.z + S / 2) * sc;
      mctx.beginPath(); mctx.arc(qx, qz, 3, 0, Math.PI * 2); mctx.fill();
    }
    mctx.fillStyle = '#3b82f6';
    const sx = (local.x + S / 2) * sc;
    const sz = (local.z + S / 2) * sc;
    mctx.beginPath(); mctx.arc(sx, sz, 4, 0, Math.PI * 2); mctx.fill();
    mctx.strokeStyle = '#ffffff'; mctx.lineWidth = 1.5;
    mctx.beginPath(); mctx.arc(sx, sz, 4, 0, Math.PI * 2); mctx.stroke();
  }

  // --- 死亡角色淡出 ---
  for (let i = dyingChars.length - 1; i >= 0; i--) {
    const dc = dyingChars[i];
    const age = (performance.now() - dc.start) / dc.fadeDur;
    const g = dc.group;
    if (g.userData && g.userData.mixer) g.userData.mixer.update(dt);
    const alpha = Math.max(0, 1 - age);
    setCharOpacity(g, alpha < 1 ? alpha : 1);
    // keep visible
    g.visible = true;
    if (age >= 1) {
      if (dc.remove) {
        if (g.parent) g.parent.remove(g);
        disposeGroup(g);
      } else {
        setCharOpacity(g, 1);
        g.visible = false;
      }
      if (dc.c) dc.c.deathStart = null;
      dyingChars.splice(i, 1);
    }
  }

  // --- 輕量分離，避免角色穿模（視覺層）---
  const visChars = [...chars.values()].filter(c => c.group.visible);
  for (const c of visChars) {
    let px = 0, pz = 0;
    for (const o of visChars) {
      if (o === c) continue;
      const dx = c.group.position.x - o.group.position.x;
      const dz = c.group.position.z - o.group.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 0 && d < 1.05) {
        const push = (1.05 - d) * 0.22;
        px += (dx / d) * push;
        pz += (dz / d) * push;
      }
    }
    c.group.position.x += px;
    c.group.position.z += pz;
  }

  // --- 聊天機制：兩個玩家面對面 ---
  if (performance.now() - lastChatCheck > 1200) {
    lastChatCheck = performance.now();
    const alivePlayers = [...chars.values()].filter(c => c.kind === 'player' && c.alive && c.group.visible);
    for (let i = 0; i < alivePlayers.length; i++) {
      for (let j = i + 1; j < alivePlayers.length; j++) {
        const a = alivePlayers[i], b = alivePlayers[j];
        const ax = a.group.position.x, az = a.group.position.z;
        const bx = b.group.position.x, bz = b.group.position.z;
        const d = Math.hypot(ax - bx, az - bz);
        if (d > 3.2 || d < 0.5) continue;
        const aFwd = { x: Math.sin(a.group.rotation.y), z: Math.cos(a.group.rotation.y) };
        const bFwd = { x: Math.sin(b.group.rotation.y), z: Math.cos(b.group.rotation.y) };
        const toB = { x: (bx - ax) / d, z: (bz - az) / d };
        const toA = { x: (ax - bx) / d, z: (az - bz) / d };
        const dotA = aFwd.x * toB.x + aFwd.z * toB.z;
        const dotB = bFwd.x * toA.x + bFwd.z * toA.z;
        if (dotA > 0.75 && dotB > 0.75) {
          const hasBubble = (g) => chatBubbles.some(cb => cb.group === g && cb.expiry > performance.now());
          if (hasBubble(a.group) || hasBubble(b.group)) continue;
          if (Math.random() > 0.45) continue;
          const expiry = performance.now() + 2600;
          for (const c of [a, b]) {
            const sprite = makeTextSprite('💬', '#ffffff', '#222', 64);
            sprite.scale.set(0.55, 0.55, 1);
            sprite.position.set(0, 2.6, 0);
            c.group.add(sprite);
            chatBubbles.push({ sprite, group: c.group, expiry });
          }
        }
      }
    }
  }
  for (let i = chatBubbles.length - 1; i >= 0; i--) {
    const cb = chatBubbles[i];
    if (performance.now() >= cb.expiry) {
      if (cb.sprite.parent) cb.sprite.parent.remove(cb.sprite);
      chatBubbles.splice(i, 1);
    }
  }

  renderer.render(scene, camera);
}

// 射擊線用：對地圖物件做射線檢測，回傳最近牆面距離
function rayMapDist(o, d, maxT) {
  let best = maxT;
  for (const b of gameMap.boxes) {
    if (!b.solid) continue;
    const min = [b.x - b.w / 2, 0, b.z - b.d / 2];
    const max = [b.x + b.w / 2, b.h, b.z + b.d / 2];
    let tmin = 0, tmax = best, ok = true;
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

function updateCharAnimation(g, speed, alive, now, dt, c) {
  const ud = g.userData;
  if (ud.mixer) ud.mixer.update(dt);
  const actions = ud.actions || {};
  let want = 'idle';
  if (!alive) want = 'die';
  else if (speed > 5.4) want = 'sprint';
  else if (speed > 0.6) want = 'walk';
  if (c.animName === want) return;
  const prev = actions[c.animName];
  const next = actions[want] || actions.idle;
  if (!next) return;
  c.animName = want;
  next.reset();
  if (want === 'die') { next.setLoop(THREE.LoopOnce, 1); next.clampWhenFinished = true; }
  next.play();
  if (prev && prev !== next) next.crossFadeFrom(prev, 0.18, false);
}

// ============================================================
// 2D 外貌卡（線索卡、正面與背面）
// ============================================================
function darken(hex, f) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return '#' + c.getHexString();
}

function drawAppearanceCard(canvas, app, back) {
  const g = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  g.clearRect(0, 0, W, H);
  g.save();
  g.fillStyle = '#fffdf5'; g.fillRect(0, 0, W, H);
  const cx = W / 2;
  const R = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  const C = (x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  const E = (x, y, rx, ry, color) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); };

  // 時裝附加（後面）
  if (app.extra === 'cape') { R(cx - 40, 82, 80, 118, app.top); R(cx - 34, 150, 68, 50, darken(app.top, 0.8)); }
  if (app.extra === 'wings') {
    E(cx - 52, 118, 30, 44, '#ffd6e8'); E(cx + 52, 118, 30, 44, '#ffd6e8');
    E(cx - 48, 130, 20, 32, '#ffffff'); E(cx + 48, 130, 20, 32, '#ffffff');
  }
  if (app.extra === 'halo') { g.strokeStyle = '#ffb300'; g.lineWidth = 7; g.beginPath(); g.ellipse(cx, 30, 26, 8, 0, 0, Math.PI * 2); g.stroke(); }

  // 腿與鞋
  R(cx - 20, 146, 17, 66, app.bottom);
  R(cx + 3, 146, 17, 66, app.bottom);
  R(cx - 23, 208, 22, 13, app.shoes);
  R(cx + 1, 208, 22, 13, app.shoes);
  // 軀幹
  R(cx - 27, 86, 54, 64, app.top);
  R(cx - 27, 144, 54, 7, app.shoes);
  // 手臂
  R(cx - 40, 90, 13, 56, app.top);
  R(cx + 27, 90, 13, 56, app.top);
  R(cx - 40, 142, 13, 13, app.skin);
  R(cx + 27, 142, 13, 13, app.skin);
  // 頭
  C(cx, 56, 23, app.skin);
  R(cx - 6, 76, 12, 12, app.skin);

  // 頭髮
  const hc = app.hairColor;
  if (!back) {
    g.fillStyle = hc;
    g.beginPath(); g.arc(cx, 52, 24, Math.PI, 0); g.fill();
    if (app.hairStyle === 2) C(cx, 26, 10, hc);
    if (app.hairStyle === 3) { R(cx - 18, 22, 10, 16, hc); R(cx + 8, 20, 10, 18, hc); R(cx - 5, 18, 10, 14, hc); }
    if (app.hairStyle === 1) { R(cx - 26, 50, 9, 46, hc); R(cx + 17, 50, 9, 46, hc); }
  } else {
    C(cx, 54, 24, hc);
    if (app.hairStyle === 1) R(cx - 23, 54, 46, 66, hc);
    else if (app.hairStyle === 2) C(cx, 28, 10, hc);
    else if (app.hairStyle === 3) { R(cx - 18, 22, 10, 16, hc); R(cx + 8, 20, 10, 18, hc); R(cx - 5, 18, 10, 14, hc); }
  }

  // 配件
  if (app.acc === 1) { // 帽
    R(cx - 23, 28, 46, 15, '#c0392b');
    if (!back) R(cx - 4, 41, 34, 7, '#c0392b');
  } else if (app.acc === 2 && !back) {
    R(cx - 20, 52, 40, 8, '#111111');
    R(cx - 18, 52, 15, 10, '#455a64'); R(cx + 3, 52, 15, 10, '#455a64');
  } else if (app.acc === 3) {
    g.fillStyle = '#2980b9'; g.beginPath(); g.arc(cx, 50, 25, Math.PI, 0); g.fill();
    C(cx, 22, 7, '#ecf0f1');
  } else if (app.acc === 4) {
    R(cx - 23, 44, 46, 7, '#e84393');
  }

  // 正面五官
  if (!back) {
    C(cx - 8, 58, 2.6, '#222'); C(cx + 8, 58, 2.6, '#222');
    g.strokeStyle = '#9e5b4a'; g.lineWidth = 2;
    g.beginPath(); g.arc(cx, 63, 6, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
  }

  // 時裝附加（前面）
  if (app.extra === 'robot') {
    R(cx - 20, 50, 40, 11, '#111111');
    R(cx - 23, 86, 46, 30, '#b2bec3'); R(cx - 10, 118, 20, 14, '#fdcb6e');
    R(cx - 2, 18, 4, 12, '#636e72'); C(cx, 17, 4, '#ff5252');
  }
  if (app.extra === 'bighat') {
    E(cx, 34, 44, 8, '#2d3436'); R(cx - 24, 4, 48, 30, '#2d3436'); R(cx - 24, 26, 48, 6, '#e17055');
  }
  if (app.extra === 'crown') {
    R(cx - 18, 22, 36, 12, '#ffd700');
    for (let i = -2; i <= 2; i++) { R(cx - 3 + i * 8 - 4, 13, 6, 10, '#ffd700'); }
  }
  if (app.extra === 'scarf') {
    R(cx - 20, 80, 40, 9, '#e74c3c');
    R(cx - 24, 82, 16, 56, '#e74c3c');
  }
  if (app.extra === 'backpack') {
    if (back) {
      R(cx - 23, 92, 46, 52, '#8b5a2b'); R(cx - 14, 120, 28, 18, '#6d4c41'); R(cx - 18, 78, 36, 16, '#a1887f');
    } else {
      R(cx - 22, 88, 6, 54, '#5d4037'); R(cx + 16, 88, 6, 54, '#5d4037');
    }
  }
  g.restore();
}

// ============================================================
// 3D 模型預覽（抽獎結果 / 角色選單）
// ============================================================
let previewRenderer = null, previewScene = null, previewCamera = null;
function renderModelPreview(canvas, app) {
  if (!app) { drawRandomPreview(canvas); return; }
  // 先畫 2D 當底，3D 載入後再覆蓋
  drawAppearanceCard(canvas, app, false);
  try {
    const name = charModelName(app);
    const url = charUrl(name);
    const doRender = () => {
      const gltf = getGltf(url);
      if (!gltf) return;
      if (!previewRenderer) {
        previewRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
        previewRenderer.setPixelRatio(1);
        previewScene = new THREE.Scene();
        previewScene.background = new THREE.Color(0xf5f0e1);
        previewCamera = new THREE.PerspectiveCamera(35, 1, 0.1, 20);
        previewCamera.position.set(0, 0.95, 3.3);
        previewCamera.lookAt(0, 0.85, 0);
        previewScene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.2));
        const d = new THREE.DirectionalLight(0xffffff, 1.3); d.position.set(2, 4, 3); previewScene.add(d);
      }
      previewRenderer.setSize(canvas.width, canvas.height, false);
      previewCamera.aspect = canvas.width / canvas.height;
      previewCamera.updateProjectionMatrix();
      const old = previewScene.getObjectByName('previewModel');
      if (old) { previewScene.remove(old); disposeGroup(old); }
      const model = cloneSkinned(gltf.scene);
      model.name = 'previewModel';
      model.traverse(o => { if (o.isMesh) { o.material = Array.isArray(o.material) ? o.material.map(m => cloneMat(m)) : cloneMat(o.material); } });
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3(); box.getSize(size);
      const scale = 1.75 / Math.max(size.y, 0.001);
      model.scale.setScalar(scale);
      box.setFromObject(model);
      const center = new THREE.Vector3(); box.getCenter(center);
      model.position.x -= center.x;
      model.position.y -= box.min.y;
      model.position.z -= center.z;
      model.rotation.y = Math.PI * 0.18;
      previewScene.add(model);
      const mixer = new THREE.AnimationMixer(model);
      const idle = gltf.animations.find(a => a.name === 'idle') || gltf.animations[0];
      if (idle) { const act = mixer.clipAction(idle); act.play(); mixer.update(0.05); }
      previewRenderer.render(previewScene, previewCamera);
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(previewRenderer.domElement, 0, 0, canvas.width, canvas.height);
    };
    if (getGltf(url)) doRender();
    else loadGLTF(url).then(doRender).catch(() => { /* 保留 2D 底圖 */ });
  } catch {
    /* 保留 2D 底圖 */
  }
}

// ============================================================
// 測試用除錯介面（不影響遊戲）
// ============================================================
window.__hns = {
  local,
  self: () => self,
  teleport(x, z) { local.x = x; local.z = z; },
  setLook(yaw, pitch) { local.yaw = yaw; local.pitch = pitch; },
  npcs() { return [...chars.values()].filter(c => c.kind === 'npc').map(c => ({ id: c.id, x: c.x, z: c.z, npcKind: c.npcKind, marker: c.marker })); },
  previewClue(id) { showClue(SH.appearanceOf(id)); },
};

// ============================================================
// 啟動
// ============================================================
requestAnimationFrame(frame);
if (savedName) $('nameInput').value = savedName;
refreshMapCards();
connect();
