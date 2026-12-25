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
let beacons = new Map();    // npcId -> mesh
let weaponGroup = null;
let aimLine = null;
let selfYawForFacing = 0;
let clockLast = performance.now();

const savedName = localStorage.getItem('hns_name') || '';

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
    if (savedName) { $('nameInput').value = savedName; doHello(); }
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

let metaLoaded = false;
function onMeta(msg) {
  if (metaLoaded && msg.coins > meta.coins) playSfx('coin', 0.5);
  metaLoaded = true;
  meta = { coins: msg.coins, owned: msg.owned, defaultApp: msg.defaultApp };
  $('menuCoins').textContent = meta.coins;
  $('lobbyCoins').textContent = meta.coins;
  $('drawCoins').textContent = meta.coins;
  $('helloStatus').textContent = '已報名：' + ($('nameInput').value.trim() || '');
  refreshOwnedUI();
  refreshMapCards();
  $('drawBtn').disabled = meta.coins < SH.DRAW_COST;
}

function appOptionLabel(id) {
  const a = SH.APPEARANCES[id];
  if (!a) return id;
  return a.type === 'outfit' ? `【${a.tier}】時裝：${a.name}` : a.name;
}

function fillAppSelect(sel, current) {
  sel.innerHTML = '';
  const r = document.createElement('option');
  r.value = 'random'; r.textContent = '每局隨機常見外貌';
  sel.appendChild(r);
  // 時裝先列，再列常見外貌
  const owned = [...meta.owned].sort((a, b) => {
    const ta = SH.APPEARANCES[a]?.type === 'outfit' ? 0 : 1;
    const tb = SH.APPEARANCES[b]?.type === 'outfit' ? 0 : 1;
    return ta - tb || a.localeCompare(b);
  });
  for (const id of owned) {
    if (!SH.APPEARANCES[id]) continue;
    const o = document.createElement('option');
    o.value = id; o.textContent = appOptionLabel(id);
    sel.appendChild(o);
  }
  sel.value = current && (current === 'random' || meta.owned.includes(current)) ? current : 'random';
}

function refreshOwnedUI() {
  const def = meta.defaultApp || 'random';
  fillAppSelect($('defaultAppSelect'), def);
  const lobbySel = $('lobbyAppSelect');
  const lobbyCurrent = roomInfo ? (roomInfo.players.find(p => p.id === myId)?.app) : def;
  fillAppSelect(lobbySel, lobbyCurrent);
  const ownedList = meta.owned.length
    ? meta.owned.map(id => appOptionLabel(id)).join('、')
    : '（尚未擁有任何外貌或時裝）';
  $('ownedList').textContent = ownedList;
}

const MAP_ICONS = { stalls: '🛒', fair: '🎪', expo: '🏛️' };
const MAP_THEME_NAME = { stalls: '戶外攤販', fair: '園遊會', expo: '室內博覽會' };
const MAP_BG = {
  stalls: 'linear-gradient(135deg,#7cb342,#aed581)',
  fair: 'linear-gradient(135deg,#ff8a65,#ffd54f)',
  expo: 'linear-gradient(135deg,#546e7a,#90a4ae)',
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
$('defaultAppSelect').addEventListener('change', (e) => send({ t: 'setDefault', id: e.target.value }));

function onDrawResult(msg) {
  playSfx('draw', 0.8);
  const p = msg.prize;
  $('drawResult').innerHTML = `
    <div class="tier tier-${msg.tier}">${msg.tier}</div>
    <div>${p.name}</div>
    <div class="sub" style="margin:4px 0 0">${msg.duplicate ? `重複獎品 → 轉換 ${msg.refund} 場外金幣` : '新獎品！已加入收藏'}</div>`;
  $('drawCoins').textContent = msg.coins;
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
  fillAppSelect($('lobbyAppSelect'), me ? me.app : 'random');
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

$('lobbyAppSelect').addEventListener('change', (e) => send({ t: 'chooseAppearance', id: e.target.value }));
$('spectatorCheck').addEventListener('change', (e) => send({ t: 'spectatorSetting', on: e.target.checked }));
$('startBtn').addEventListener('click', () => send({ t: 'start' }));
$('leaveRoomBtn').addEventListener('click', () => {
  send({ t: 'leaveRoom' });
  gameElapsed = 0;
  setBgmPhase(false);
  roomInfo = null;
  $('lobby').classList.add('hidden');
  $('menu').classList.remove('hidden');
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
  }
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
  $('endSub').textContent = `地圖權重 ${weight} ・ 第 1 名 ${weight * 3} ・ 第 2 名 ${weight * 2} ・ 第 3 名 ${weight}（入場費已於開局時扣除）`;
  const tbody = $('endTable');
  tbody.innerHTML = '';
  const rankNames = ['', '第 1 名 🏆', '第 2 名', '第 3 名'];
  for (const r of msg.results) {
    const tr = document.createElement('tr');
    if (r.id === myId) tr.className = 'me';
    tr.innerHTML = `<td>${rankNames[r.rank] || '第 ' + r.rank + ' 名'}</td><td>${escapeHtml(r.name)}${r.id === myId ? '（你）' : ''}</td><td>${r.kills}</td><td class="coin">+${r.reward}</td>`;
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
    $('menu').classList.remove('hidden');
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
  const idx = SH.COMMON_APPEARANCES.indexOf(app);
  return COMMON_CHARS[(idx >= 0 ? idx : 0) % COMMON_CHARS.length];
}
const charUrl = (name) => `/assets/characters/${name}.glb`;
const MAP_PATHS = {
  building_market_red: 'buildings/red/building_market_red', building_market_blue: 'buildings/blue/building_market_blue',
  building_market_green: 'buildings/green/building_market_green', building_market_yellow: 'buildings/yellow/building_market_yellow',
  building_tavern_red: 'buildings/red/building_tavern_red', building_tavern_blue: 'buildings/blue/building_tavern_blue',
  building_tavern_green: 'buildings/green/building_tavern_green', building_tavern_yellow: 'buildings/yellow/building_tavern_yellow',
  building_home_A_red: 'buildings/red/building_home_A_red', building_home_A_blue: 'buildings/blue/building_home_A_blue',
  building_home_B_red: 'buildings/red/building_home_B_red', building_home_B_blue: 'buildings/blue/building_home_B_blue',
  building_home_A_green: 'buildings/green/building_home_A_green', building_home_A_yellow: 'buildings/yellow/building_home_A_yellow',
  building_blacksmith_red: 'buildings/red/building_blacksmith_red', building_church_red: 'buildings/red/building_church_red',
  wall_straight: 'buildings/neutral/wall_straight', fence_wood_straight: 'buildings/neutral/fence_wood_straight',
  fence_stone_straight: 'buildings/neutral/fence_stone_straight',
  tent: 'decoration/props/tent', barrel: 'decoration/props/barrel', crate_A_big: 'decoration/props/crate_A_big',
  crate_long_A: 'decoration/props/crate_long_A', resource_lumber: 'decoration/props/resource_lumber',
  resource_stone: 'decoration/props/resource_stone', flag_red: 'decoration/props/flag_red', flag_blue: 'decoration/props/flag_blue',
  flag_green: 'decoration/props/flag_green', flag_yellow: 'decoration/props/flag_yellow', sack: 'decoration/props/sack',
  wheelbarrow: 'decoration/props/wheelbarrow', pallet: 'decoration/props/pallet',
  tree_single_A: 'decoration/nature/tree_single_A', tree_single_B: 'decoration/nature/tree_single_B',
  trees_A_medium: 'decoration/nature/trees_A_medium', rock_single_A: 'decoration/nature/rock_single_A', rock_single_B: 'decoration/nature/rock_single_B',
};
const mapUrl = (name) => `/assets/map/${MAP_PATHS[name]}.gltf`;

const MARKET_MODELS = ['building_market_red', 'building_market_green', 'building_market_blue', 'building_market_yellow'];
const TAVERN_MODELS = ['building_tavern_red', 'building_tavern_blue', 'building_tavern_green', 'building_tavern_yellow'];
const BOOTH_MODELS = ['building_market_red', 'building_market_green', 'building_market_blue', 'building_market_yellow',
  'building_home_A_red', 'building_home_A_blue', 'building_home_B_red', 'building_home_B_blue', 'building_blacksmith_red', 'building_church_red'];
const KIND_MODELS = {
  stalls: { stall: MARKET_MODELS, tree: ['tree_single_A', 'tree_single_B'], bench: ['crate_long_A'], bin: ['barrel'], booth: BOOTH_MODELS.slice(4) },
  fair: { stall: MARKET_MODELS, tent: TAVERN_MODELS, booth: MARKET_MODELS, tree: ['tree_single_A', 'tree_single_B'], bench: ['crate_long_A'], bin: ['barrel'] },
  expo: { booth: BOOTH_MODELS, tree: ['tree_single_A'], bench: ['crate_long_A'], bin: ['barrel'], stall: MARKET_MODELS },
};
const MAP_USAGE = {
  stalls: ['fence_wood_straight', ...MARKET_MODELS, 'building_home_A_red', 'building_home_A_blue', 'building_home_B_red', 'building_home_B_blue', 'tree_single_A', 'tree_single_B', 'crate_long_A', 'barrel', 'flag_red', 'flag_blue'],
  fair: ['fence_wood_straight', ...MARKET_MODELS, ...TAVERN_MODELS, 'tree_single_A', 'tree_single_B', 'crate_long_A', 'barrel', 'flag_red', 'flag_yellow', 'flag_blue'],
  expo: ['wall_straight', ...BOOTH_MODELS, 'crate_long_A', 'barrel', 'flag_red', 'flag_blue'],
};
let mapTemplates = new Map();
function buildMapTemplates(theme) {
  mapTemplates = new Map();
  for (const name of MAP_USAGE[theme] || []) {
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
  if ((b.w >= b.d) !== (mw >= md)) { rotY = Math.PI / 2; const sw = mw; mw = md; md = sw; }
  let s = Math.min(b.w / mw, b.d / md) * 1.15;
  s = Math.min(s, (b.h * 1.2) / t.h);
  if (b.kind === 'tree') s = (b.h * 0.98) / t.h;
  const c = t.scene.clone(true);
  c.position.set(b.x - (rotY ? t.cz : t.cx) * s, -t.minY * s, b.z - (rotY ? -t.cx : t.cz) * s);
  c.rotation.y = rotY + (b.kind === 'tree' ? hash01(b.x, b.z) * Math.PI * 2 : 0);
  c.scale.setScalar(s);
  g.add(c);
  return true;
}
function placeWallBox(g, b, theme) {
  const name = theme === 'expo' ? 'wall_straight' : 'fence_wood_straight';
  const t = mapTemplates.get(name);
  if (!t || t.h <= 0) return false;
  const longX = b.w >= b.d;
  const len = longX ? b.w : b.d, thick = longX ? b.d : b.w;
  const modelLongX = t.w >= t.d;
  const along = modelLongX ? t.w : t.d, across = modelLongX ? t.d : t.w;
  const tiles = Math.max(1, Math.round(len / (theme === 'expo' ? 4.0 : 3.0)));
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
  // 地面
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(S, S), new THREE.MeshLambertMaterial({ color: mapData.ground }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  g.add(ground);
  // 地面中央圓形起始區標記
  const ring = new THREE.Mesh(new THREE.RingGeometry(6.4, 6.8, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; g.add(ring);

  for (const b of mapData.boxes) {
    if (b.kind === 'gate' || !b.solid) continue;
    const { x, z, w, d, h, color, kind } = b;
    if (kind === 'wall') {
      if (placeWallBox(g, b, mapData.theme)) continue;
      addBox(g, w, h, d, x, h / 2, z, color);
    } else if (kind !== 'lamp' && kind !== 'pillar' && kind !== 'display') {
      const names = KIND_MODELS[mapData.theme]?.[kind];
      if (names && names.length) {
        const name = names[Math.floor(hash01(x, z) * names.length) % names.length];
        if (placeBoxModel(g, name, b)) continue;
      }
    }
    if (kind === 'stall') {
      const c = new THREE.Color(color);
      addBox(g, w, 1.05, d, x, 0.525, z, '#' + c.clone().multiplyScalar(0.72).getHexString());
      addBox(g, w + 0.5, 0.16, d + 0.5, x, h, z, color);
      const off = 0.25;
      addBox(g, 0.12, h, 0.12, x - w / 2 + off, h / 2, z - d / 2 + off, '#5d4037');
      addBox(g, 0.12, h, 0.12, x + w / 2 - off, h / 2, z - d / 2 + off, '#5d4037');
      addBox(g, 0.12, h, 0.12, x - w / 2 + off, h / 2, z + d / 2 - off, '#5d4037');
      addBox(g, 0.12, h, 0.12, x + w / 2 - off, h / 2, z + d / 2 - off, '#5d4037');
    } else if (kind === 'tent') {
      const c = new THREE.Color(color);
      addBox(g, w * 0.8, 2.2, d * 0.8, x, 1.1, z, '#' + c.clone().lerp(new THREE.Color('#ffffff'), 0.45).getHexString());
      const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.78, 1.4, 4), lambert(color));
      roof.position.set(x, 2.9, z); roof.rotation.y = Math.PI / 4; g.add(roof);
      addCyl(g, 0.04, 0.04, 0.5, x, 3.8, z, '#757575', 6);
    } else if (kind === 'booth') {
      addBox(g, w, h, d, x, h / 2, z, color);
      addBox(g, w + 0.12, 0.28, d + 0.12, x, h + 0.1, z, '#ffffff');
      addBox(g, w * 0.5, 0.9, 0.06, x, 1.55, z + d / 2 + 0.02, '#263238');
    } else if (kind === 'display') {
      addBox(g, w, h, d, x, h / 2, z, color);
      addBox(g, w * 0.82, 0.9, d * 0.72, x, h + 0.45, z, '#b3e5fc');
    } else if (kind === 'tree') {
      addCyl(g, 0.18, 0.24, 1.9, x, 0.95, z, '#6d4c41', 10);
      addSphere(g, 1.25, x, 2.8, z, '#43a047');
      addSphere(g, 0.9, x + 0.35, 3.5, z + 0.1, '#66bb6a');
    } else if (kind === 'lamp') {
      addCyl(g, 0.06, 0.09, 4.2, x, 2.1, z, '#37474f', 8);
      const bulbMat = new THREE.MeshLambertMaterial({ color: '#fff59d', emissive: '#ffd54f', emissiveIntensity: 0.8 });
      addSphere(g, 0.22, x, 4.35, z, '#fff59d', 1, 1, 1).material = bulbMat;
    } else if (kind === 'bench') {
      addBox(g, w, 0.14, d, x, 0.5, z, '#8d6e63');
      addBox(g, 0.14, 0.5, 0.14, x - w / 2 + 0.15, 0.25, z - d / 2 + 0.12, '#5d4037');
      addBox(g, 0.14, 0.5, 0.14, x + w / 2 - 0.15, 0.25, z - d / 2 + 0.12, '#5d4037');
      addBox(g, w, 0.5, 0.1, x, 0.85, z - d / 2 + 0.05, '#795548');
    } else if (kind === 'bin') {
      addCyl(g, 0.42, 0.36, 1.1, x, 0.55, z, '#607d8b', 12);
      addCyl(g, 0.46, 0.46, 0.1, x, 1.14, z, '#455a64', 12);
    } else if (kind === 'pillar') {
      addBox(g, w, h, d, x, h / 2, z, color);
    }
  }

  // 出口拱門與標示
  for (const e of mapData.exits) {
    const alongZ = Math.abs(e.x) > Math.abs(e.z) ? true : false; // 有沒有在東西邊？
    const horizontal = Math.abs(e.z) > S / 2 - 1; // 北側出口 -> 門沿 x 方向
    const postA = horizontal ? [e.x - 10, e.z] : [e.x, e.z - 10];
    const postB = horizontal ? [e.x + 10, e.z] : [e.x, e.z + 10];
    addCyl(g, 0.22, 0.22, 5, postA[0], 2.5, postA[1], '#ffb300', 10);
    addCyl(g, 0.22, 0.22, 5, postB[0], 2.5, postB[1], '#ffb300', 10);
    if (horizontal) addBox(g, 20.5, 0.6, 0.6, e.x, 5.2, e.z, '#ffb300');
    else addBox(g, 0.6, 0.6, 20.5, e.x, 5.2, e.z, '#ffb300');
    const sign = makeTextSprite('出口 ' + e.name, '#000', '#ffd54f', 128);
    sign.scale.set(4.2, 1.4, 1);
    sign.position.set(e.x + (e.x > 0 ? -1.5 : 0), 6.4, e.z + (e.z < 0 ? 1.5 : 0));
    g.add(sign);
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

  g.userData = { limbs: null, mixer, actions, qSprite, bangSprite, appId: app.id, model, animName: '' };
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
  gameElapsed = 0;
  setBgmPhase(false);
  local.x = self.x; local.z = self.z;
  local.yaw = self.ry + Math.PI;
  local.pitch = 0;
  prevHudCoins = self.coins || 0; prevInvisMs = 0; prevGameTime = 0; footAccum = 0;

  // 先載入這一局需要的模型（角色、商人、地圖物件）
  toast('載入模型中…', 'info');
  const theme = gameMap.theme;
  const appIds = new Set([...msg.players.map(p => p.app), ...msg.npcs.map(n => n.app)]);
  const urls = new Set([charUrl('weapon-shooter')]);
  for (const id of appIds) urls.add(charUrl(charModelName(SH.appearanceOf(id))));
  for (const name of MAP_USAGE[theme] || []) urls.add(mapUrl(name));
  await Promise.all([...urls].map(u => loadGLTF(u).catch(err => {
    console.warn('模型載入失敗', u, err);
    toast('部分模型載入失敗，使用簡易模型', 'warn');
  })));
  if (endOpen || !self) return;
  buildMapTemplates(theme);

  // 建立場景
  scene = new THREE.Scene();
  scene.background = new THREE.Color(gameMap.sky);
  scene.fog = new THREE.Fog(gameMap.fog, 34, 80);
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
  const hand = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.14), new THREE.MeshLambertMaterial({ color: '#f2c9a0' }));
  hand.position.set(0.02, -0.14, 0.16); weaponGroup.add(hand);
  const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.32), new THREE.MeshLambertMaterial({ color: '#3498db' }));
  sleeve.position.set(0.04, -0.19, 0.36); weaponGroup.add(sleeve);
  weaponGroup.position.set(0.42, -0.4, -1.05);
  weaponGroup.scale.setScalar(0.75);
  camera.add(weaponGroup);

  // 角色
  for (const p of msg.players) upsertPlayer(p);
  for (const n of msg.npcs) upsertNpc(n);

  inGame = true;
  showHudOnly();
  updateHudStatic();
}

function upsertPlayer(p) {
  const key = 'p' + p.id;
  const app = SH.appearanceOf(p.app);
  let c = chars.get(key);
  if (c && c.appId !== app.id) { charGroup.remove(c.group); chars.delete(key); c = null; }
  if (!c) {
    const group = buildCharacter(app);
    charGroup.add(group);
    c = { key, id: p.id, kind: 'player', group, appId: app.id, x: p.x, z: p.z, tx: p.x, tz: p.z, ry: p.ry, try_: p.ry, alive: p.alive, inv: p.inv, isSelf: p.id === myId, npcKind: null, marker: '', flee: false, curSpeed: 0, lastX: p.x, lastZ: p.z, invisibleOwn: false };
    chars.set(key, c);
  }
  c.alive = p.alive; c.inv = p.inv;
  c.tx = p.x; c.tz = p.z; c.try_ = p.ry;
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
    c = { key, id: n.id, kind: 'npc', group, appId: app.id, x: n.x, z: n.z, tx: n.x, tz: n.z, ry: n.ry, try_: n.ry, alive: true, inv: false, isSelf: false, npcKind: n.kind, marker: '', flee: false, curSpeed: 0, lastX: n.x, lastZ: n.z };
    chars.set(key, c);
  }
  c.tx = n.x; c.tz = n.z; c.try_ = n.ry;
  c.marker = n.marker; c.flee = n.flee;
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
    if (key.startsWith('n') && !seenN.has(key)) removeChar(key);
    if (key.startsWith('p') && !seenP.has(key) && !chars.get(key).isSelf) removeChar(key);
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
  $('hudAmmo').textContent = s.ammo;
  $('hudCoins').textContent = s.coins;
  $('hudAlive').textContent = alivePlayerCount;
  if (s.coins > prevHudCoins) playSfx('coin', 0.45);
  prevHudCoins = s.coins;
  if (s.invisMs > 0 && prevInvisMs <= 0) playSfx('invis', 0.6);
  prevInvisMs = s.invisMs;
  if (msg.time >= 360 && prevGameTime < 360) playSfx('countdown', 0.6);
  prevGameTime = msg.time;
  gameElapsed = msg.time;
  setBgmPhase(msg.time >= 360);
  const t = Math.max(0, Math.floor(msg.time));
  const mm = String(Math.floor(t / 60)).padStart(2, '0'), ss = String(t % 60).padStart(2, '0');
  $('hudTimer').textContent = `${mm}:${ss}`;
  if (t < 360) {
    const left = 360 - t;
    $('hudSub').textContent = `距離 NPC 開始離場：${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
  } else {
    $('hudSub').textContent = 'NPC 陸續離場中 ・ 僵局規則：0 發子彈每 30 秒 +1';
  }
  $('spectatorBanner').classList.toggle('hidden', s.alive);
  $('invisBanner').classList.toggle('hidden', !(s.invisMs > 0));
  if (s.invisMs > 0) $('invisBanner').textContent = `隱形中 ${(s.invisMs / 1000).toFixed(1)} 秒 — 不能開槍`;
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
const canvas = $('game');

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
  local.pitch -= e.movementY * sens;
  local.pitch = Math.max(-1.45, Math.min(1.45, local.pitch));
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
  if (e.code === 'Space') e.preventDefault();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

function tryShoot() {
  if (!inGame || !self || !self.alive || anyModalOpen()) return;
  const now = performance.now();
  if (now < lastShotAt + 280) return;
  if (self.invisMs > 0) { toast('隱形中不能開槍', 'warn'); return; }
  if (self.ammo <= 0) { toast('沒有子彈了', 'warn'); return; }
  lastShotAt = now;
  playSfx('shoot', 0.6);
  camera.updateMatrixWorld();
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
  send({ t: 'shoot', dx: dir.x, dy: dir.y, dz: dir.z });
  self.ammo--;
  $('hudAmmo').textContent = self.ammo;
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
    const lookDir = new THREE.Vector3(-Math.sin(local.yaw) * Math.cos(local.pitch), Math.sin(local.pitch), -Math.cos(local.yaw) * Math.cos(local.pitch));
    // 正後方較高處，角色會位於準星正下方
    const origin = new THREE.Vector3(local.x, 2.35, local.z);
    camera.position.copy(origin).addScaledVector(lookDir, -3.6);
    if (camera.position.y < 0.4) camera.position.y = 0.4;
    camera.rotation.set(local.pitch, local.yaw, 0);
    camera.rotation.order = 'YXZ';
    // 第三人稱準星改為射擊線：由角色胸前沿瞄準方向延伸到牆或 40 單位
    if (aimLine) {
      const start = new THREE.Vector3(local.x, 1.45, local.z).addScaledVector(lookDir, 0.7);
      const dist = rayMapDist(start, lookDir, 40);
      const end = start.clone().addScaledVector(lookDir, dist);
      const attr = aimLine.geometry.attributes.position;
      attr.setXYZ(0, start.x, start.y, start.z);
      attr.setXYZ(1, end.x, end.y, end.z);
      attr.needsUpdate = true;
      aimLine.visible = true;
    }
  } else {
    camera.position.set(local.x, alive ? 1.6 : 1.6 + 1.2, local.z);
    camera.rotation.set(local.pitch, local.yaw, 0);
    camera.rotation.order = 'YXZ';
    if (aimLine) aimLine.visible = false;
  }
  if (weaponGroup) weaponGroup.visible = !third && alive;
  $('crosshair').style.display = alive && !third ? 'block' : 'none';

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
      if (!c.alive) vis = false;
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
      q.visible = vis && c.marker === '?' && !c.flee;
      bang.visible = vis && c.flee;
    } else { q.visible = false; bang.visible = false; }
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
