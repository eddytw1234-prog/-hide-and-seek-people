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
  100:  { weight: 100,  name: '郊區街區', theme: 'stalls', size: 60 },
  500:  { weight: 500,  name: '市中心慶典', theme: 'fair',   size: 68 },
  1000: { weight: 1000, name: '古堡防線', theme: 'expo',   size: 54 },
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
  stalls: { ground: '#86b04a', sky: '#8fd0f0', fog: '#cfe8f5', wall: '#d7d0c0', path: '#79828f', plaza: '#c9c2b0' },
  fair:   { ground: '#8fa08a', sky: '#a7d8f0', fog: '#d9ecf7', wall: '#cfc8ba', path: '#6f7888', plaza: '#d6cbb2' },
  expo:   { ground: '#7e8f7c', sky: '#b8c4cc', fog: '#b8c4cc', wall: '#9aa3ad', path: '#b3a98f', plaza: '#c2b89e' },
};

// 各模型原始 bounding box（w, h, d）
const NATIVE = {
  building_type_b: [1.83, 1.14, 1.14], building_type_d: [1.76, 1.24, 1.03], building_type_f: [1.43, 1.14, 1.41],
  building_type_n: [1.78, 1.14, 1.38], building_type_s: [1.41, 1.14, 1.09], building_type_t: [1.31, 1.16, 1.41],
  fence_1x4: [1.68, 0.27, 0.44], fence_1x3: [1.28, 0.27, 0.44], planter: [0.4, 0.18, 0.3],
  sedan: [1.5, 1.3, 2.55], taxi: [1.5, 1.5, 2.75], delivery: [1.5, 1.65, 3.25], van: [1.5, 1.35, 2.75],
  police: [1.5, 1.3, 3.1], suv: [1.5, 1.3, 2.7], hatchback_sports: [1.3, 1.1, 2.85], truck: [1.5, 1.3, 2.95],
  race: [1.3, 0.73, 2.56], suv_luxury: [1.5, 1.3, 2.85], sedan_sports: [1.3, 1.1, 2.55], cone: [0.48, 0.6, 0.48],
  building_a: [0.88, 1.29, 0.94], building_b: [0.97, 1.29, 0.94], building_c: [0.88, 0.89, 1.09],
  building_d: [0.84, 1.29, 0.9], building_e: [1.64, 0.89, 1.01], building_f: [0.84, 1.69, 1.03],
  building_g: [0.97, 1.69, 0.92], building_h: [0.88, 1.29, 1.01], building_i: [1.24, 1.68, 1.3],
  building_j: [2.08, 1.69, 1.34], building_k: [2.08, 1.47, 0.94], building_l: [1.37, 2.27, 1.4],
  building_m: [1.24, 3.15, 1.24], building_n: [2.32, 2.48, 1.82],
  building_skyscraper_a: [1.36, 2.88, 1.36], building_skyscraper_b: [1.36, 4.48, 1.36],
  building_skyscraper_c: [1.28, 4.08, 1.39], building_skyscraper_d: [1.28, 5.47, 1.39], building_skyscraper_e: [1.29, 4.08, 1.24],
  detail_parasol_a: [0.35, 0.45, 0.4], detail_parasol_b: [0.35, 0.45, 0.4],
  wall: [1, 1.31, 1], siege_catapult: [1.73, 1.33, 1.21], siege_trebuchet: [1.85, 1.96, 1.26],
  siege_ballista: [1.63, 0.91, 1.2], siege_tower: [1.97, 2.68, 1.21],
  flag_banner_long: [0.04, 2.17, 0.63], flag_wide: [0.11, 0.87, 0.55], flag_pennant: [0.11, 0.87, 0.57],
  tree_large: [0.89, 1.85, 0.89], tree_small: [0.74, 1.35, 0.72],
  rocks_large: [1.2, 0.5, 1.35], rocks_small: [1.03, 0.5, 1.11], ground_hills: [1, 0.29, 1],
  tower_square_build_d: [1.1, 1.77, 1.1], tower_square_build_e: [1.1, 1.74, 1.1],
  tower_round_build_d: [1, 1.79, 1], tower_round_build_f: [1, 1.79, 1],
  weapon_turret: [0.51, 0.53, 0.62], weapon_ballista: [0.66, 0.5, 0.78], weapon_cannon: [0.6, 0.53, 0.6], weapon_catapult: [0.6, 0.46, 0.84],
  detail_crystal_large: [0.89, 0.55, 0.86], detail_crystal: [0.25, 0.42, 0.29],
  detail_rocks_large: [0.89, 0.41, 0.86], detail_rocks: [0.6, 0.18, 0.61],
  detail_tree: [0.35, 0.53, 0.35], tile_tree: [1, 0.96, 1],
};

function nativeOf(model) {
  return NATIVE[model] || [1, 1, 1];
}

const MAP_STYLE = {
  stalls: { wallModel: 'fence_1x4', wallH: 1.8, wallTile: 3.2, clearR: 9.5 },
  fair:   { wallModel: 'fence_1x4', wallH: 1.8, wallTile: 3.2, clearR: 9.5 },
  expo:   { wallModel: 'wall', wallH: 3.4, wallTile: 3.0, clearR: 9.5 },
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
  const R_N = Math.PI, R_E = Math.PI / 2, R_W = -Math.PI / 2;
  const SCENERY = /^(tree|tile_tree|detail_tree|detail_crystal|ground_hills|rocks|detail_rocks)/;

  // 出口：東側 (+x, z=0) 與北側 (z=-H, x=0)
  const exits = [
    { x: H, z: 0, name: '東出口', half: gapHalf },
    { x: 0, z: -H, name: '北出口', half: gapHalf },
  ];

  function put(model, x, z, h, opts = {}) {
    const nd = nativeOf(model);
    const k = h / nd[1];
    let w = opts.w !== undefined ? opts.w : nd[0] * k;
    let d = opts.d !== undefined ? opts.d : nd[2] * k;
    if (opts.rot && Math.abs(Math.sin(opts.rot)) > 0.7) { const t = w; w = d; d = t; }
    const kind = opts.kind || (model.startsWith('wall_') ? 'wall' : SCENERY.test(model) ? 'tree' : 'model');
    boxes.push({
      kind, model, x, z, w, d, h,
      solid: opts.solid !== false,
      color: opts.color || pal.wall,
      tile: opts.tile,
      rot: opts.rot,
    });
    return boxes[boxes.length - 1];
  }
  const bld = (model, x, z, h, opts = {}) => put(model, x, z, h, opts);
  const deco = (model, x, z, h, opts = {}) => put(model, x, z, h, { solid: false, ...opts });
  const prop = (model, x, z, h, opts = {}) => put(model, x, z, h, { solid: true, ...opts });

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
  // 內部隔間牆 / 矮圍欄
  function wallSeg(x1, z1, x2, z2, h, tile, model = style.wallModel) {
    const horizontal = Math.abs(x2 - x1) >= Math.abs(z2 - z1);
    boxes.push({
      kind: 'wall', model, x: (x1 + x2) / 2, z: (z1 + z2) / 2,
      w: horizontal ? Math.abs(x2 - x1) : 0.6,
      d: horizontal ? 0.6 : Math.abs(z2 - z1),
      h, color: pal.wall, solid: true, tile,
    });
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
    // ---------- 郊區街區（60×60）：中央公園、南北住宅、街上停放汽車 ----------
    paths.push({ x: 0, z: 0, r: style.clearR + 0.5, color: pal.plaza });
    paths.push({ x: 0, z: -19, w: 6.5, d: 22, color: pal.path });
    paths.push({ x: 19, z: 0, w: 22, d: 6.5, color: pal.path });
    // 北側住宅（面向南）
    const northHouses = [
      ['building_type_b', -24.0, 4.4], ['building_type_f', -16.5, 4.4], ['building_type_n', -9.2, 4.2],
      ['building_type_d', 9.5, 4.4], ['building_type_s', 16.8, 4.2], ['building_type_t', 23.6, 4.4],
    ];
    for (const [m, x, h] of northHouses) bld(m, x, -23, h, { rot: 0 });
    // 南側住宅（面向北）
    const southHouses = [
      ['building_type_n', -24.2, 4.2], ['building_type_b', -16.9, 4.4], ['building_type_t', -9.5, 4.4],
      ['building_type_f', 9.6, 4.4], ['building_type_s', 16.8, 4.2], ['building_type_d', 23.5, 4.4],
    ];
    for (const [m, x, h] of southHouses) bld(m, x, 23, h, { rot: R_N });
    // 西側住宅（面向東）
    bld('building_type_t', -24.2, -11, 4.4, { rot: R_E });
    bld('building_type_s', -24.2, 11, 4.2, { rot: R_E });
    // 院子矮圍欄
    wallSeg(-27.5, -19.5, -21.0, -19.5, 0.9, 1.8, 'fence_1x3');
    wallSeg(14.0, -19.5, 19.5, -19.5, 0.9, 1.8, 'fence_1x3');
    wallSeg(-19.5, 19.5, -13.5, 19.5, 0.9, 1.8, 'fence_1x3');
    wallSeg(7.0, 19.5, 12.4, 19.5, 0.9, 1.8, 'fence_1x3');
    // 停放汽車與路障
    prop('sedan', -2.65, -13.5, 1.9, { rot: 0 });
    prop('taxi', 2.65, -10.5, 2.05, { rot: 0 });
    prop('delivery', 2.65, -23.5, 2.35, { rot: 0 });
    prop('van', -2.65, -24.5, 2.1, { rot: 0 });
    prop('police', 13.5, 2.65, 1.95, { rot: R_E });
    prop('hatchback_sports', 20.5, -2.65, 1.7, { rot: R_E });
    prop('truck', 25.0, 2.65, 2.2, { rot: R_E });
    prop('suv', 15.2, -2.65, 2.0, { rot: R_E });
    for (const [x, z] of [[-3.2, -16.5], [3.2, -14.2], [16.2, 3.2], [-3.2, -27.0]]) deco('cone', x, z, 0.95);
    // 公園花盆與樹木
    for (const [x, z] of [[-7.5, -7.5], [7.5, -7.5], [-7.5, 7.5], [7.5, 7.5]]) deco('planter', x, z, 0.8);
    for (const [x, z] of [[-13.5, -14.5], [13.5, -14.5], [-13.5, 14.5], [13.5, 14.5]]) deco('tree_large', x, z, 5.0);
    deco('tree_large', 24.5, -14, 4.6);
    deco('tree_large', 24.5, 14, 4.6);
    for (const [x, z] of [[6.8, 9.0], [-6.8, -9.0], [9.0, -6.8], [-9.0, 6.8]]) deco('tree_small', x, z, 3.4);
    deco('tile_tree', -24.5, 0, 4.0);
    deco('tile_tree', 23.8, 15.5, 4.2);
    // 外圍造景（不可碰撞）
    for (const [m, x, z, h] of [
      ['tree_large', -34, -22, 7], ['tree_large', 34, -22, 7], ['tree_large', -34, 22, 7], ['tree_large', 34, 22, 7],
      ['tree_large', -10, -36, 7], ['tree_large', 12, -36, 7], ['tile_tree', -36, -10, 6], ['tile_tree', 36, 10, 6],
      ['ground_hills', -32, -35, 3.5], ['ground_hills', 32, 35, 3.5], ['ground_hills', 37, -34, 3.5],
      ['rocks_large', 33, 0, 1.5], ['rocks_large', -36, 4, 1.5], ['rocks_small', 6, -35, 1.3],
    ]) deco(m, x, z, h);
  } else if (def.theme === 'fair') {
    // ---------- 市中心慶典（68×68）：商業大樓與摩天大樓、中央廣場、攤傘與旗幟 ----------
    paths.push({ x: 0, z: 0, r: style.clearR + 1.5, color: pal.plaza });
    paths.push({ x: 0, z: -20.5, w: 7, d: 27, color: pal.path });
    paths.push({ x: 20.5, z: 0, w: 27, d: 7, color: pal.path });
    // 西北
    bld('building_skyscraper_d', -27.5, -27.5, 17);
    bld('building_j', -19.2, -27, 8);
    bld('building_f', -8.2, -27, 9);
    bld('building_l', -27.5, -18, 10, { rot: R_E });
    bld('building_b', -25, -9, 8, { rot: R_E });
    bld('building_c', -15.5, -15, 8);
    // 東北
    bld('building_skyscraper_c', 27.5, -27.5, 17);
    bld('building_m', 20, -27, 12);
    bld('building_i', 9.5, -27, 9);
    bld('building_g', 27.5, -17, 9, { rot: R_W });
    bld('building_e', 17, -17, 6, { rot: R_W });
    bld('building_h', 25, -8, 8, { rot: R_W });
    // 西南
    bld('building_skyscraper_b', -28, 27.5, 16);
    bld('building_k', -18.8, 27, 8, { rot: R_N });
    bld('building_a', -8.0, 27.5, 9, { rot: R_N });
    bld('building_n', -26, 18, 8, { rot: R_E });
    bld('building_d', -15, 14, 8, { rot: R_E });
    // 東南
    bld('building_skyscraper_e', 27.5, 27.5, 15);
    bld('building_l', 20, 27.5, 10, { rot: R_N });
    bld('building_f', 9.5, 28, 9, { rot: R_N });
    bld('building_c', 26, 17, 7, { rot: R_W });
    bld('building_d', 16, 15, 8, { rot: R_W });
    // 中央廣場：攤傘
    const para = [[35, 'detail_parasol_a'], [60, 'detail_parasol_b'], [120, 'detail_parasol_a'], [145, 'detail_parasol_b'],
      [215, 'detail_parasol_a'], [240, 'detail_parasol_b'], [300, 'detail_parasol_a'], [325, 'detail_parasol_b']];
    for (const [deg, m] of para) {
      const a = deg * Math.PI / 180;
      deco(m, +(Math.cos(a) * 13.5).toFixed(2), +(Math.sin(a) * 13.5).toFixed(2), 2.7);
    }
    // 慶典旗幟
    for (const [x, z] of [[-4.8, -12], [4.8, -12], [-4.8, 12], [4.8, 12], [12, -4.8], [12, 4.8], [15, -4.8], [-4.8, -17], [4.8, -17], [4.8, -22], [-4.8, -22]]) deco('flag_banner_long', x, z, 4.8);
    for (const [x, z] of [[12.5, 4.8], [12.5, -4.8]]) deco('flag_wide', x, z, 3.6);
    for (const [x, z] of [[22, 4.8], [22, -4.8]]) deco('flag_pennant', x, z, 3.4);
    // 樹木
    for (const [x, z] of [[-8, -14.5], [8, -14.5], [-8, 14.5], [8, 14.5]]) deco('tree_large', x, z, 5.4);
    for (const [x, z] of [[-14, 5.2], [13.8, 11.6], [-11.6, 13.4], [14.5, -6.0]]) deco('tree_small', x, z, 3.8);
    // 街道汽車
    prop('taxi', -2.6, -13, 2.05, { rot: 0 });
    prop('suv_luxury', 2.6, -17, 2.0, { rot: 0 });
    prop('police', -2.6, -22, 1.95, { rot: 0 });
    prop('delivery', 2.6, -26, 2.35, { rot: 0 });
    prop('sedan_sports', 13, 2.6, 1.75, { rot: R_E });
    prop('truck', 19.5, -2.6, 2.15, { rot: R_E });
    prop('van', 26, 2.6, 2.05, { rot: R_E });
    prop('hatchback_sports', 27.5, -2.6, 1.65, { rot: R_E });
    prop('race', -2.6, -29.5, 1.5, { rot: 0 });
    for (const [x, z] of [[3.2, -15], [3.2, -16.2], [-3.2, -19], [15.2, 3.2], [-3.2, -24.5]]) deco('cone', x, z, 0.95);
    // 外圍造景
    for (const [m, x, z, h] of [
      ['tree_large', -38, -24, 7.5], ['tree_large', 38, -24, 7.5], ['tree_large', -38, 24, 7.5], ['tree_large', 38, 24, 7.5],
      ['tree_large', -12, -39, 7.5], ['tree_large', 12, -39, 7.5], ['tile_tree', -39, 0, 6], ['tile_tree', 0, 39, 6],
      ['detail_tree', -33, 10, 3.2], ['detail_tree', 33, 10, 3.2], ['detail_tree', -33, -10, 3.2], ['detail_tree', 33, -10, 3.2],
      ['ground_hills', 41, -41, 4], ['ground_hills', -41, 41, 4], ['ground_hills', 42, 42, 4],
    ]) deco(m, x, z, h);
  } else {
    // ---------- 古堡防線（54×54）：城堡石牆迷宮、防禦塔、攻城武器與水晶 ----------
    paths.push({ x: 0, z: 0, r: style.clearR + 0.5, color: pal.plaza });
    paths.push({ x: 0, z: -18.25, w: 6.5, d: 17.5, color: pal.path });
    paths.push({ x: 18.25, z: 0, w: 17.5, d: 6.5, color: pal.path });
    // 四個象限的隔間牆（轉角留門）
    wallSeg(-6.5, -26.6, -6.5, -17.5, 3.2, 3.0); wallSeg(-6.5, -12, -6.5, -6.5, 3.2, 3.0);
    wallSeg(-26.6, -6.5, -17.5, -6.5, 3.2, 3.0); wallSeg(-12, -6.5, -6.5, -6.5, 3.2, 3.0);
    wallSeg(6.5, -26.6, 6.5, -17.5, 3.2, 3.0); wallSeg(6.5, -12, 6.5, -6.5, 3.2, 3.0);
    wallSeg(6.5, -6.5, 12, -6.5, 3.2, 3.0); wallSeg(17.5, -6.5, 26.6, -6.5, 3.2, 3.0);
    wallSeg(-6.5, 6.5, -6.5, 12, 3.2, 3.0); wallSeg(-6.5, 17.5, -6.5, 26.6, 3.2, 3.0);
    wallSeg(-26.6, 6.5, -17.5, 6.5, 3.2, 3.0); wallSeg(-12, 6.5, -6.5, 6.5, 3.2, 3.0);
    wallSeg(6.5, 6.5, 6.5, 12, 3.2, 3.0); wallSeg(6.5, 17.5, 6.5, 26.6, 3.2, 3.0);
    wallSeg(6.5, 6.5, 12, 6.5, 3.2, 3.0); wallSeg(17.5, 6.5, 26.6, 6.5, 3.2, 3.0);
    // 西北：防禦塔與投石車
    bld('tower_square_build_d', -18, -19, 7);
    bld('weapon_turret', -10.5, -20, 1.8);
    bld('siege_catapult', -20, -11, 2.6);
    deco('detail_crystal_large', -9.5, -11, 1.5);
    deco('detail_rocks', -14, -14.5, 1.2);
    // 東北：圓塔與弩砲
    bld('tower_round_build_f', 18, -19, 7.6);
    bld('weapon_ballista', 10.5, -20, 1.7);
    bld('siege_tower', 12.5, -12.5, 5);
    bld('weapon_cannon', 20, -11, 1.9);
    deco('detail_crystal', 20, -16, 1.3);
    // 西南：防禦塔與弩車
    bld('tower_square_build_e', -18, 19, 7);
    bld('weapon_catapult', -10.5, 20, 1.9);
    bld('siege_ballista', -20, 11, 2.4);
    deco('detail_crystal_large', -9.5, 11, 1.5);
    deco('detail_rocks', -14, 14.5, 1.2);
    // 東南：圓塔與攻城投石機
    bld('tower_round_build_d', 18, 19, 7.6);
    bld('weapon_cannon', 10.5, 20, 1.9);
    bld('siege_trebuchet', 20, 11, 3.6);
    deco('detail_crystal', 20, 16, 1.3);
    deco('detail_rocks_large', 12, 12, 1.4);
    // 旗幟
    for (const [x, z] of [[-4.6, -13], [4.6, -13], [-4.6, 13], [4.6, 13], [13, -4.6], [13, 4.6], [-13, -4.6], [-13, 4.6], [-4.6, -19], [4.6, -19], [19, -4.6], [19, 4.6]]) deco('flag_banner_long', x, z, 4.6);
    // 外圍造景
    for (const [m, x, z, h] of [
      ['tree_large', -32, -18, 6.5], ['tree_large', 32, -18, 6.5], ['tree_large', -32, 18, 6.5], ['tree_large', 32, 18, 6.5],
      ['tree_large', -12, -34, 7], ['tree_large', 12, -34, 7], ['tile_tree', -36, 0, 5.5], ['tile_tree', 36, 0, 5.5],
      ['ground_hills', -35, -34, 3.5], ['ground_hills', 35, 34, 3.5], ['ground_hills', -35, 34, 3.5], ['ground_hills', 35, -34, 3.5],
      ['rocks_large', 33, -8, 1.6], ['rocks_large', -33, 9, 1.6],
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
