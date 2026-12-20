// Draws the Yuletida world onto a 2D canvas context whose transform maps world units to pixels.
// Shared by the TV MapView and the map editor.
import { PAL } from '/src/map/world.js';
import { T } from '/src/map/grid.js';
import { GANGS, GANG_COLOR } from '/shared/icons.js';

const TYPE_NAMES = ['snow', 'forest', 'water', 'beach', 'city'];
const patCache = new Map();

function blockTile(size, gap, bg = PAL.city, col = PAL.block) {
  const k = 4; // px per world unit inside the tile
  const c = document.createElement('canvas');
  c.width = c.height = Math.round(size * k);
  const g = c.getContext('2d');
  g.scale(k, k);
  g.fillStyle = PAL.road; g.fillRect(0, 0, size, size);
  g.fillStyle = bg; g.fillRect(gap, gap, size - 2 * gap, size - 2 * gap);
  g.fillStyle = col;
  g.fillRect(gap + 3, gap + 3, (size - 2 * gap) / 2 - 3, size - 2 * gap - 6);
  g.fillRect(size / 2 + 1, gap + 3, (size - 2 * gap) / 2 - 4, (size - 2 * gap) / 2 - 3);
  return { c, k };
}
function pattern(ctx, pat, bg) {
  const key = `${pat.size}|${pat.gap}|${bg || ''}`;
  let t = patCache.get(key);
  if (!t) { t = blockTile(pat.size, pat.gap, bg || PAL.city); patCache.set(key, t); }
  const p = ctx.createPattern(t.c, 'repeat');
  p.setTransform(new DOMMatrix().rotate(pat.rot).scale(1 / t.k));
  return p;
}

function pathOf(pts, closed = true) {
  const p = new Path2D();
  p.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
  if (closed) p.closePath();
  return p;
}
const pathMemo = new WeakMap();
const P = (obj, closed) => { let p = pathMemo.get(obj); if (!p) { p = pathOf(obj.pts, closed); pathMemo.set(obj, p); } return p; };

/** Cells of the grid with a given value, as one Path2D of rectangles (row runs merged). */
function cellsPath(grid, arr, value, x0 = 0, y0 = 0, x1 = Infinity, y1 = Infinity) {
  const { cols, rows, cell } = grid;
  const p = new Path2D();
  const r0 = Math.max(0, Math.floor(y0 / cell)), r1 = Math.min(rows - 1, Math.floor(y1 / cell));
  const c0 = Math.max(0, Math.floor(x0 / cell)), c1 = Math.min(cols - 1, Math.floor(x1 / cell));
  let any = false;
  for (let r = r0; r <= r1; r++) {
    let start = -1;
    for (let c = c0; c <= c1 + 1; c++) {
      const on = c <= c1 && arr[r * cols + c] === value;
      if (on && start < 0) start = c;
      if (!on && start >= 0) { p.rect(start * cell - 0.3, r * cell - 0.3, (c - start) * cell + 0.6, cell + 0.6); start = -1; any = true; }
    }
  }
  return any ? p : null;
}

/**
 * Draw the world. view = world rect being drawn (for culling): {x0,y0,x1,y1}.
 * opts: { turf: bool, wipedGrey: [gang], labels: bool, tiers, labelList, hideLabelIds }
 */
export function drawWorld(ctx, world, grid, opts = {}) {
  const v = opts.view || { x0: 0, y0: 0, x1: world.w, y1: world.h };
  const inView = (x, y, m = 40) => x > v.x0 - m && x < v.x1 + m && y > v.y0 - m && y < v.y1 + m;

  // sea
  const g = ctx.createRadialGradient(world.w * 0.75, world.h * 0.45, 0, world.w * 0.75, world.h * 0.45, world.w * 0.6);
  g.addColorStop(0, PAL.water2); g.addColorStop(1, PAL.water);
  ctx.fillStyle = g;
  ctx.fillRect(v.x0 - 10, v.y0 - 10, v.x1 - v.x0 + 20, v.y1 - v.y0 + 20);

  // shallow halos
  ctx.save();
  ctx.globalAlpha = 0.5; ctx.strokeStyle = PAL.shallow; ctx.lineJoin = 'round';
  for (const a of world.areas) if (a.halo) { ctx.lineWidth = a.halo; ctx.stroke(P(a, true)); }
  ctx.restore();

  for (const a of world.areas) drawArea(ctx, a);

  // swamp ellipses inside the big lakes
  ctx.fillStyle = PAL.snow2;
  for (const [x, y, rx, ry] of world.deco.swamp) { if (!inView(x, y)) continue; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); }

  // editor terrain overrides
  if (grid) drawOverrides(ctx, grid, v);

  // trees (only where the effective terrain is forest)
  if (grid) {
    for (const [x, y] of world.deco.trees) {
      if (!inView(x, y) || grid.terrain[grid.idx(x, y)] !== T.forest) continue;
      ctx.fillStyle = PAL.tree;
      ctx.beginPath(); ctx.moveTo(x, y - 9); ctx.lineTo(x + 6, y + 2); ctx.lineTo(x - 6, y + 2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.moveTo(x, y - 9); ctx.lineTo(x + 2.5, y - 4.5); ctx.lineTo(x - 2.5, y - 4.5); ctx.closePath(); ctx.fill();
    }
  }

  // water lines
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const l of world.lines) if (l.terrain === 'water') { ctx.strokeStyle = PAL.water; ctx.lineWidth = l.w; ctx.stroke(P(l, false)); }

  // downtown towers
  for (const [x, y, w, h] of world.deco.towers) { ctx.fillStyle = PAL.tower; ctx.fillRect(x, y, w, h); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h); }

  // roads
  for (const l of world.lines) {
    if (l.terrain) continue;
    const p = P(l, false);
    if (l.style === 'hwy') {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 10; ctx.stroke(p);
      ctx.strokeStyle = PAL.hwy; ctx.lineWidth = 6; ctx.stroke(p);
    } else if (l.style === 'causeway') {
      ctx.lineCap = 'butt'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.stroke(p); ctx.lineCap = 'round';
    } else {
      ctx.globalAlpha = 0.9; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke(p); ctx.globalAlpha = 1;
    }
  }

  // palms
  ctx.strokeStyle = PAL.palm; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (const [x, y] of world.deco.palms) {
    if (!inView(x, y)) continue;
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x - 5, y - 3); ctx.moveTo(x, y); ctx.lineTo(x + 5, y - 3);
    ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 4); ctx.moveTo(x, y); ctx.lineTo(x + 4, y + 4);
    ctx.moveTo(x, y); ctx.lineTo(x, y - 6);
    ctx.stroke();
  }
  ctx.fillStyle = '#fff';
  for (const [x, y] of world.deco.palms) { if (!inView(x, y)) continue; ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill(); }

  // snow specks
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  for (const [x, y, r] of world.deco.specks) { if (!inView(x, y, 4)) continue; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }

  if (opts.turf !== false && grid) drawTurf(ctx, grid, v, opts.wipedGrey || []);
  if (opts.labels !== false && opts.labelList) drawLabels(ctx, opts.labelList, opts.tiers || [], opts.hideLabelIds);
}

function drawArea(ctx, a) {
  const p = P(a, true);
  switch (a.style) {
    case 'beach': ctx.fillStyle = PAL.beach; ctx.fill(p); break;
    case 'land': ctx.fillStyle = PAL.snow; ctx.fill(p); break;
    case 'forest': ctx.fillStyle = PAL.forest; ctx.fill(p); break;
    case 'water': ctx.fillStyle = PAL.water; ctx.fill(p); break;
    case 'lake': ctx.fillStyle = PAL.ice; ctx.fill(p); ctx.strokeStyle = PAL.iceEdge; ctx.lineWidth = 3; ctx.stroke(p); break;
    case 'city': ctx.fillStyle = pattern(ctx, a.pat); ctx.fill(p); break;
    case 'isle': case 'island': case 'port':
      ctx.fillStyle = a.bg || PAL.snow; ctx.fill(p);
      if (a.style !== 'port') { ctx.strokeStyle = PAL.beach; ctx.lineWidth = a.style === 'isle' ? 5 : 6; ctx.stroke(p); }
      ctx.save(); ctx.globalAlpha = a.patAlpha ?? 0.5; ctx.fillStyle = pattern(ctx, a.pat); ctx.fill(p); ctx.restore();
      break;
    case 'airport':
      ctx.fillStyle = PAL.airport; ctx.fill(p); ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.stroke(p);
      break;
  }
  if (a.style === 'airport') {
    // runways are drawn relative to the airport polygon
    const [ax, ay] = a.pts[0];
    ctx.strokeStyle = '#eef1f6'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      ctx.beginPath(); ctx.moveTo(ax + 40 + k * 40, ay + 80 + k * 30); ctx.lineTo(ax + 260 + k * 20, ay + 80 + k * 60); ctx.stroke();
    }
  }
}

function drawOverrides(ctx, grid, v) {
  if (!grid.over.some(x => x)) return;
  for (let t = 0; t < TYPE_NAMES.length; t++) {
    const p = cellsPath(grid, grid.over, t + 1, v.x0, v.y0, v.x1, v.y1);
    if (!p) continue;
    const name = TYPE_NAMES[t];
    if (name === 'city') ctx.fillStyle = pattern(ctx, { size: 34, gap: 2.5, rot: -6 });
    else ctx.fillStyle = { snow: PAL.snow, forest: PAL.forest, water: PAL.water, beach: PAL.beach }[name];
    ctx.fill(p);
  }
}

/** Turf: translucent gang fill (alpha .28) + a thin solid edge along cell boundaries. */
export function drawTurf(ctx, grid, v, wipedGrey = []) {
  const { cols, rows, cell, turf } = grid;
  if (!turf.some(x => x)) return;
  const colorOf = k => (wipedGrey.includes(GANGS[k - 1]) ? '#8a8f9c' : GANG_COLOR[GANGS[k - 1]]);
  // fill: a 1px-per-cell canvas, scaled up with smoothing for soft edges
  const c = document.createElement('canvas');
  c.width = cols; c.height = rows;
  const g = c.getContext('2d');
  const img = g.createImageData(cols, rows);
  const rgb = {};
  for (let k = 1; k <= 5; k++) { const h = colorOf(k); rgb[k] = [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  for (let i = 0; i < turf.length; i++) {
    const k = turf[i];
    if (!k) continue;
    const o = i * 4;
    img.data[o] = rgb[k][0]; img.data[o + 1] = rgb[k][1]; img.data[o + 2] = rgb[k][2]; img.data[o + 3] = 72; // ~0.28
  }
  g.putImageData(img, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(c, 0, 0, cols * cell, rows * cell);
  ctx.restore();
  // edges
  ctx.save();
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  for (let k = 1; k <= 5; k++) {
    const p = new Path2D();
    let any = false;
    for (let r = 0; r < rows; r++) for (let cc = 0; cc < cols; cc++) {
      const i = r * cols + cc;
      if (turf[i] !== k) continue;
      const x = cc * cell, y = r * cell;
      if (x < v.x0 - cell || x > v.x1 + cell || y < v.y0 - cell || y > v.y1 + cell) continue;
      if (cc + 1 >= cols || turf[i + 1] !== k) { p.moveTo(x + cell, y); p.lineTo(x + cell, y + cell); any = true; }
      if (cc === 0 || turf[i - 1] !== k) { p.moveTo(x, y); p.lineTo(x, y + cell); any = true; }
      if (r + 1 >= rows || turf[i + cols] !== k) { p.moveTo(x, y + cell); p.lineTo(x + cell, y + cell); any = true; }
      if (r === 0 || turf[i - cols] !== k) { p.moveTo(x, y); p.lineTo(x + cell, y); any = true; }
    }
    if (any) { ctx.strokeStyle = colorOf(k); ctx.globalAlpha = 0.85; ctx.stroke(p); }
  }
  ctx.restore();
}

export function labelFont(t) { return `${t.weight || 700} ${t.size}px '${t.font || 'Barlow Semi Condensed'}', sans-serif`; }

export function drawLabels(ctx, labels, tiers, hide) {
  const byId = Object.fromEntries(tiers.map(t => [t.id, t]));
  for (const l of labels) {
    if (hide?.has?.(l.id)) continue;
    const t = byId[l.tier] || tiers[tiers.length - 1];
    if (!t) continue;
    ctx.save();
    ctx.font = labelFont(t);
    ctx.letterSpacing = `${t.spacing || 0}px`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (t.shadow) { ctx.shadowColor = 'rgba(30,50,80,0.35)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 3; }
    if (t.stroke) {
      ctx.lineWidth = Math.max(3, t.size / 14);
      ctx.strokeStyle = t.stroke; ctx.lineJoin = 'round';
      ctx.strokeText(l.text, l.x + (t.spacing || 0) / 2, l.y);
      ctx.shadowColor = 'transparent';
    }
    ctx.fillStyle = t.color || '#fff';
    ctx.fillText(l.text, l.x + (t.spacing || 0) / 2, l.y);
    ctx.restore();
  }
}
