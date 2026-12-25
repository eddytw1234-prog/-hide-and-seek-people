// 共用資料：伺服器與用戶端都會載入

function skinList() { return ['#f2c9a0', '#e0ac7e', '#c68a5a', '#8d5a3b', '#6b4226', '#f7d7bd']; }

const SK = skinList();
const TOPS = ['#e74c3c', '#3498db', '#2ecc71', '#f1c40f', '#9b59b6', '#e67e22', '#1abc9c', '#ecf0f1', '#34495e', '#e84393', '#00b894', '#6c5ce7'];
const BOTTOMS = ['#2c3e50', '#34495e', '#495a6b', '#7f8c8d', '#2d3436', '#c0392b', '#4b6584', '#1e272e'];
const SHOES = ['#2d3436', '#ffffff', '#e17055', '#0984e3', '#b2bec3', '#6d4c41'];
const HAIRC = ['#1e1e1e', '#4a2c1d', '#8b5a2b', '#d4a017', '#c0392b', '#7f8fa6', '#ffffff', '#5f27cd'];

export const COMMON_APPEARANCES = [];
let ci = 0;
for (let i = 0; i < 20; i++) {
  COMMON_APPEARANCES.push({
    id: 'c' + (i + 1),
    type: 'common',
    name: '常見外貌 ' + (i + 1),
    skin: SK[i % SK.length],
    hairColor: HAIRC[i % HAIRC.length],
    hairStyle: i % 4,                       // 0 短髮 1 長髮 2 丸子頭 3 刺蝟頭
    acc: [0, 0, 1, 2, 0, 3, 4, 0, 2, 1, 0, 4, 0, 2, 3, 0, 1, 0, 4, 0][i], // 0 無 1 帽 2 眼鏡 3 毛帽 4 髮帶
    top: TOPS[i % TOPS.length],
    bottom: BOTTOMS[i % BOTTOMS.length],
    shoes: SHOES[i % SHOES.length],
  });
}

export const OUTFITS = [
  { id: 'o1', type: 'outfit', tier: 'SSR', name: '星焰披風', skin: '#f7d7bd', hairColor: '#ffd700', hairStyle: 3, acc: 0, top: '#d63031', bottom: '#2d3436', shoes: '#ffd700', extra: 'cape' },
  { id: 'o2', type: 'outfit', tier: 'SSR', name: '天使光環', skin: '#f7d7bd', hairColor: '#f5f6fa', hairStyle: 1, acc: 4, top: '#f5f6fa', bottom: '#dcdde1', shoes: '#ffffff', extra: 'halo' },
  { id: 'o3', type: 'outfit', tier: 'SSR', name: '機甲套裝', skin: '#b2bec3', hairColor: '#636e72', hairStyle: 0, acc: 0, top: '#00cec9', bottom: '#2d3436', shoes: '#fdcb6e', extra: 'robot' },
  { id: 'o4', type: 'outfit', tier: 'SR', name: '彩翼禮服', skin: '#f2c9a0', hairColor: '#e84393', hairStyle: 1, acc: 2, top: '#fd79a8', bottom: '#6c5ce7', shoes: '#ffffff', extra: 'wings' },
  { id: 'o5', type: 'outfit', tier: 'SR', name: '魔術高帽', skin: '#f2c9a0', hairColor: '#1e1e1e', hairStyle: 0, acc: 0, top: '#2d3436', bottom: '#2d3436', shoes: '#e17055', extra: 'bighat' },
  { id: 'o6', type: 'outfit', tier: 'SR', name: '王者皇冠', skin: '#f7d7bd', hairColor: '#d4a017', hairStyle: 2, acc: 0, top: '#6c5ce7', bottom: '#e84393', shoes: '#ffd700', extra: 'crown' },
  { id: 'o7', type: 'outfit', tier: 'SR', name: '長圍巾', skin: '#e0ac7e', hairColor: '#4a2c1d', hairStyle: 0, acc: 0, top: '#0984e3', bottom: '#2c3e50', shoes: '#b2bec3', extra: 'scarf' },
  { id: 'o8', type: 'outfit', tier: 'SR', name: '探險背包', skin: '#c68a5a', hairColor: '#1e1e1e', hairStyle: 3, acc: 1, top: '#2ecc71', bottom: '#8b5a2b', shoes: '#6d4c41', extra: 'backpack' },
];

export const APPEARANCES = {};
for (const a of [...COMMON_APPEARANCES, ...OUTFITS]) APPEARANCES[a.id] = a;
export function appearanceOf(id) { return APPEARANCES[id] || COMMON_APPEARANCES[0]; }

export const ITEMS = {
  bullet:   { id: 'bullet',   name: '子彈 ×1',   price: 10, desc: '多一發子彈' },
  clue:     { id: 'clue',     name: '線索卡',     price: 20, desc: '顯示一名隨機存活玩家的外貌（正面與背面）' },
  armor:    { id: 'armor',    name: '防彈衣',     price: 20, desc: '多擋 1 次子彈（他人看不到）' },
  invis:    { id: 'invis',    name: '隱形卡',     price: 20, desc: '隱形 3 秒，可移動與奔跑，不能開槍' },
  disguise: { id: 'disguise', name: '更換容貌卡', price: 10, desc: '隨機複製場上一個 NPC 的外貌' },
};
export const ITEM_LIST = Object.values(ITEMS);

export const DRAW_COST = 500;
export const DRAW_TABLE = [
  { tier: 'SSR', rate: 0.01 },
  { tier: 'SR',  rate: 0.09 },
  { tier: 'R',   rate: 0.30 },
  { tier: 'N',   rate: 0.60 },
];
export const DUPLICATE_COINS = { SSR: 1500, SR: 500, R: 200, N: 100 };
export const START_COINS = 600;
export const COINS_PER_QUEST = 10;
export const MAX_QUESTS = 6;

export const MAP_DEFS = {
  100:  { weight: 100,  name: '戶外攤販',     theme: 'stalls', size: 120 },
  500:  { weight: 500,  name: '園遊會',       theme: 'fair',   size: 140 },
  1000: { weight: 1000, name: '室內博覽會',   theme: 'expo',   size: 110 },
};

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PALETTES = {
  stalls: { ground: '#7cb342', sky: '#87ceeb', fog: '#c8e6f5', wall: '#a1887f', stall: ['#e74c3c', '#f39c12', '#2980b9', '#8e44ad', '#16a085', '#d35400'] },
  fair:   { ground: '#8bc34a', sky: '#a7d8f0', fog: '#d9ecf7', wall: '#d7ccc8', stall: ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#ff8fab', '#b388ff'] },
  expo:   { ground: '#b0bec5', sky: '#cfd8dc', fog: '#cfd8dc', wall: '#78909c', stall: ['#2980b9', '#ecf0f1', '#16a085', '#8e44ad', '#e67e22', '#34495e'] },
};

export function buildMap(weight) {
  const def = MAP_DEFS[weight] || MAP_DEFS[100];
  const S = def.size, H = S / 2;
  const r = rng(weight * 7919 + 17);
  const pal = PALETTES[def.theme];
  const boxes = [];
  const half = 10; // 每個出口的開口半寬

  // 出口：東側 (+x, z=0) 與北側 (z=-H, x=0)
  const exits = [
    { x: H, z: 0, name: '東出口' },
    { x: 0, z: -H, name: '北出口' },
  ];

  // 外圍圍欄 / 牆（在出口留開口）
  function edge(x1, z1, x2, z2, gapAt) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const ux = (x2 - x1) / len, uz = (z2 - z1) / len;
    const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2;
    const vertical = Math.abs(uz) > 0.5;
    function seg(a, b) {
      if (b - a < 1) return;
      const cx = x1 + ux * ((a + b) / 2), cz = z1 + uz * ((a + b) / 2);
      boxes.push({
        kind: 'wall', x: cx, z: cz,
        w: vertical ? 0.6 : (b - a), d: vertical ? (b - a) : 0.6,
        h: def.theme === 'expo' ? 4 : 1.4,
        color: pal.wall, solid: true,
      });
    }
    if (gapAt === undefined) { seg(0, len); return; }
    seg(0, gapAt - half); seg(gapAt + half, len);
  }
  // 南邊 z=H
  edge(-H, H, H, H);
  // 西邊 x=-H
  edge(-H, -H, -H, H);
  // 東邊 x=H，開口在 z=0（len = S，位置 = S/2）
  edge(H, -H, H, H, S / 2);
  // 北邊 z=-H，開口在 x=0
  edge(-H, -H, H, -H, S / 2);

  // 出口標示柱
  for (const e of exits) {
    boxes.push({ kind: 'gate', x: e.x, z: e.z, w: 0, d: 0, h: 0, color: '#ffd54f', solid: false, name: e.name });
  }

  // 內部物件，用網格散佈，中央區域留空作起始區
  const cell = def.theme === 'expo' ? 18 : def.theme === 'fair' ? 22 : 20;
  const grid = Math.floor((S - 24) / cell);
  const typesByTheme = {
    stalls: ['stall', 'stall', 'stall', 'tree', 'bench', 'bin', 'lamp', 'tree'],
    fair:   ['tent', 'stall', 'tent', 'stall', 'lamp', 'bin', 'tree', 'tent'],
    expo:   ['booth', 'booth', 'booth', 'pillar', 'bench', 'display', 'booth', 'bin'],
  };
  const types = typesByTheme[def.theme];
  const start = -H + 12 + cell / 2;
  for (let gx = 0; gx < grid; gx++) {
    for (let gz = 0; gz < grid; gz++) {
      const x = start + gx * cell + (r() - 0.5) * cell * 0.4;
      const z = start + gz * cell + (r() - 0.5) * cell * 0.4;
      if (Math.hypot(x, z) < 14) continue;                       // 中央起始區
      if (Math.abs(z) < 5 && Math.abs(x) > H - 16) continue;      // 東出口通道
      if (Math.abs(x) < 5 && Math.abs(z) > H - 16) continue;      // 北出口通道
      if (r() > 0.72) continue;
      const kind = types[Math.floor(r() * types.length)];
      const color = pal.stall[Math.floor(r() * pal.stall.length)];
      const rot = r() > 0.5 ? 1 : 0; // 只轉 90 度，配合 AABB
      if (kind === 'stall') {
        const w = 4.2, d = 2.4;
        boxes.push({ kind, x, z, w: rot ? d : w, d: rot ? w : d, h: 2.6, color, solid: true });
      } else if (kind === 'tent') {
        boxes.push({ kind, x, z, w: 5, d: 5, h: 3.2, color, solid: true });
      } else if (kind === 'booth') {
        const w = 4.6, d = 2.6;
        boxes.push({ kind, x, z, w: rot ? d : w, d: rot ? w : d, h: 3, color, solid: true });
      } else if (kind === 'tree') {
        boxes.push({ kind, x, z, w: 1.0, d: 1.0, h: 4.2, color: '#558b2f', solid: true });
      } else if (kind === 'lamp') {
        boxes.push({ kind, x, z, w: 0.5, d: 0.5, h: 4.5, color: '#ffd54f', solid: true });
      } else if (kind === 'bench') {
        const w = 2.6, d = 1.0;
        boxes.push({ kind, x, z, w: rot ? d : w, d: rot ? w : d, h: 0.9, color: '#8d6e63', solid: true });
      } else if (kind === 'bin') {
        boxes.push({ kind, x, z, w: 1.0, d: 1.0, h: 1.1, color: '#607d8b', solid: true });
      } else if (kind === 'pillar') {
        boxes.push({ kind, x, z, w: 1.6, d: 1.6, h: 4, color: '#eceff1', solid: true });
      } else if (kind === 'display') {
        boxes.push({ kind, x, z, w: 2.8, d: 1.2, h: 1.8, color, solid: true });
      }
    }
  }

  return {
    weight, name: def.name, theme: def.theme, size: S,
    ground: pal.ground, sky: pal.sky, fog: pal.fog,
    boxes, exits,
  };
}

export function collide(x, z, radius, map) {
  const limit = map.size / 2 - radius - 0.8;
  if (Math.abs(x) > limit || Math.abs(z) > limit) return true;
  for (const b of map.boxes) {
    if (!b.solid) continue;
    if (x > b.x - b.w / 2 - radius && x < b.x + b.w / 2 + radius &&
        z > b.z - b.d / 2 - radius && z < b.z + b.d / 2 + radius) return true;
  }
  return false;
}

export function randomOpenPoint(map, r = Math.random, minDistFromCenter = 0) {
  for (let i = 0; i < 200; i++) {
    const x = (r() - 0.5) * (map.size - 12);
    const z = (r() - 0.5) * (map.size - 12);
    if (Math.hypot(x, z) < minDistFromCenter) continue;
    if (!collide(x, z, 1.0, map)) return { x, z };
  }
  return { x: 0, z: 0 };
}
