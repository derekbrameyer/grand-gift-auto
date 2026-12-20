// Region grid: the world rasterized into 8-unit cells, with terrain + road layers,
// the two flood fills (Fill, Fill to terrain boundary), turf Erase, and RLE encode/decode.
import { TERRAINS } from './world.js';

export const T = Object.fromEntries(TERRAINS.map((t, i) => [t, i])); // snow 0, forest 1, water 2, beach 3, city 4

/** Rasterize the base world: { cols, rows, cell, base: Uint8Array terrain idx, road: Uint8Array } */
export function rasterize(world, cell = 8) {
  const cols = Math.ceil(world.w / cell), rows = Math.ceil(world.h / cell);
  const base = new Uint8Array(cols * rows).fill(T.water);
  const road = new Uint8Array(cols * rows);

  for (const a of world.areas) {
    fillPoly(a.pts, cols, rows, cell, i => { base[i] = T[a.terrain]; });
    if (a.pat && a.style === 'city') cityStreets(a, cols, rows, cell, road);
  }
  for (const l of world.lines) {
    if (l.terrain === 'water') strokeLine(l.pts, l.w / 2 + cell * 0.35, cols, rows, cell, i => { base[i] = T.water; road[i] = 0; });
  }
  for (const l of world.lines) {
    if (l.terrain) continue;
    strokeLine(l.pts, l.w / 2 + cell / 2, cols, rows, cell, i => { road[i] = 1; });
  }
  return { cols, rows, cell, base, road };
}

function fillPoly(pts, cols, rows, cell, set) {
  let y0 = Infinity, y1 = -Infinity;
  for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const r0 = Math.max(0, Math.floor(y0 / cell)), r1 = Math.min(rows - 1, Math.ceil(y1 / cell));
  const xs = [];
  for (let r = r0; r <= r1; r++) {
    const y = (r + 0.5) * cell;
    xs.length = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y)) xs.push(xi + ((y - yi) * (xj - xi)) / (yj - yi));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c0 = Math.max(0, Math.ceil(xs[k] / cell - 0.5)), c1 = Math.min(cols - 1, Math.floor(xs[k + 1] / cell - 0.5));
      for (let c = c0; c <= c1; c++) set(r * cols + c);
    }
  }
}

function strokeLine(pts, rad, cols, rows, cell, set) {
  for (let s = 0; s + 1 < pts.length; s++) {
    const [ax, ay] = pts[s], [bx, by] = pts[s + 1];
    const c0 = Math.max(0, Math.floor((Math.min(ax, bx) - rad) / cell)), c1 = Math.min(cols - 1, Math.floor((Math.max(ax, bx) + rad) / cell));
    const r0 = Math.max(0, Math.floor((Math.min(ay, by) - rad) / cell)), r1 = Math.min(rows - 1, Math.floor((Math.max(ay, by) + rad) / cell));
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const px = (c + 0.5) * cell, py = (r + 0.5) * cell;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L));
      const qx = ax + t * dx - px, qy = ay + t * dy - py;
      if (qx * qx + qy * qy <= rad * rad) set(r * cols + c);
    }
  }
}

function cityStreets(a, cols, rows, cell, road) {
  const { size, gap, rot } = a.pat;
  const th = (-rot * Math.PI) / 180, cs = Math.cos(th), sn = Math.sin(th);
  const lim = gap + cell * 0.45;
  fillPoly(a.pts, cols, rows, cell, i => {
    const px = ((i % cols) + 0.5) * cell, py = (Math.floor(i / cols) + 0.5) * cell;
    const u = px * cs - py * sn, v = px * sn + py * cs; // into pattern space
    const mu = ((u % size) + size) % size, mv = ((v % size) + size) % size;
    if (Math.min(mu, size - mu) < lim || Math.min(mv, size - mv) < lim) road[i] = 1;
  });
}

// ---------- RLE: "v:n,v:n,..." (runs of a single byte value) ----------
export function rleEncode(arr) {
  if (!arr || !arr.length) return '';
  let out = [], v = arr[0], n = 0, any = false;
  for (let i = 0; i < arr.length; i++) {
    if (arr[i]) any = true;
    if (arr[i] === v) n++;
    else { out.push(`${v}:${n}`); v = arr[i]; n = 1; }
  }
  out.push(`${v}:${n}`);
  return any ? out.join(',') : '';
}
export function rleDecode(str, len) {
  const arr = new Uint8Array(len);
  if (!str) return arr;
  let i = 0;
  for (const run of str.split(',')) {
    const [v, n] = run.split(':').map(Number);
    arr.fill(v, i, Math.min(len, i + n));
    i += n;
  }
  return arr;
}

/** The live grid: base raster + terrain overrides (0 = base, k = terrain k-1) + turf (0 = unclaimed, 1..5 = gangs). */
export class Grid {
  constructor(raster, overrides = '', turf = '') {
    Object.assign(this, { cols: raster.cols, rows: raster.rows, cell: raster.cell, base: raster.base, road: raster.road });
    const n = this.cols * this.rows;
    this.over = typeof overrides === 'string' ? rleDecode(overrides, n) : overrides;
    this.turf = typeof turf === 'string' ? rleDecode(turf, n) : turf;
    this.terrain = new Uint8Array(n);
    this.recompute();
  }
  recompute() {
    for (let i = 0; i < this.terrain.length; i++) this.terrain[i] = this.over[i] ? this.over[i] - 1 : this.base[i];
    this._memo = new Map();
  }
  idx(x, y) {
    const c = Math.floor(x / this.cell), r = Math.floor(y / this.cell);
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return -1;
    return r * this.cols + c;
  }
  center(i) { return [((i % this.cols) + 0.5) * this.cell, (Math.floor(i / this.cols) + 0.5) * this.cell]; }
  terrainAt(x, y) { const i = this.idx(x, y); return i < 0 ? 'water' : Object.keys(T)[this.terrain[i]]; }
  roadAt(x, y) { const i = this.idx(x, y); return i >= 0 && !!this.road[i]; }
  turfAt(x, y) { const i = this.idx(x, y); return i < 0 ? 0 : this.turf[i]; }
  isLand(x, y) { return this.terrainAt(x, y) !== 'water'; }

  /** Flood fill region from cell i. mode 'fill' (roads stop it) or 'boundary' (roads conduct it). */
  region(i, mode = 'fill') {
    if (i < 0) return [];
    const key = `${mode}:${i}`;
    if (this._memo.has(key)) return this._memo.get(key);
    const { cols, rows, terrain, road } = this;
    const t = terrain[i];
    const roadsBlock = mode === 'fill';
    if (roadsBlock && road[i] && t !== T.water) return [i]; // clicking a road: just that street cell
    const seen = new Uint8Array(cols * rows), out = [], stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const k = stack.pop();
      out.push(k);
      const c = k % cols, r = (k - c) / cols;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const cc = c + dc, rr = r + dr;
        if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
        const n = rr * cols + cc;
        if (seen[n] || terrain[n] !== t) continue;
        if (roadsBlock && road[n] && t !== T.water) continue;
        seen[n] = 1;
        stack.push(n);
      }
    }
    if (this._memo.size > 200) this._memo.clear();
    this._memo.set(key, out);
    return out;
  }

  /** Turf erase region: connected cells with the same turf value. */
  turfRegion(i) {
    if (i < 0 || !this.turf[i]) return [];
    const { cols, rows, turf } = this;
    const v = turf[i], seen = new Uint8Array(cols * rows), out = [], stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const k = stack.pop(); out.push(k);
      const c = k % cols, r = (k - c) / cols;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const cc = c + dc, rr = r + dr;
        if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
        const n = rr * cols + cc;
        if (!seen[n] && turf[n] === v) { seen[n] = 1; stack.push(n); }
      }
    }
    return out;
  }

  paintTerrain(cells, type) {
    const v = T[type];
    for (const i of cells) this.over[i] = this.base[i] === v ? 0 : v + 1;
    this.recompute();
  }
  paintTurf(cells, gang) { for (const i of cells) this.turf[i] = gang; }

  turfShare() {
    const counts = [0, 0, 0, 0, 0, 0];
    let land = 0;
    for (let i = 0; i < this.turf.length; i++) { if (this.terrain[i] !== T.water) land++; counts[this.turf[i]]++; }
    return { counts, land };
  }
  encode() { return { terrain: rleEncode(this.over), turf: rleEncode(this.turf) }; }
}
