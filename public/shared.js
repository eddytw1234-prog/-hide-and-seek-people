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
  100:  { weight: 100,  name: '小鎮市集', theme: 'stalls', size: 60 },
  500:  { weight: 500,  name: '城堡慶典', theme: 'fair',   size: 68 },
  1000: { weight: 1000, name: '古堡迷宮', theme: 'expo',   size: 54 },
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
  stalls: { ground: '#7cb342', sky: '#87ceeb', fog: '#c8e6f5', wall: '#8d6e63', path: '#c9b28b', plaza: '#d7c7a4' },
  fair:   { ground: '#8bc34a', sky: '#a7d8f0', fog: '#d9ecf7', wall: '#bcaaa4', path: '#d8c8a4', plaza: '#e2d4b2' },
  expo:   { ground: '#90a4ae', sky: '#b0bec5', fog: '#b0bec5', wall: '#607d8b', path: '#b3c0c8', plaza: '#c8d2d8' },
};

// 各模型原始 bounding box（w, h, d）；著色建築以去掉顏色後綴的名稱查表
const NATIVE = {
  market: [1.8, 1.0, 1.3], tavern: [1.2, 1.4, 1.3], home_A: [0.8, 0.9, 0.9], home_B: [0.9, 1.3, 1.1],
  blacksmith: [1.3, 1.0, 1.2], church: [1.0, 1.6, 1.2], castle: [2.0, 4.0, 2.3], barracks: [1.4, 1.6, 1.6],
  archeryrange: [1.7, 1.8, 1.6], tower_A: [1.0, 2.2, 1.2], tower_B: [1.2, 2.5, 1.4], well: [0.7, 0.8, 0.8],
  windmill: [1.1, 1.5, 0.8], watermill: [1.1, 1.6, 1.2],
  tent: [0.5, 0.5, 0.5], barrel: [0.2, 0.2, 0.2], crate_A_big: [0.2, 0.2, 0.2], crate_A_small: [0.1, 0.1, 0.1],
  crate_B_big: [0.2, 0.2, 0.2], crate_B_small: [0.1, 0.1, 0.1], crate_long_A: [0.4, 0.2, 0.2],
  crate_long_B: [0.4, 0.2, 0.2], crate_long_C: [0.4, 0.2, 0.2], crate_open: [0.3, 0.2, 0.2],
  resource_lumber: [0.7, 0.2, 0.3], resource_stone: [0.4, 0.3, 0.4], sack: [0.1, 0.1, 0.2],
  wheelbarrow: [0.2, 0.2, 0.5], pallet: [0.3, 0.1, 0.3], ladder: [0.3, 0.8, 0.1], target: [0.2, 0.3, 0.1],
  weaponrack: [0.2, 0.2, 0.1], bucket_arrows: [0.1, 0.2, 0.1], bucket_empty: [0.1, 0.1, 0.1], bucket_water: [0.1, 0.1, 0.1],
  flag: [0.1, 0.3, 0.3],
  tree_single_A: [0.6, 1.2, 0.5], tree_single_B: [0.7, 1.2, 0.7], trees_A_medium: [1.8, 1.3, 1.8],
  trees_A_large: [1.9, 0.9, 2.0], trees_B_medium: [1.9, 1.2, 1.8], trees_B_large: [1.8, 1.2, 1.9],
  hills_A_trees: [1.8, 1.3, 1.7], mountain_A_grass_trees: [1.9, 2.2, 1.9], mountain_B_grass_trees: [1.8, 2.5, 1.9],
  rock_single_A: [0.3, 0.1, 0.3], rock_single_B: [0.3, 0.1, 0.2], rock_single_C: [0.3, 0.2, 0.3], rock_single_E: [0.5, 0.2, 0.3],
};

function nativeOf(model) {
  const m = /^building_(.+)_(red|blue|green|yellow)$/.exec(model);
  const key = m ? m[1] : (model.startsWith('flag_') ? 'flag' : model);
  return NATIVE[key] || NATIVE[model] || [1, 1, 1];
}

const MAP_STYLE = {
  stalls: { wallModel: 'fence_wood_straight', wallH: 1.5, wallTile: 3.0, clearR: 8.6 },
  fair:   { wallModel: 'fence_stone_straight', wallH: 1.6, wallTile: 3.0, clearR: 9.0 },
  expo:   { wallModel: 'wall_straight', wallH: 3.6, wallTile: 4.0, clearR: 8.6 },
};

export function buildMap(weight) {
  const def = MAP_DEFS[weight] || MAP_DEFS[100];
  const S = def.size, H = S / 2;
  const r = rng(weight * 7919 + 17);
  const pal = PALETTES[def.theme];
  const style = MAP_STYLE[def.theme];
  const boxes = [];
  const paths = [];
  const gapHalf = 6.5;

  // 出口：東側 (+x, z=0) 與北側 (z=-H, x=0)
  const exits = [
    { x: H, z: 0, name: '東出口', half: gapHalf },
    { x: 0, z: -H, name: '北出口', half: gapHalf },
  ];

  function put(model, x, z, h, opts = {}) {
    const nd = nativeOf(model);
    const k = h / nd[1];
    const w = opts.w !== undefined ? opts.w : nd[0] * k;
    const d = opts.d !== undefined ? opts.d : nd[2] * k;
    const tree = /^(tree|trees|hills|mountain|rock)/.test(model);
    const kind = opts.kind || (model.startsWith('wall_') ? 'wall' : tree ? 'tree' : 'model');
    boxes.push({
      kind, model, x, z, w, d, h,
      solid: opts.solid !== false,
      color: opts.color || pal.wall,
      tile: opts.tile,
    });
    return boxes[boxes.length - 1];
  }
  const bld = (model, x, z, h, opts = {}) => put(model, x, z, h, opts);
  const deco = (model, x, z, h, opts = {}) => put(model, x, z, h, { solid: false, ...opts });
  const prop = (model, x, z, h, opts = {}) => put(model, x, z, h, { solid: true, ...opts });

  // 地面路徑 / 廣場
  paths.push({ x: 0, z: 0, r: style.clearR, color: pal.plaza });

  // 外圍圍欄 / 牆（在出口留開口）
  function edge(x1, z1, x2, z2, gapAt) {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const ux = (x2 - x1) / len, uz = (z2 - z1) / len;
    const vertical = Math.abs(uz) > 0.5;
    function seg(a, b) {
      if (b - a < 1) return;
      const cx = x1 + ux * ((a + b) / 2), cz = z1 + uz * ((a + b) / 2);
      boxes.push({
        kind: 'wall', model: style.wallModel, x: cx, z: cz,
        w: vertical ? 0.6 : (b - a), d: vertical ? (b - a) : 0.6,
        h: style.wallH, color: pal.wall, solid: true, tile: style.wallTile,
      });
    }
    if (gapAt === undefined) { seg(0, len); return; }
    seg(0, gapAt - gapHalf); seg(gapAt + gapHalf, len);
  }
  edge(-H, H, H, H);                 // 南邊 z=H
  edge(-H, -H, -H, H);               // 西邊 x=-H
  edge(H, -H, H, H, S / 2);          // 東邊開口 z=0
  edge(-H, -H, H, -H, S / 2);        // 北邊開口 x=0

  // 出口標示
  for (const e of exits) {
    boxes.push({ kind: 'gate', x: e.x, z: e.z, w: 0, d: 0, h: 0, color: '#ffd54f', solid: false, name: e.name, half: e.half });
  }

  if (def.theme === 'stalls') {
    // ---------- 小鎮市集（60×60）：中央廣場、南北各一排密集攤位、後排屋舍 ----------
    paths.push({ x: 0, z: -17.5, w: 5.6, d: 25, color: pal.path }); // 往北出口
    paths.push({ x: 17, z: 0, w: 26, d: 5.6, color: pal.path });    // 往東出口
    const stallXs = [-20.6, -15.6, -10.6, -5.6, 5.6, 10.6, 15.6, 20.6];
    const marketCols = ['red', 'green', 'blue', 'yellow'];
    let mi = 0;
    for (const z of [-13.6, 13.6]) {
      for (const x of stallXs) {
        put('building_market_' + marketCols[(mi + (r() < 0.5 ? 1 : 0)) % 4], x, z, 2.6, { color: '#e57373' });
        mi++;
      }
    }
    // 北側後排
    bld('building_tavern_red', -21.4, -22.6, 5.6);
    bld('building_blacksmith_yellow', -15.7, -22.4, 4.2);
    bld('building_home_B_green', -9.5, -22.2, 4.4);
    bld('building_church_red', 9.5, -22.6, 6.4);
    bld('building_home_A_blue', 15.2, -22.2, 4.2);
    bld('building_tower_A_yellow', 21.2, -22.6, 7.5);
    // 南側後排
    bld('building_windmill_blue', -21.8, 22.4, 6.8);
    bld('building_home_A_green', -15.6, 22.2, 4.2);
    bld('building_well_red', -10.8, 21.9, 2.3);
    bld('building_home_B_yellow', -6.2, 22.3, 4.4);
    bld('building_home_A_red', 6.2, 22.2, 4.2);
    bld('building_home_B_green', 11.2, 22.3, 4.4);
    bld('building_tavern_blue', 17.2, 22.5, 5.4);
    bld('building_blacksmith_red', 23.0, 22.3, 4.2);
    // 旗幟
    for (const [x, z] of [[-3.6, -25.8], [3.6, -25.8], [25.8, -3.6], [25.8, 3.6]]) deco('flag_yellow', x, z, 3.2, { color: '#fbc02d' });
    // 攤位旁小物
    for (const [m, x, z, h] of [
      ['barrel', -23.9, -13.6, 1.15], ['barrel', 23.9, 13.6, 1.15],
      ['crate_A_big', -23.9, 13.6, 1.1], ['crate_B_big', 23.9, -13.6, 1.1],
      ['crate_A_big', -18.3, -19.2, 1.1], ['crate_open', -14.2, -19.4, 0.9],
      ['crate_long_A', -14.5, 19.6, 0.9], ['crate_open', 21.0, 19.2, 0.9],
      ['sack', 12.1, -19.3, 0.7], ['sack', -12.0, 19.5, 0.7],
      ['resource_lumber', 10.2, 19.6, 0.8], ['resource_lumber', -23.2, 19.5, 0.8],
      ['wheelbarrow', -12.0, -19.5, 0.8], ['pallet', 13.4, 19.4, 0.35],
      ['crate_B_big', 4.2, 19.6, 1.0],
    ]) prop(m, x, z, h);
    // 外圍造景（不可碰撞）
    for (const [m, x, z, h] of [
      ['tree_single_A', -24.5, -17.2, 5.4], ['tree_single_B', 24.6, -17.2, 5.4],
      ['tree_single_A', 24.5, 17.4, 5.6], ['tree_single_B', -24.6, 17.4, 5.4],
      ['tree_single_A', -33, -20, 6.5], ['tree_single_B', 34, -18, 6.2], ['tree_single_A', -34, 16, 7.0],
      ['tree_single_B', 33, 20, 6.6], ['tree_single_A', -12, -35, 7.0], ['tree_single_B', 12, -35, 6.6],
      ['tree_single_A', -35, 35, 7.5], ['tree_single_B', 35, 34, 7.5],
      ['trees_A_large', -36, 2, 8.5], ['trees_B_large', 36, 34, 8.5],
      ['hills_A_trees', 36, -36, 9.0], ['hills_A_trees', -37, -37, 9.0],
      ['mountain_A_grass_trees', 43, -30, 13], ['mountain_B_grass_trees', -43, 32, 14],
    ]) deco(m, x, z, h);
  } else if (def.theme === 'fair') {
    // ---------- 城堡慶典（68×68）：西側城堡、南北密集攤位兩排、後排攤棚與屋舍 ----------
    paths.push({ x: 0, z: -19.5, w: 5.8, d: 29, color: pal.path }); // 往北出口
    paths.push({ x: 19.5, z: 0, w: 29, d: 5.8, color: pal.path });  // 往東出口
    paths.push({ x: -13.5, z: 0, w: 16, d: 5.2, color: pal.path }); // 往城堡
    const stallXs = [-21.4, -16.4, -11.4, -6.4, 6.4, 11.4, 16.4, 21.4];
    const marketCols = ['red', 'green', 'blue', 'yellow'];
    let mi = 0;
    for (const z of [-12.8, -16.5, 12.8, 16.5]) {
      for (const x of stallXs) {
        put('building_market_' + marketCols[(mi + (r() < 0.5 ? 1 : 0)) % 4], x, z, 2.6, { color: '#ffb74d' });
        mi++;
      }
    }
    // 城堡與城門塔
    bld('building_castle_red', -21.5, 0, 11);
    bld('building_tower_B_red', -21.5, 7.6, 8.2);
    bld('building_tower_A_red', -21.5, -7.5, 7.8);
    // 北側後排
    bld('building_tavern_red', -25.6, -25.5, 5.8);
    bld('building_windmill_yellow', -19.0, -25.6, 7.2);
    bld('building_home_B_blue', -13.5, -25.2, 4.6);
    bld('building_blacksmith_green', -8.2, -25.2, 4.2);
    bld('tent', 7.2, -25.4, 4.2);
    bld('tent', 12.6, -25.4, 4.2);
    bld('tent', 18.0, -25.4, 4.2);
    bld('building_church_green', 24.8, -25.2, 6.2);
    // 南側後排
    bld('building_home_A_green', -25.4, 25.2, 4.4);
    bld('building_tavern_green', -19.8, 25.5, 5.4);
    bld('building_archeryrange_red', -13.6, 25.4, 5.2);
    bld('building_well_blue', -8.6, 25.0, 2.3);
    bld('building_home_A_yellow', 7.2, 25.2, 4.4);
    bld('building_home_B_red', 12.2, 25.3, 4.5);
    bld('building_watermill_blue', 18.4, 25.2, 6.2);
    bld('building_tavern_yellow', 25.2, 25.5, 5.4);
    // 旗幟與攤棚旗
    for (const x of [9, 16, 23]) {
      deco('flag_blue', x, -3.6, 3.4, { color: '#1e88e5' });
      deco('flag_yellow', x, 3.6, 3.4, { color: '#fdd835' });
    }
    for (const [x, z] of [[-3.8, -27.6], [3.8, -27.6], [27.6, -3.8], [27.6, 3.8]]) deco('flag_red', x, z, 3.4, { color: '#e53935' });
    for (const [x, z] of [[4.8, -27.8], [9.6, -27.8], [14.9, -27.8], [20.3, -27.8], [4.8, -22.8], [9.4, -22.8], [14.8, -22.8], [20.2, -22.8]]) deco('flag_green', x, z, 3.6, { color: '#43a047' });
    // 攤位旁小物與射箭場
    for (const [m, x, z, h] of [
      ['barrel', -24.7, -12.8, 1.15], ['barrel', 24.7, 16.5, 1.15], ['barrel', -24.7, 16.5, 1.15], ['barrel', 24.7, -12.8, 1.15],
      ['crate_A_big', -24.7, 12.8, 1.1], ['crate_B_big', 24.7, -16.5, 1.1],
      ['crate_long_B', -19.6, -22.4, 0.9], ['crate_open', -14.8, -22.5, 0.9],
      ['sack', -8.8, -21.7, 0.7], ['sack', 28.4, 21.8, 0.7],
      ['resource_lumber', 15.8, -22.6, 0.8], ['resource_lumber', -21.8, 21.6, 0.8],
      ['wheelbarrow', 5.0, 21.8, 0.8], ['pallet', 16.0, 21.8, 0.35],
      ['target', -15.6, 22.3, 1.5], ['target', -13.6, 22.4, 1.5], ['target', -11.6, 22.3, 1.5],
      ['bucket_arrows', -17.3, 22.5, 0.9], ['weaponrack', -10.2, 22.3, 1.2],
    ]) prop(m, x, z, h);
    // 樹木與外圍造景
    for (const [m, x, z, h] of [
      ['tree_single_A', 29.2, -14, 5.6], ['tree_single_B', 29.2, -9, 5.4], ['tree_single_A', 29.2, 10, 5.6], ['tree_single_B', 29.2, 15, 5.4],
      ['tree_single_B', -29.3, -13.5, 5.6], ['tree_single_A', -29.3, 13.5, 5.6],
      ['tree_single_A', 29.2, 29.0, 5.8], ['tree_single_B', -29.2, -29.2, 5.8],
      ['tree_single_A', -38, -18, 7.2], ['tree_single_B', 38, -20, 7.0], ['tree_single_A', -38, 18, 7.4],
      ['tree_single_B', 38, 18, 7.0], ['tree_single_A', -14, -40, 7.8], ['tree_single_B', 14, -40, 7.4],
      ['trees_A_large', -42, 0, 9.0], ['trees_B_large', 42, -42, 9.0], ['trees_A_large', 42, 42, 9.5],
      ['hills_A_trees', -43, -43, 10], ['hills_A_trees', -43, 43, 10],
      ['mountain_A_grass_trees', 48, -36, 14], ['mountain_B_grass_trees', -49, 37, 15], ['mountain_A_grass_trees', 49, 37, 14],
    ]) deco(m, x, z, h);
  } else {
    // ---------- 古堡迷宮（54×54）：石牆隔間、城堡、塔樓、軍械庫 ----------
    paths.push({ x: 0, z: -16.5, w: 5.8, d: 21, color: pal.path });  // 往北出口
    paths.push({ x: 16.5, z: 0, w: 21, d: 5.8, color: pal.path });   // 往東出口
    paths.push({ x: -12.5, z: 0, w: 15, d: 5.2, color: pal.path });  // 往西側
    const wallH = 3.6;
    const iwallX = (x1, x2, z) => put('wall_straight', (x1 + x2) / 2, z, wallH, { w: x2 - x1, d: 1.2, tile: 4.0 });
    const iwallZ = (z1, z2, x) => put('wall_straight', x, (z1 + z2) / 2, wallH, { w: 1.2, d: z2 - z1, tile: 4.0 });
    // 四個象限的隔間牆（轉角留門）
    iwallZ(-23, -8.5, 5.2);  iwallX(10, 23, -5.2);   iwallX(5.8, 13.8, -12.6);   // NE
    iwallZ(-23, -8.5, -5.2); iwallX(-23, -10, -5.2);                             // NW
    iwallZ(8.5, 23, -5.2);   iwallX(-23, -10, 5.2);  iwallZ(5.8, 14.5, -13.4);   // SW
    iwallZ(8.5, 23, 5.2);    iwallX(10, 23, 5.2);    iwallX(5.8, 15, 13.6);      // SE

    // NE：北房軍營與塔樓、南房民房與水井
    bld('building_barracks_yellow', 10.8, -19.2, 5.2);
    bld('building_tower_B_red', 19.0, -18.6, 8.6);
    bld('building_home_A_red', 19.8, -8.8, 4.2);
    bld('building_well_green', 8.8, -10.6, 2.4);
    // NW：城堡中庭
    bld('building_castle_red', -15.0, -16.5, 10.5);
    bld('building_tower_A_yellow', -21.8, -19.5, 7.8);
    bld('building_blacksmith_green', -8.6, -20.2, 4.2);
    // SW：西房教堂與水車坊、東房酒館與民房
    bld('building_church_blue', -18.5, 11.0, 6.2);
    bld('building_watermill_green', -18.5, 19.2, 5.8);
    bld('building_tavern_blue', -9.9, 12.0, 5.2);
    bld('building_home_B_red', -9.6, 18.0, 4.4);
    // SE：北房風車與民房、南房塔樓與民房
    bld('building_windmill_red', 11.0, 10.3, 6.8);
    bld('building_home_A_blue', 17.2, 9.4, 4.4);
    bld('building_well_yellow', 21.5, 9.0, 2.4);
    bld('building_tower_A_green', 9.8, 18.6, 7.8);
    bld('building_home_B_blue', 16.0, 18.8, 4.6);
    // 旗幟與軍械
    for (const [x, z] of [[-3.8, -24.4], [3.8, -24.4], [24.4, -3.8], [24.4, 3.8]]) deco('flag_blue', x, z, 3.2, { color: '#1e88e5' });
    deco('ladder', 6.7, 18.4, 1.9);
    for (const [m, x, z, h] of [
      ['barrel', 22.6, -8.8, 1.15], ['barrel', 16.0, -11.2, 1.15], ['barrel', 22.3, -11.0, 1.15],
      ['crate_A_big', 6.9, -20.5, 1.1], ['crate_B_big', 15.4, -21.8, 1.1], ['crate_open', 22.8, -20.5, 0.9],
      ['weaponrack', 7.7, -15.6, 1.3], ['target', 15.6, -15.8, 1.5], ['bucket_arrows', 14.4, -16.6, 0.9],
      ['barrel', -12.4, -12.2, 1.15], ['barrel', -17.8, -12.3, 1.15], ['crate_A_big', -10.8, -13.0, 1.1],
      ['weaponrack', -12.6, -20.4, 1.3], ['crate_long_A', -19.6, -15.8, 0.9], ['sack', -21.7, -16.2, 0.7],
      ['barrel', -6.5, 6.8, 1.15], ['barrel', -12.0, 15.4, 1.15], ['crate_B_big', -6.4, 20.6, 1.1],
      ['crate_open', -15.4, 15.2, 0.9], ['sack', -21.8, 15.4, 0.7], ['resource_lumber', -19.6, 22.0, 0.8], ['crate_A_small', -17.3, 22.4, 0.7],
      ['barrel', 6.6, 6.8, 1.15], ['barrel', 20.8, 13.2, 1.15], ['crate_A_big', 21.8, 16.6, 1.1],
      ['crate_long_C', 13.2, 15.8, 0.9], ['resource_stone', 21.6, 20.6, 0.9], ['resource_stone', 12.0, 22.0, 0.9],
      ['bucket_water', 11.4, 15.2, 0.8], ['pallet', 19.4, 15.6, 0.35],
      ['bucket_empty', 7.8, 14.8, 0.7],
    ]) prop(m, x, z, h);
    // 外圍造景
    for (const [m, x, z, h] of [
      ['tree_single_A', -28, -20, 5.0], ['tree_single_B', 28, -22, 5.0], ['tree_single_A', -29, 8, 5.2],
      ['tree_single_B', 29, 12, 5.0], ['tree_single_A', -29, 22, 5.2], ['tree_single_B', 29, 23, 5.2],
      ['mountain_A_grass_trees', 37, -28, 11], ['mountain_B_grass_trees', -37, 28, 12], ['mountain_A_grass_trees', 36, 31, 11],
    ]) deco(m, x, z, h);
  }

  return {
    weight, name: def.name, theme: def.theme, size: S,
    ground: pal.ground, sky: pal.sky, fog: pal.fog,
    boxes, exits, paths,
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
