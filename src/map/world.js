// The base world of Yuletida: a seeded, deterministic vector world, 4800 x 2700 world units.
// (the old 1920x1080 map sits in the central-east area at OX, OY)
// and extended west and north with more snowy land, forests, lakes and two more towns.
// Output: { w, h, areas[], lines[], deco: {trees, palms, specks, towers, swamp, runways}, OX, OY }
import { rng } from '../rules/engine.js';

export const W = 4800, H = 2700;
export const OX = 2780, OY = 1300; // where the old 1920x1080 map sits
export const TERRAINS = ['snow', 'forest', 'water', 'beach', 'city'];
export const TERRAIN_LABEL = { snow: 'Snow (land)', forest: 'Forest / Park', water: 'Water', beach: 'Beach', city: 'City blocks' };

export const PAL = {
  water: '#3db8e2', water2: '#52c8ee', shallow: '#86dcf4', snow: '#e6eef4', snow2: '#d5e2ea', forest: '#bfe0d4', forest2: '#a9d3c4',
  tree: '#7fa89c', beach: '#efe4c8', city: '#d3dcea', block: '#b7c5dc', road: '#ffffff', hwy: '#f2cf72', ice: '#bfe5f1', iceEdge: '#9fd4e6',
  airport: '#c9ced8', port: '#c9d2e3', tower: '#8fa3c6', palm: '#2f6b5a',
};

const O = ([x, y]) => [x + OX, y + OY];
const OP = pts => pts.map(O);

/** Catmull-Rom style smoothing (same tension as map_v2.smooth) sampled into a dense polyline. */
export function smoothPts(pts, closed = true, t = 0.5, steps = 6) {
  const n = pts.length, out = [];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = closed || i > 0 ? pts[(i - 1 + n) % n] : pts[i];
    const p1 = pts[i], p2 = pts[(i + 1) % n];
    const p3 = closed || i + 2 < n ? pts[(i + 2) % n] : p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) * t / 3, p1[1] + (p2[1] - p0[1]) * t / 3];
    const c2 = [p2[0] - (p3[0] - p1[0]) * t / 3, p2[1] - (p3[1] - p1[1]) * t / 3];
    for (let k = 0; k < steps; k++) {
      const u = k / steps, v = 1 - u;
      out.push([
        v * v * v * p1[0] + 3 * v * v * u * c1[0] + 3 * v * u * u * c2[0] + u * u * u * p2[0],
        v * v * v * p1[1] + 3 * v * v * u * c1[1] + 3 * v * u * u * c2[1] + u * u * u * p2[1],
      ]);
    }
  }
  if (!closed) out.push(pts[n - 1].slice());
  return out.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
}

export function pointInPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function buildWorld(seed = 1218) {
  const R = rng(seed);
  const U = (a, b) => a + (b - a) * R();
  const wobble = (pts, amt = 10, seg = 4) => {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      for (let k = 0; k < seg; k++) {
        const f = k / seg;
        let x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f;
        if (k) { x += U(-amt, amt); y += U(-amt, amt); }
        out.push([x, y]);
      }
    }
    return out;
  };
  /** wobble an open chain (keeps the end points) */
  const wobbleOpen = (pts, amt, seg) => wobble(pts, amt, seg).slice(0, (pts.length - 1) * seg + 1);

  const areas = [];
  const lines = [];
  const area = (terrain, style, pts, extra = {}) => areas.push({ terrain, style, pts, ...extra });
  const line = (style, w, pts, extra = {}) => lines.push({ style, w, pts, ...extra });

  // ---------- mainland ----------
  const northCoast = [[3520, -40], [3600, 140], [3540, 300], [3690, 420], [3640, 560], [3760, 700], [3720, 860], [3840, 980], [3800, 1120], [3880, 1220]];
  const oldCoast = OP([[1130, 0], [1175, 110], [1120, 210], [1185, 320], [1140, 420], [1225, 520], [1190, 640], [1255, 760], [1205, 880], [1240, 1080]]);
  const southCoast = [[4060, 2520], [4010, 2740]];
  const coast = wobbleOpen([...northCoast, ...oldCoast, ...southCoast], 14, 4);
  const mainland = smoothPts([[-40, -40], ...coast, [-40, 2740]]);
  area('beach', 'beach', mainland, { halo: 40 });
  area('snow', 'land', mainland.map(([x, y]) => [x - 6, y]));

  // ---------- forests ----------
  const forestDefs = [
    OP([[80, 60], [330, 40], [360, 260], [250, 400], [60, 360]]),
    OP([[300, 700], [560, 640], [700, 860], [600, 1040], [330, 1000]]),
    OP([[600, 30], [820, 20], [840, 200], [700, 300], [590, 220]]),
    [[150, 260], [620, 180], [820, 420], [700, 760], [260, 820], [90, 560]],
    [[1640, 140], [2260, 90], [2480, 360], [2300, 640], [1820, 700], [1560, 430]],
    [[300, 1900], [900, 1820], [1180, 2120], [1000, 2520], [420, 2560], [220, 2240]],
    [[2050, 2050], [2500, 1980], [2700, 2260], [2560, 2600], [2140, 2580], [1960, 2330]],
    [[1250, 950], [1650, 900], [1760, 1180], [1520, 1330], [1220, 1230]],
    [[2650, 300], [3150, 260], [3280, 600], [3050, 900], [2700, 820], [2580, 560]],
    [[3150, 2420], [3600, 2400], [3700, 2620], [3300, 2700], [3080, 2600]],
  ];
  forestDefs.forEach((p, i) => area('forest', 'forest', smoothPts(wobble(p, i < 3 ? 20 : 34, 4))));

  // ---------- towns (new) ----------
  const frostburg = smoothPts(wobble([[880, 1000], [1420, 950], [1540, 1220], [1460, 1480], [960, 1500], [820, 1260]], 10, 3));
  area('city', 'city', frostburg, { pat: { id: 'blk2', size: 30, gap: 2.5, rot: 14 } });
  const hollow = smoothPts(wobble([[2080, 1080], [2420, 1050], [2460, 1260], [2120, 1300]], 8, 3));
  area('city', 'city', hollow, { pat: { id: 'blk3', size: 40, gap: 3, rot: 28 } });
  const northPort = smoothPts(wobble([[3240, 300], [3560, 280], [3620, 520], [3600, 700], [3300, 720], [3200, 500]], 8, 3));
  area('city', 'city', northPort, { pat: { id: 'blk', size: 34, gap: 2.5, rot: -6 } });

  // ---------- old west inlet + isle (now a lake on the river) ----------
  area('water', 'water', smoothPts(wobble(OP([[0, 470], [150, 440], [300, 520], [330, 600], [200, 650], [-60, 640], [-80, 500]]), 10, 3)));
  const westIsle = smoothPts(wobble(OP([[40, 520], [170, 500], [230, 560], [150, 610], [50, 600]]), 8, 3));
  area('city', 'isle', westIsle, { pat: { id: 'blk2', size: 30, gap: 2.5, rot: 14 }, patAlpha: 0.8, bg: PAL.snow2 });

  // ---------- lakes ----------
  const lakeDefs = [
    [OP([[380, 150], [520, 120], [600, 200], [560, 300], [430, 320], [360, 250]]), 14, 4, true],
    [OP([[560, 700], [640, 680], [680, 740], [610, 780], [550, 760]]), 8, 3],
    [OP([[990, 90], [1050, 80], [1070, 140], [1000, 150]]), 5, 2],
    [[[1900, 1900], [2150, 1850], [2250, 2000], [2100, 2150], [1880, 2100]], 20, 3],
    [[[900, 300], [1350, 260], [1500, 450], [1300, 650], [950, 600]], 30, 4, true],
    [[[2600, 1000], [2760, 980], [2800, 1100], [2650, 1150]], 10, 3],
    [[[400, 1100], [560, 1080], [600, 1200], [450, 1240]], 10, 3],
    [[[1450, 2350], [1700, 2300], [1780, 2480], [1550, 2560], [1420, 2480]], 16, 3],
    [[[2950, 1080], [3080, 1050], [3110, 1150], [2980, 1180]], 8, 3],
  ];
  const swamp = [];
  for (const [p, amt, seg, sw] of lakeDefs) {
    const pts = smoothPts(wobble(p, amt, seg));
    area('water', 'lake', pts);
    if (sw) {
      const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      let tries = 0, n = 0;
      while (n < 26 && tries++ < 400) {
        const x = U(x0, x1), y = U(y0, y1);
        if (pointInPoly(x, y, pts)) { swamp.push([x, y, U(6, 16), U(4, 10)]); n++; }
      }
    }
  }

  // ---------- old city, airport, port, islands, keys, barrier ----------
  const city = smoothPts(wobble(OP([[760, 0], [1130, 0], [1175, 110], [1120, 210], [1185, 320], [1140, 420], [1225, 520], [1190, 640], [1255, 760], [1205, 880], [1240, 1080], [900, 1080], [840, 820], [720, 600], [700, 380], [760, 200]]), 6, 3));
  area('city', 'city', city, { pat: { id: 'blk', size: 34, gap: 2.5, rot: -6 } });
  const citySouth = smoothPts(wobble(OP([[860, 700], [1220, 640], [1255, 760], [1205, 880], [1240, 1080], [1260, 1240], [940, 1260], [900, 1080]]), 6, 2));
  area('city', 'city', citySouth, { pat: { id: 'blk2', size: 30, gap: 2.5, rot: 14 } });
  // the downtown keeps going north of the old map edge
  const cityNorth = smoothPts(wobble(OP([[800, -260], [1060, -300], [1110, -140], [1130, 0], [760, 0], [740, -120]]), 6, 3));
  area('city', 'city', cityNorth, { pat: { id: 'blk', size: 34, gap: 2.5, rot: -6 } });

  const airport = OP([[760, 560], [1010, 470], [1110, 720], [860, 820]]);
  area('city', 'airport', airport);

  const islandDefs = [
    OP([[1330, 150], [1440, 120], [1500, 170], [1420, 230], [1340, 220]]),
    OP([[1450, 330], [1560, 300], [1600, 360], [1520, 410], [1440, 390]]),
    OP([[1320, 470], [1400, 440], [1440, 500], [1380, 560], [1310, 530]]),
    OP([[1560, 520], [1650, 500], [1680, 560], [1610, 600], [1550, 580]]),
    OP([[1330, 860], [1430, 820], [1500, 860], [1470, 930], [1380, 960], [1320, 920]]),
    OP([[1560, 790], [1650, 760], [1700, 820], [1660, 900], [1580, 880]]),
    OP([[1440, 990], [1560, 960], [1620, 1010], [1560, 1100], [1430, 1090]]),
    // new islands north
    [[3980, 600], [4120, 560], [4200, 640], [4100, 720], [3990, 700]],
    [[4050, 980], [4180, 940], [4240, 1010], [4150, 1080], [4040, 1060]],
    [[3900, 220], [4040, 190], [4100, 260], [3980, 320], [3890, 290]],
  ];
  const port = smoothPts(wobble(OP([[1240, 640], [1530, 600], [1600, 650], [1560, 740], [1260, 760]]), 4, 2), true, 0.2);
  area('city', 'port', port, { halo: 26, pat: { id: 'blk', size: 34, gap: 2.5, rot: -6 }, patAlpha: 0.7, bg: PAL.port });
  const islands = islandDefs.map(p => smoothPts(wobble(p, 8, 3)));
  for (const pts of islands) area('city', 'island', pts, { halo: 26, pat: { id: 'blk3', size: 40, gap: 3, rot: 28 }, patAlpha: 0.45, bg: PAL.snow });

  const barrierBeach = smoothPts(wobble([[4570, -40], [4600, -40], [4650, 300], [4630, 900], [4650, 1500], [4660, 1750], [4650, 2000], [4590, 2220], [4570, 2200], [4620, 2000], [4630, 1750], [4600, 1500], [4600, 900], [4610, 300]], 3, 2));
  const barrier = smoothPts(wobble([[4480, -40], [4570, -40], [4600, 300], [4580, 900], [4600, 1500], [4630, 1750], [4620, 2000], [4570, 2200], [4520, 2240], [4540, 2000], [4545, 1750], [4520, 1500], [4500, 900], [4510, 300]], 5, 3));
  areas.push({ terrain: 'beach', style: 'beach', pts: barrierBeach, halo: 26 });
  area('city', 'city', barrier, { pat: { id: 'blk', size: 34, gap: 2.5, rot: -6 } });

  // ---------- rivers + canals (water lines) ----------
  const riverOld = OP([[0, 420], [200, 400], [380, 430], [560, 470], [700, 440], [820, 420], [960, 380], [1140, 420]]);
  const river = smoothPts([[-40, 1520], [380, 1590], [860, 1540], [1360, 1660], [1860, 1610], [2300, 1710], [2600, 1700], ...riverOld], false);
  line('river', 16, river, { terrain: 'water' });
  const north = smoothPts([[1300, 450], [1520, 780], [1700, 980], [1980, 1100], [2300, 1350], [2560, 1560], [2780, 1720]], false);
  line('river', 12, north, { terrain: 'water' });
  line('river', 12, smoothPts([[2250, 2000], [2500, 1900], [2900, 1800], [3180, 1740]], false), { terrain: 'water' });
  line('canal', 10, smoothPts(OP([[980, 520], [1020, 560], [1060, 600], [1100, 620]]), false), { terrain: 'water' });
  line('canal', 10, smoothPts(OP([[1000, 820], [1060, 840], [1120, 860], [1180, 900]]), false), { terrain: 'water' });

  // ---------- causeways ----------
  for (const [x1, y1, x2, y2] of [[1160, 190, 1335, 185], [1440, 180, 1745, 160], [1180, 360, 1450, 360], [1600, 360, 1760, 380],
    [1220, 500, 1315, 500], [1440, 500, 1555, 545], [1680, 560, 1765, 560], [1230, 870, 1330, 890], [1500, 880, 1565, 830]]) {
    line('causeway', 5, [O([x1, y1]), O([x2, y2])]);
  }
  line('causeway', 5, [[3600, 640], [3990, 650]]);
  line('causeway', 5, [[4200, 640], [4500, 640]]);
  line('causeway', 5, [[3850, 1040], [4050, 1020]]);
  line('causeway', 5, [[4100, 260], [4500, 250]]);

  // ---------- highways ----------
  const hw = [
    [[-40, 2300], [800, 2200], [1700, 2150], [2400, 2120], ...OP([[0, 760], [300, 690], [520, 600], [720, 520], [900, 420], [1050, 300], [1160, 190]])],
    [[2500, -40], [2600, 400], [2780, 900], ...OP([[150, 0], [230, 200], [330, 420], [460, 620], [620, 860], [760, 1080]]), [3600, 2740]],
    [[3600, 700], [3700, 1000], ...OP([[960, 0], [990, 200], [1020, 420], [1080, 640], [1120, 860], [1150, 1080]]), [3940, 2740]],
    [[-40, 1300], [700, 1250], [1400, 1200], [2100, 1170], [2500, 1300], ...OP([[0, 300], [300, 330], [600, 360], [900, 360], [1180, 360]])],
    [[1100, -40], [1180, 600], [1180, 1000]],
  ];
  for (const p of hw) line('hwy', 10, smoothPts(p, false, 0.5, 8));

  // ---------- minor roads (seeded wanderers) ----------
  const RR = rng(seed + 11);
  for (let i = 0; i < 70; i++) {
    let x = 60 + RR() * 3500, y = 60 + RR() * 2580;
    if (x > OX + 650 && y > OY) { i--; continue; } // keep the old downtown area as drawn
    let ang = RR() * Math.PI * 2;
    const pts = [[x, y]];
    for (let k = 0; k < 4 + Math.floor(RR() * 3); k++) {
      ang += (RR() - 0.5) * 0.8; x += 80 * Math.cos(ang); y += 80 * Math.sin(ang); pts.push([x, y]);
    }
    line('road', 3, smoothPts(pts, false));
  }

  // ---------- decorations ----------
  const DR = rng(seed + 99);
  const trees = [];
  for (let y = 20; y < H; y += 26) for (let x = 20 + ((y / 26) % 2) * 13; x < W; x += 30) {
    if (DR() < 0.62) continue; // sparse
    trees.push([Math.round(x + (DR() - 0.5) * 22), Math.round(y + (DR() - 0.5) * 18)]);
  }
  const palms = [];
  const palmRegions = [[OX + 1720, OY + 0, OX + 1880, OY + 900, 40], [OX + 1300, OY + 120, OX + 1690, OY + 1000, 25], [OX + 20, OY + 480, OX + 260, OY + 640, 15],
    [4480, 0, 4660, 1300, 40], [3880, 160, 4260, 1100, 30]];
  for (const [x0, y0, x1, y1, n] of palmRegions) for (let i = 0; i < n; i++) palms.push([Math.round(x0 + DR() * (x1 - x0)), Math.round(y0 + DR() * (y1 - y0))]);
  const specks = [];
  for (let i = 0; i < 3200; i++) specks.push([Math.round(DR() * W), Math.round(DR() * H), Math.round((0.8 + DR() * 1.2) * 10) / 10]);
  const towers = [[1010, 240, 40, 30], [1060, 260, 30, 40], [1020, 300, 50, 26], [1080, 310, 34, 34], [1040, 200, 30, 30]].map(([x, y, w, h]) => [x + OX, y + OY, w, h]);
  const runways = [0, 1, 2].map(k => [800 + k * 40 + OX, 640 + k * 30 + OY, 1020 + k * 20 + OX, 640 + k * 60 + OY]);

  return { w: W, h: H, seed, OX, OY, areas, lines, deco: { trees, palms, specks, towers, swamp, runways } };
}

// ---------- default map.json content (labels, tiers, footprint, spawn spots) ----------
export const DEFAULT_TIERS = [
  { id: 'city', name: 'City', size: 64, font: 'Barlow Semi Condensed', weight: 500, color: 'rgba(255,255,255,0.9)', spacing: 22, stroke: '', shadow: true },
  { id: 'dist', name: 'District / county', size: 50, font: 'Barlow Semi Condensed', weight: 800, color: '#ffffff', spacing: 1, stroke: '#1f2a3a', shadow: true },
  { id: 'hood', name: 'Neighborhood', size: 26, font: 'Barlow Semi Condensed', weight: 700, color: '#2d3a52', spacing: 2, stroke: '' },
  { id: 'mark', name: 'Landmark', size: 18, font: 'Barlow Semi Condensed', weight: 600, color: '#4a5670', spacing: 1, stroke: '' },
];

export const DEFAULT_LABELS = [
  ['YULETIDA', 'city', 249, 145], ['CANDY CANE COUNTY', 'dist', 1465, 497],
  ['FROSTBURG', 'dist', 1180 - OX, 1220 - OY, true], ['NORTH POLE PORT', 'dist', 3420 - OX, 500 - OY, true],
  ['Peppermint Pines', 'hood', 700 - OX, 2200 - OY, true],
  ['Pinecone Hollow', 'hood', 2270 - OX, 1170 - OY, true], ['Lake Mistletoe', 'mark', 1220 - OX, 460 - OY, true], ['Cocoa Flats', 'hood', 2300 - OX, 2350 - OY, true],
  ['Sugarplum Woods', 'hood', 2000 - OX, 400 - OY, true], ['Krampus Ridge', 'hood', 2900 - OX, 560 - OY, true], ['Frostbite Lake', 'mark', 2060 - OX, 2000 - OY, true],
  ['Snowglobe Isle', 'mark', 4100 - OX, 640 - OY, true],
].map(([text, tier, x, y], i) => ({ id: `l${i + 1}`, text, tier, x: Math.round(x + OX), y: Math.round(y + OY) }));

// The 25 spots from the reference frames (old screen coords), then a few more, all inside the default footprint.
const SPOTS = [[560, 120], [660, 260], [1300, 290], [1400, 170], [1510, 355], [110, 555], [420, 560], [1350, 415], [1610, 560], [420, 850],
  [300, 1010], [1400, 690], [1410, 890], [650, 930], [1630, 820], [1290, 610], [200, 200], [1790, 150], [1800, 400], [1785, 640],
  [1765, 860], [190, 930], [470, 380], [290, 420], [120, 730], [900, 180], [1080, 520], [760, 700], [1180, 960], [1560, 980], [330, 640], [990, 860]];
const SPOT_NAMES = ['Snowdrift Lumber Mill', 'Frosty Pines Lodge', 'Jingle Port Warehouse', 'Candy Cane Marina', 'Sugarplum Cove', 'Gumdrop Island Hut',
  'Reindeer Games Arcade', 'Mistletoe Pier', 'Peppermint Point', 'Holly Hills Garage', 'Yule Log Cabin', 'Tinsel Docks', 'Gumdrop Keys Motel',
  'Tinsel Heights Bakery', 'Snowglobe Lighthouse', 'Eggnog Boathouse', 'Pinecone Ranger Station', 'North Beach Surf Shack', 'Sleigh Bell Boardwalk',
  'Cocoa Beach Club', 'Stocking Point Bait Shop', 'Fruitcake Farm', 'Frozen Lake Ice Shack', 'Chestnut Roastery', 'West Isle Chapel',
  'Downtown Toy Depot', 'Airport Hangar 3', 'Ornament Outlet Mall', 'South Side Ugly Sweater Co.', 'Wrapping Paper Plant', 'Snowman Storage Units', 'Gingerbread Lofts'];
export const DEFAULT_SPAWNS = SPOTS.map(([x, y], i) => ({ id: `s${i + 1}`, n: i + 1, name: SPOT_NAMES[i], x: x + OX, y: y + OY }));
export const DEFAULT_FOOTPRINT = { cx: OX + 960, cy: OY + 540, zoom: 1 };
