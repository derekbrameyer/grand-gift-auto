// Map editor. Full-screen mode on the TV, driven by the laptop mouse.
// Works on a copy of the live grid + map; every change autosaves (debounced) except the footprint,
// which saves on "Set footprint". Undo/redo are editor-local snapshots.
import { Grid } from '/src/map/grid.js';
import { drawWorld, drawTurf, drawLabels, labelFont } from '/tv/map/render.js';
import { PAL, TERRAINS, DEFAULT_FOOTPRINT } from '/src/map/world.js';
import { GANGS, GANG_COLOR, GANG_TITLE, gangIcon, esc } from '/shared/icons.js';

const MAP_W = 1540, MAP_H = 1016, TOP = 64;
const TABS = [['terrain', 'TERRAIN'], ['labels', 'LABELS'], ['footprint', 'FOOTPRINT'], ['turf', 'TURF'], ['spawns', 'SPAWN SPOTS']];
const TERRAIN_UI = [['snow', 'Snow (land)'], ['forest', 'Forest / Park'], ['water', 'Water'], ['beach', 'Beach'], ['city', 'City blocks']];
const TERRAIN_SWATCH = { snow: '#eef2f6', forest: '#bfe3d3', water: '#3ab4e4', beach: '#f3e6c6', city: '#c3cde6' };
const FONTS = [['Barlow Semi Condensed', 500, 'Barlow Medium'], ['Barlow Semi Condensed', 600, 'Barlow SemiBold'], ['Barlow Semi Condensed', 700, 'Barlow Bold'],
  ['Barlow Semi Condensed', 800, 'Barlow ExtraBold'], ['Pricedown', 400, 'Pricedown'], ['Anton', 400, 'Anton'], ['Kaushan Script', 400, 'Kaushan Script']];

const bucketIcon = (c = '#fff') => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"><path d="M5 11l7-7 7 7-7 7z"/><path d="M19 13c1 1.5 2 2.6 2 3.6a2 2 0 0 1-4 0c0-1 1-2.1 2-3.6z" fill="${c}"/></svg>`;
const boundIcon = (c = '#fff') => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"><path d="M5 11l7-7 7 7-7 7z"/><path d="M3 21l6-3M13 21l8-4" stroke-linecap="round"/></svg>`;
const eraseIcon = (c = '#fff') => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"><path d="M4 15l8-8 6 6-6 6H8z"/><path d="M8 19h12" stroke-linecap="round"/></svg>`;
const undoSvg = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7L4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 0 12h-2" transform="translate(0 -6)"/></svg>';
const redoSvg = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 7l5 5-5 5"/><path d="M20 12H10a6 6 0 0 0 0 12h2" transform="translate(0 -6)"/></svg>';

export class Editor {
  constructor({ stage, components, host, getNet, demo, onClose }) {
    Object.assign(this, { stage, c: components, host, getNet, demo, onClose });
    if (!document.querySelector('link[href="/tv/editor/editor.css"]')) {
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/tv/editor/editor.css'; document.head.appendChild(l);
    }
    this.el = document.createElement('div');
    this.el.id = 'editor';
    this.el.className = 'hidden';
    this.el.innerHTML = `
      <div class="ehd">
        <div class="brand"><b>YULETIDA</b><span>MAP EDITOR</span></div>
        <div class="tabs">${TABS.map(([id, l]) => `<button data-tab="${id}">${l}</button>`).join('')}</div>
        <div class="right"><button class="ur" data-undo title="Undo (Ctrl+Z)">${undoSvg}</button><button class="ur" data-redo title="Redo (Ctrl+Shift+Z)">${redoSvg}</button>
          <span class="saved">Saved \u00b7 map.json</span><button class="close">\u2715 CLOSE</button></div>
      </div>
      <div class="emap"><canvas class="cv-base"></canvas><canvas class="cv-over"></canvas><div class="note hidden"></div><div class="alllabels hidden"></div><div class="tip hidden"></div></div>
      <div class="eside"></div>`;
    stage.appendChild(this.el);
    this.mapEl = this.el.querySelector('.emap');
    this.base = this.el.querySelector('.cv-base');
    this.over = this.el.querySelector('.cv-over');
    this.side = this.el.querySelector('.eside');
    this.tip = this.el.querySelector('.tip');
    this.savedEl = this.el.querySelector('.saved');
    this.isOpen = false;
    this.tab = 'terrain';
    this.terrainType = 'forest';
    this.tool = 'fill';
    this.gang = 1;
    this.tierSel = null;
    this.tierEdit = null;
    this.sel = null; // selected label id / spawn id
    this.hover = null;
    this.undoStack = []; this.redoStack = [];
    this.el.querySelectorAll('[data-tab]').forEach(b => (b.onclick = () => this.setTab(b.dataset.tab)));
    this.el.querySelector('[data-undo]').onclick = () => this.undo();
    this.el.querySelector('[data-redo]').onclick = () => this.redo();
    this.el.querySelector('.close').onclick = () => this.requestClose();
    this.bindMouse();
    addEventListener('keydown', e => this.onKey(e));
  }

  // ---------- open / close ----------
  open(tab) {
    const m = this.c.map;
    if (!m) return;
    this.world = m.world;
    this.grid = new Grid(m.raster, m.grid.over.slice(), m.grid.turf.slice());
    this.map = structuredClone({ tiers: m.map.tiers, labels: m.map.labels, spawns: m.map.spawns, footprint: m.map.footprint });
    this.savedFootprint = { ...this.map.footprint };
    this.undoStack = []; this.redoStack = [];
    this.dirty = false;
    this.isOpen = true;
    this.el.classList.remove('hidden');
    this.k = Math.max(1, this.c.mv.k || 1);
    this.base.width = this.over.width = Math.round(MAP_W * this.k);
    this.base.height = this.over.height = Math.round(MAP_H * this.k);
    this.tierSel = this.map.tiers[2]?.id || this.map.tiers[0]?.id;
    this.prerender();
    this.setTab(tab || this.tab);
    this.setSaved(this.canSave() || this.demo ? 'Saved \u00b7 map.json' : 'View only \u00b7 open /tv?host=1');
    if (this.demo) this.demoState();
  }
  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.el.classList.add('hidden');
    this.flush();
    this.onClose?.(this.dirty);
  }
  requestClose() {
    const net = this.getNet();
    if (net && !this.demo) net.ui({ editor: false }).catch(() => this.close());
    else this.close();
  }

  canSave() { return !!this.getNet() && !this.demo && this.host; }

  // ---------- view ----------
  setTab(tab) {
    this.tab = tab;
    this.sel = null; this.hover = null; this.drag = null;
    this.el.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    const fp = this.map.footprint;
    if (tab === 'footprint') {
      const s = Math.min(MAP_W / this.world.w, MAP_H / this.world.h);
      this.v = { s, ox: this.world.w / 2 - MAP_W / 2 / s, oy: this.world.h / 2 - MAP_H / 2 / s };
    } else {
      const s = Math.max(0.3, Math.min(1.4, 0.68 * fp.zoom));
      this.v = { s, ox: fp.cx - 805 / s, oy: fp.cy - 517 / s }; // default view of the footprint
    }
    this.mapEl.className = `emap ${({ terrain: 'c-bucket', labels: 'c-text', footprint: 'c-arrow', turf: 'c-bucket', spawns: 'c-pin' })[tab]}`;
    const note = this.el.querySelector('.note');
    note.classList.toggle('hidden', tab !== 'footprint');
    note.textContent = `Whole world at ${Math.round(this.v.s * 100)}%. Drag the center point to move the footprint; the zoom slider sets its size. Everything outside never shows on the TV.`;
    this.el.querySelector('.alllabels').classList.toggle('hidden', tab !== 'labels');
    this.tip.classList.add('hidden');
    this.renderSide();
    this.drawBase();
    this.draw();
  }

  prerender() {
    const { w, h } = this.world;
    const ks = Math.min(this.k * 0.72, 8192 / w, 8192 / h);
    const c = this.pre || document.createElement('canvas');
    c.width = Math.round(w * ks); c.height = Math.round(h * ks);
    const g = c.getContext('2d');
    g.setTransform(ks, 0, 0, ks, 0, 0);
    drawWorld(g, this.world, this.grid, { view: { x0: 0, y0: 0, x1: w, y1: h }, turf: false, labels: false });
    this.pre = c; this.preK = ks;
  }
  /** Redraw just a world-space rect of the prerender (after a fill). */
  repaint(x0, y0, x1, y1) {
    const g = this.pre.getContext('2d'), ks = this.preK;
    x0 -= 24; y0 -= 24; x1 += 24; y1 += 24;
    g.save();
    g.setTransform(ks, 0, 0, ks, 0, 0);
    g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip();
    drawWorld(g, this.world, this.grid, { view: { x0, y0, x1, y1 }, turf: false, labels: false });
    g.restore();
  }

  drawBase() {
    const g = this.base.getContext('2d'), k = this.k, { s, ox, oy } = this.v;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.fillStyle = PAL.water; g.fillRect(0, 0, MAP_W, MAP_H);
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.pre, -ox * s, -oy * s, this.world.w * s, this.world.h * s);
  }

  toWorld(lx, ly) { return { x: this.v.ox + lx / this.v.s, y: this.v.oy + ly / this.v.s }; }
  toLocal(x, y) { return { x: (x - this.v.ox) * this.v.s, y: (y - this.v.oy) * this.v.s }; }

  draw() {
    if (!this.isOpen) return;
    const g = this.over.getContext('2d'), k = this.k, { s, ox, oy } = this.v;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, MAP_W, MAP_H);
    const wv = { x0: ox, y0: oy, x1: ox + MAP_W / s, y1: oy + MAP_H / s };
    const world = () => g.setTransform(k * s, 0, 0, k * s, -ox * s * k, -oy * s * k);
    const screen = () => g.setTransform(k, 0, 0, k, 0, 0);
    const tab = this.tab;

    // turf layer (stronger in the turf and spawn tabs)
    if (tab === 'turf' || tab === 'spawns') {
      world();
      drawTurf(g, this.grid, wv);
      if (tab === 'turf') { g.save(); g.globalAlpha = 0.45; drawTurf(g, this.grid, wv); g.restore(); }
    }
    // hover region preview
    if (this.hover?.cells?.length) {
      world();
      const col = tab === 'turf' ? (this.tool === 'erase' ? '#ffffff' : GANG_COLOR[GANGS[this.gang - 1]]) : TERRAIN_SWATCH[this.terrainType];
      this.drawCells(g, this.hover.cells, col, tab === 'turf' ? 0.45 : 0.85);
    }
    // labels
    world();
    g.save();
    if (tab === 'footprint') g.globalAlpha = 0.85;
    drawLabels(g, this.map.labels, this.map.tiers);
    g.restore();
    if (tab === 'labels' && this.sel) {
      const l = this.map.labels.find(x => x.id === this.sel);
      if (l) {
        const b = this.labelBox(l);
        screen();
        const p = this.toLocal(b.x0, b.y0), q = this.toLocal(b.x1, b.y1);
        g.strokeStyle = '#ffc94a'; g.lineWidth = 2; g.strokeRect(p.x - 4, p.y - 4, q.x - p.x + 8, q.y - p.y + 8);
        g.fillStyle = '#ffc94a'; g.fillRect(p.x - 9, p.y - 9, 10, 10); g.fillRect(p.x - 9, q.y - 1, 10, 10);
      }
    }
    screen();
    const fp = this.map.footprint;
    const fw = 1920 / fp.zoom, fh = 1080 / fp.zoom;
    const a = this.toLocal(fp.cx - fw / 2, fp.cy - fh / 2), b = this.toLocal(fp.cx + fw / 2, fp.cy + fh / 2);
    if (tab !== 'footprint') {
      g.setLineDash([12, 8]); g.lineWidth = 2.5; g.strokeStyle = 'rgba(60,66,80,0.75)';
      g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); g.setLineDash([]);
    } else this.drawFootprint(g, a, b);

    if (tab === 'spawns') this.drawSpawns(g);
  }

  drawCells(g, cells, color, alpha) {
    const { cols, cell } = this.grid;
    g.save(); g.fillStyle = color; g.globalAlpha = alpha;
    const p = new Path2D();
    for (const i of cells) { const c = i % cols, r = (i - c) / cols; p.rect(c * cell, r * cell, cell + 0.5, cell + 0.5); }
    g.fill(p);
    // outline: cells whose neighbor isn't in the set
    const set = this.hover.set || (this.hover.set = new Set(cells));
    const o = new Path2D();
    for (const i of cells) {
      const c = i % cols, r = (i - c) / cols, x = c * cell, y = r * cell;
      if (!set.has(i + 1) || c === cols - 1) { o.moveTo(x + cell, y); o.lineTo(x + cell, y + cell); }
      if (!set.has(i - 1) || c === 0) { o.moveTo(x, y); o.lineTo(x, y + cell); }
      if (!set.has(i + cols)) { o.moveTo(x, y + cell); o.lineTo(x + cell, y + cell); }
      if (!set.has(i - cols)) { o.moveTo(x, y); o.lineTo(x + cell, y); }
    }
    g.globalAlpha = 1; g.strokeStyle = '#fff'; g.lineWidth = 3 / this.v.s; g.lineCap = 'round'; g.stroke(o);
    g.restore();
  }

  drawFootprint(g, a, b) {
    // dim everything outside
    g.save();
    g.fillStyle = 'rgba(70,74,86,0.62)';
    g.beginPath(); g.rect(0, 0, MAP_W, MAP_H); g.rect(a.x, a.y, b.x - a.x, b.y - a.y); g.fill('evenodd');
    g.restore();
    const w = b.x - a.x, h = b.y - a.y;
    // last saved footprint
    const sf = this.savedFootprint, sw = 1920 / sf.zoom, sh = 1080 / sf.zoom;
    const sa = this.toLocal(sf.cx - sw / 2, sf.cy - sh / 2), sb = this.toLocal(sf.cx + sw / 2, sf.cy + sh / 2);
    if (Math.abs(sa.x - a.x) > 1 || Math.abs(sa.y - a.y) > 1 || Math.abs(sb.x - b.x) > 1) {
      g.save(); g.setLineDash([6, 5]); g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 1.5; g.strokeRect(sa.x, sa.y, sb.x - sa.x, sb.y - sa.y);
      g.font = "700 12px 'Barlow Semi Condensed'"; g.fillStyle = '#fff'; g.letterSpacing = '1.5px'; g.fillText('LAST SAVED FOOTPRINT', sa.x + 6, sb.y + 14); g.restore();
    }
    // top bar zone + chat zone (stage-proportional)
    g.save();
    g.fillStyle = 'rgba(40,44,56,0.55)'; g.fillRect(a.x, a.y, w, h * 88 / 1080);
    g.font = "800 12px 'Barlow Semi Condensed'"; g.letterSpacing = '2px'; g.fillStyle = '#fff'; g.fillText('TOP BAR ZONE', a.x + 10, a.y + h * 88 / 1080 / 2 + 4);
    const cz = { x: a.x + w * (1 - 570 / 1920), y: a.y + h * (1 - 230 / 1080), w: w * 540 / 1920, h: h * 200 / 1080 };
    g.fillStyle = 'rgba(40,44,56,0.45)'; g.fillRect(cz.x, cz.y, cz.w, cz.h);
    g.setLineDash([4, 4]); g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1; g.strokeRect(cz.x, cz.y, cz.w, cz.h); g.setLineDash([]);
    g.fillText('CHAT POP-UPS', cz.x + 8, cz.y + 18);
    // the box
    g.strokeStyle = '#ffc94a'; g.lineWidth = 3; g.strokeRect(a.x, a.y, w, h);
    g.font = "800 15px 'Barlow Semi Condensed'"; g.letterSpacing = '1px';
    const lab = 'TV FOOTPRINT \u00b7 16:9 \u00b7 3840 \u00d7 2160';
    const tw = g.measureText(lab).width + 20;
    g.fillStyle = '#ffc94a'; g.fillRect(a.x, a.y - 34, tw, 28);
    g.fillStyle = '#1b1f2a'; g.fillText(lab, a.x + 10, a.y - 15);
    // crosshair + center handle
    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    g.strokeStyle = 'rgba(255,201,74,0.55)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(a.x, cy); g.lineTo(b.x, cy); g.moveTo(cx, a.y); g.lineTo(cx, b.y); g.stroke();
    g.beginPath(); g.arc(cx, cy, 26, 0, Math.PI * 2); g.fillStyle = 'rgba(27,31,42,0.85)'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#ffc94a'; g.stroke();
    g.beginPath(); g.arc(cx, cy, 6, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
    g.restore();
    this.fpHandle = { x: cx, y: cy, a, b };
  }

  drawSpawns(g) {
    for (const sp of this.map.spawns) {
      const p = this.toLocal(sp.x, sp.y);
      if (p.x < -20 || p.y < -20 || p.x > MAP_W + 20 || p.y > MAP_H + 20) continue;
      const t = this.grid.turfAt(sp.x, sp.y);
      const col = t ? GANG_COLOR[GANGS[t - 1]] : '#6b7385';
      const on = sp.id === this.sel;
      g.save();
      if (on) { g.beginPath(); g.arc(p.x, p.y, 25, 0, Math.PI * 2); g.fillStyle = 'rgba(255,201,74,0.35)'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#ffc94a'; g.stroke(); }
      g.beginPath(); g.arc(p.x, p.y, 17, 0, Math.PI * 2); g.fillStyle = col; g.fill(); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke();
      g.font = "800 14px 'Barlow Semi Condensed'"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
      g.fillText(String(sp.n), p.x, p.y + 1);
      if (on) {
        g.font = "800 15px 'Barlow Semi Condensed'"; const lab = `SPOT ${sp.n}`; const tw = g.measureText(lab).width + 16;
        g.fillStyle = '#ffc94a'; g.fillRect(p.x + 24, p.y - 14, tw, 28); g.fillStyle = '#1b1f2a'; g.textAlign = 'left'; g.fillText(lab, p.x + 32, p.y + 1);
      }
      g.restore();
    }
    if (this.ghost) {
      const p = this.ghost;
      g.save();
      g.setLineDash([4, 3]); g.strokeStyle = '#fff'; g.lineWidth = 2;
      g.beginPath(); g.arc(p.x, p.y, 17, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      g.translate(p.x + 6, p.y - 44); g.scale(1.25, 1.25);
      g.fillStyle = '#1b1f2a'; g.fill(new Path2D('M12 22s7-7.5 7-12.5a7 7 0 0 0-14 0C5 14.5 12 22 12 22z'));
      g.fillStyle = '#fff'; g.beginPath(); g.arc(12, 9.5, 2.6, 0, Math.PI * 2); g.fill();
      g.restore();
    }
  }

  labelBox(l) {
    const t = this.map.tiers.find(x => x.id === l.tier) || this.map.tiers[this.map.tiers.length - 1];
    const g = this.over.getContext('2d');
    g.save(); g.font = labelFont(t); g.letterSpacing = `${t.spacing || 0}px`;
    const w = g.measureText(l.text).width; g.restore();
    return { x0: l.x - w / 2, x1: l.x + w / 2, y0: l.y - t.size * 0.55, y1: l.y + t.size * 0.55 };
  }

  // ---------- sidebar ----------
  renderSide() {
    const s = this.side, tab = this.tab;
    if (tab === 'terrain') {
      s.innerHTML = `<h4>TERRAIN TYPE</h4>${TERRAIN_UI.map(([id, l]) => `<button class="opt ${this.terrainType === id ? 'on' : ''}" data-t="${id}"><span class="sw" style="background:${TERRAIN_SWATCH[id]}"></span><span class="tx">${l}</span></button>`).join('')}
        <h4 style="margin-top:22px">TOOL</h4>
        <button class="opt ${this.tool === 'fill' ? 'on' : ''}" data-tool="fill">${bucketIcon(this.tool === 'fill' ? '#ffc94a' : '#fff')}<span class="tx">Fill<small>One area. Roads, coast and terrain edges stop the fill.</small></span></button>
        <button class="opt ${this.tool === 'boundary' ? 'on' : ''}" data-tool="boundary">${boundIcon(this.tool === 'boundary' ? '#ffc94a' : '#fff')}<span class="tx">Fill to terrain boundary<small>Ignores roads. Fills to the next terrain edge.</small></span></button>`;
      s.querySelectorAll('[data-t]').forEach(b => (b.onclick = () => { this.terrainType = b.dataset.t; this.renderSide(); }));
    } else if (tab === 'turf') {
      const { counts, land } = this.footprintShare();
      s.innerHTML = `<h4>GANG <small>share of the TV footprint</small></h4>${GANGS.map((g, i) => {
        const pc = land ? Math.round(counts[i + 1] / land * 100) : 0;
        return `<button class="gang ${this.gang === i + 1 && this.tool !== 'erase' ? 'on' : ''}" data-g="${i + 1}"><span class="gi" style="background:${GANG_COLOR[g]}">${gangIcon(g, '#fff', 22)}</span><span class="gt"><b>${g}</b><span class="bar"><i style="width:${pc}%;background:${GANG_COLOR[g]}"></i></span></span><span class="pc">${pc}%</span></button>`;
      }).join('')}
        <h4 style="margin-top:22px">TOOL</h4>
        <button class="opt ${this.tool === 'fill' ? 'on' : ''}" data-tool="fill">${bucketIcon(this.tool === 'fill' ? '#ffc94a' : '#fff')}<span class="tx">Fill<small>One block. Roads, coast and terrain edges stop the fill.</small></span></button>
        <button class="opt ${this.tool === 'boundary' ? 'on' : ''}" data-tool="boundary">${boundIcon(this.tool === 'boundary' ? '#ffc94a' : '#fff')}<span class="tx">Fill to terrain boundary<small>Ignores roads. Fills to the coast, water or forest edge.</small></span></button>
        <button class="opt ${this.tool === 'erase' ? 'on' : ''}" data-tool="erase">${eraseIcon(this.tool === 'erase' ? '#ffc94a' : '#fff')}<span class="tx">Erase<small>Click a filled area to make it unclaimed again.</small></span></button>
        <p style="margin-top:14px">Anything not filled stays unclaimed.</p>`;
      s.querySelectorAll('[data-g]').forEach(b => (b.onclick = () => { this.gang = Number(b.dataset.g); if (this.tool === 'erase') this.tool = 'fill'; this.renderSide(); }));
    } else if (tab === 'labels') this.renderLabelsSide();
    else if (tab === 'footprint') this.renderFootprintSide();
    else if (tab === 'spawns') this.renderSpawnsSide();
    s.querySelectorAll('[data-tool]').forEach(b => (b.onclick = () => { this.tool = b.dataset.tool; this.renderSide(); }));
  }

  footprintShare() {
    const fp = this.map.footprint, { cols, rows, cell, turf, terrain } = this.grid;
    const fw = 1920 / fp.zoom, fh = 1080 / fp.zoom;
    const c0 = Math.max(0, Math.floor((fp.cx - fw / 2) / cell)), c1 = Math.min(cols, Math.ceil((fp.cx + fw / 2) / cell));
    const r0 = Math.max(0, Math.floor((fp.cy - fh / 2) / cell)), r1 = Math.min(rows, Math.ceil((fp.cy + fh / 2) / cell));
    const counts = [0, 0, 0, 0, 0, 0]; let land = 0;
    for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) { const i = r * cols + c; if (terrain[i] !== 2) land++; counts[turf[i]]++; }
    const claimed = counts.slice(1).reduce((a, b) => a + b, 0);
    return { counts, land: claimed || land };
  }

  renderLabelsSide() {
    const s = this.side;
    const l = this.map.labels.find(x => x.id === this.sel);
    const tiers = this.map.tiers;
    const activeTier = l ? l.tier : this.tierSel;
    const sample = id => this.map.labels.find(x => x.tier === id)?.text || 'Sample';
    s.innerHTML = `<h4>LABEL TEXT</h4>
      <input class="field" id="ltext" value="${esc(l?.text || '')}" placeholder="${l ? '' : 'Select or add a label'}" ${l ? '' : 'disabled'} maxlength="40">
      <h4 style="margin-top:22px">TIER <small>pick one \u00b7 edit or add tiers</small></h4>
      ${tiers.map(t => `<div class="tier ${t.id === activeTier ? 'on' : ''}" data-tier="${t.id}">
        <div class="th"><span class="radio"></span><span class="nm"><small>${esc(t.name)} \u00b7 ${t.size}px</small><div style="font:${t.weight || 700} ${Math.min(24, t.size)}px '${t.font}';letter-spacing:${Math.min(6, t.spacing || 0)}px">${esc(sample(t.id))}</div></span>
          <button class="ic" data-tedit="${t.id}" title="Edit tier">\u270e</button><button class="ic" data-tdel="${t.id}" title="Remove tier">\u2715</button></div>
        ${this.tierEdit === t.id ? `<div class="ed">
          <span>Name</span><input data-f="name" value="${esc(t.name)}">
          <span>Size</span><input data-f="size" type="number" min="8" max="200" value="${t.size}">
          <span>Font</span><select data-f="font">${FONTS.map(([f, w, n]) => `<option value="${f}|${w}" ${t.font === f && (t.weight || 700) === w ? 'selected' : ''}>${n}</option>`).join('')}</select>
          <span>Color</span><input data-f="color" type="color" value="${toHex(t.color)}">
          <span>Letter spacing</span><input data-f="spacing" type="number" min="0" max="40" value="${t.spacing || 0}">
        </div>` : ''}
      </div>`).join('')}
      <button class="addtier">+ ADD TIER</button>
      <p style="margin-top:16px">Click the map to add a label \u00b7 drag a label to move it \u00b7 Delete removes the selected label.</p>`;
    const inp = s.querySelector('#ltext');
    inp.oninput = () => { if (!l) return; if (!this._typing) { this.snapshot(); this._typing = true; } l.text = inp.value; this.changed(); this.renderAllLabels(); };
    inp.onblur = () => { this._typing = false; };
    s.querySelectorAll('.tier').forEach(el => (el.querySelector('.th').onclick = (e) => {
      if (e.target.closest('.ic')) return;
      const id = el.dataset.tier;
      this.tierSel = id;
      if (l && l.tier !== id) { this.snapshot(); l.tier = id; this.changed(); }
      this.renderLabelsSide(); this.renderAllLabels(); this.draw();
    }));
    s.querySelectorAll('[data-tedit]').forEach(b => (b.onclick = () => { this.tierEdit = this.tierEdit === b.dataset.tedit ? null : b.dataset.tedit; this.renderLabelsSide(); }));
    s.querySelectorAll('[data-tdel]').forEach(b => (b.onclick = () => {
      if (tiers.length <= 1) return this.c.toast.show('Keep at least one tier.', { error: true });
      this.snapshot();
      const id = b.dataset.tdel;
      this.map.tiers = tiers.filter(t => t.id !== id);
      const fallback = this.map.tiers[this.map.tiers.length - 1].id;
      for (const x of this.map.labels) if (x.tier === id) x.tier = fallback;
      if (this.tierSel === id) this.tierSel = fallback;
      this.changed(); this.renderLabelsSide(); this.renderAllLabels(); this.draw();
    }));
    s.querySelectorAll('.ed [data-f]').forEach(f => (f.onchange = f.oninput = () => {
      const t = this.map.tiers.find(x => x.id === this.tierEdit);
      if (!t) return;
      if (!this._tierTyping) { this.snapshot(); this._tierTyping = true; setTimeout(() => (this._tierTyping = false), 800); }
      const k = f.dataset.f;
      if (k === 'font') { const [fam, w] = f.value.split('|'); t.font = fam; t.weight = Number(w); }
      else if (k === 'size' || k === 'spacing') t[k] = Math.max(0, Number(f.value) || 0);
      else t[k] = f.value;
      this.changed(); this.draw();
      if (k === 'name') { const sm = f.closest('.tier').querySelector('small'); if (sm) sm.textContent = `${t.name} \u00b7 ${t.size}px`; }
    }));
    s.querySelector('.addtier').onclick = () => {
      this.snapshot();
      const id = `t${Date.now().toString(36)}`;
      this.map.tiers.push({ id, name: 'New tier', size: 22, font: 'Barlow Semi Condensed', weight: 700, color: '#2d3a52', spacing: 2, stroke: '' });
      this.tierEdit = id; this.tierSel = id;
      this.changed(); this.renderLabelsSide(); this.renderAllLabels();
    };
    this.renderAllLabels();
  }

  renderAllLabels() {
    const box = this.el.querySelector('.alllabels');
    box.innerHTML = `<h4>ALL LABELS</h4>${this.map.tiers.map(t => {
      const ls = this.map.labels.filter(l => l.tier === t.id);
      return `<h5>${esc(t.name)} (${ls.length})</h5>${ls.map(l => `<button data-l="${l.id}" class="${l.id === this.sel ? 'on' : ''}">${esc(l.text)}</button>`).join('')}`;
    }).join('')}`;
    box.querySelectorAll('[data-l]').forEach(b => (b.onclick = () => { this.sel = b.dataset.l; this.renderLabelsSide(); this.draw(); }));
  }

  renderFootprintSide() {
    const fp = this.map.footprint;
    const fw = 1920 / fp.zoom, fh = 1080 / fp.zoom;
    const inside = this.map.spawns.filter(sp => Math.abs(sp.x - fp.cx) < fw / 2 && Math.abs(sp.y - fp.cy) < fh / 2).length;
    this.side.innerHTML = `<h4>TV PREVIEW</h4><div class="preview"><canvas></canvas></div>
      <h4>FOOTPRINT</h4>
      <div class="kv"><span>Center</span><b>X ${Math.round(fp.cx)} \u00b7 Y ${Math.round(fp.cy)}</b></div>
      <div class="kv" style="flex-wrap:wrap"><span>Zoom</span><b>${Math.round(fp.zoom * 100)}%</b><input class="slider" type="range" min="50" max="300" step="1" value="${Math.round(fp.zoom * 100)}"></div>
      <div class="kv"><span>Spawn points</span><b>${inside} inside</b></div>
      <div class="kv"><span>Aspect</span><b>16:9 locked</b></div>
      <div class="kv"><span>Output</span><b>3840 \u00d7 2160 (85\u2033 TV)</b></div>
      <div class="row2"><button class="ebtn gold" id="setfp">SET FOOTPRINT</button><button class="ebtn" id="resetfp">RESET</button></div>`;
    const sl = this.side.querySelector('.slider');
    sl.oninput = () => { if (!this._zooming) { this.snapshot(); this._zooming = true; } fp.zoom = Number(sl.value) / 100; this.draw(); this.updateFootprintNumbers(); };
    sl.onchange = () => { this._zooming = false; };
    this.side.querySelector('#setfp').onclick = () => this.setFootprint();
    this.side.querySelector('#resetfp').onclick = () => { this.snapshot(); this.map.footprint = { ...this.savedFootprint }; this.renderFootprintSide(); this.draw(); };
    this.drawPreview();
  }
  updateFootprintNumbers() {
    const fp = this.map.footprint;
    const kv = this.side.querySelectorAll('.kv b');
    if (kv[0]) kv[0].textContent = `X ${Math.round(fp.cx)} \u00b7 Y ${Math.round(fp.cy)}`;
    if (kv[1]) kv[1].textContent = `${Math.round(fp.zoom * 100)}%`;
    const fw = 1920 / fp.zoom, fh = 1080 / fp.zoom;
    if (kv[2]) kv[2].textContent = `${this.map.spawns.filter(sp => Math.abs(sp.x - fp.cx) < fw / 2 && Math.abs(sp.y - fp.cy) < fh / 2).length} inside`;
    this.drawPreview();
  }
  drawPreview() {
    const cv = this.side.querySelector('.preview canvas');
    if (!cv) return;
    const fp = this.map.footprint, fw = 1920 / fp.zoom, fh = 1080 / fp.zoom;
    cv.width = 336 * this.k; cv.height = 189 * this.k;
    const g = cv.getContext('2d');
    const sc = cv.width / fw;
    g.fillStyle = PAL.water; g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(this.pre, -(fp.cx - fw / 2) * this.preK * (sc / this.preK), -(fp.cy - fh / 2) * this.preK * (sc / this.preK), this.pre.width * sc / this.preK, this.pre.height * sc / this.preK);
    g.fillStyle = 'rgba(26,30,42,0.8)'; g.fillRect(0, 0, cv.width, cv.height * 88 / 1080);
  }
  async setFootprint() {
    this.savedFootprint = { ...this.map.footprint };
    await this.save(true);
    this.draw();
    this.c.toast.show('Footprint set. The TV camera uses it now.', { ms: 2200 });
  }

  renderSpawnsSide() {
    const sp = this.map.spawns.find(x => x.id === this.sel);
    const counts = GANGS.map((g, i) => this.map.spawns.filter(s => this.grid.turfAt(s.x, s.y) === i + 1).length);
    const t = sp ? this.grid.turfAt(sp.x, sp.y) : 0;
    this.side.innerHTML = `<h4>SPAWN SPOTS <small>${this.map.spawns.length} spots</small></h4>
      <p>Click the map to add a spot. Drag a spot to move it. Click a spot to edit it.</p>
      ${sp ? `<h4>SELECTED \u00b7 SPOT ${sp.n}</h4>
        <p style="margin:0 0 8px;color:#fff">Stash house name</p>
        <input class="field" id="spname" value="${esc(sp.name || '')}" maxlength="40">
        <div class="kv" style="margin-top:16px"><span>Gang</span><b>${t ? `<span style="display:inline-flex;vertical-align:middle;width:22px;height:22px;border-radius:4px;background:${GANG_COLOR[GANGS[t - 1]]};align-items:center;justify-content:center;margin-right:8px">${gangIcon(GANGS[t - 1], '#fff', 16)}</span>${GANG_TITLE[GANGS[t - 1]]} <span style="color:#a9b0c0;font-weight:600">\u00b7 from turf</span>` : '<span style="color:#a9b0c0">Unclaimed \u00b7 balanced</span>'}</b></div>
        <button class="ebtn del" id="spdel">DELETE SPOT</button>` : ''}
      <h4 style="margin-top:22px">BY GANG</h4>
      ${GANGS.map((g, i) => `<div class="kv"><span>${GANG_TITLE[g]}</span><b style="color:${GANG_COLOR[g]}">${counts[i]} spot${counts[i] === 1 ? '' : 's'}</b></div>`).join('')}
      <div class="kv"><span>Unclaimed</span><b style="color:#a9b0c0">${this.map.spawns.length - counts.reduce((a, b) => a + b, 0)}</b></div>`;
    const nm = this.side.querySelector('#spname');
    if (nm) {
      nm.oninput = () => { if (!this._typing) { this.snapshot(); this._typing = true; } sp.name = nm.value; this.changed(); };
      nm.onblur = () => { this._typing = false; };
    }
    this.side.querySelector('#spdel')?.addEventListener('click', () => this.deleteSelected());
  }

  // ---------- mouse ----------
  local(e) {
    const r = this.stage.getBoundingClientRect(), sc = r.width / 1920;
    return { x: (e.clientX - r.left) / sc, y: (e.clientY - r.top) / sc - TOP };
  }
  bindMouse() {
    const m = this.mapEl;
    m.addEventListener('mousemove', e => this.onMove(e));
    m.addEventListener('mouseleave', () => { this.hover = null; this.ghost = null; this.tip.classList.add('hidden'); this.draw(); });
    m.addEventListener('mousedown', e => this.onDown(e));
    addEventListener('mouseup', e => this.onUp(e));
    addEventListener('mousemove', e => { if (this.drag) this.onDrag(e); });
  }
  showTip(p, html) {
    this.tip.innerHTML = html;
    this.tip.classList.remove('hidden');
    this.tip.style.left = `${Math.min(p.x + 22, MAP_W - 300)}px`;
    this.tip.style.top = `${p.y + 8}px`;
  }
  onMove(e) {
    if (!this.isOpen || this.drag) return;
    const p = this.local(e), w = this.toWorld(p.x, p.y), tab = this.tab;
    if (tab === 'terrain' || tab === 'turf') {
      const i = this.grid.idx(w.x, w.y);
      const key = `${tab}:${this.tool}:${i}`;
      if (this.hover?.key !== key) {
        let cells = [];
        if (i >= 0) cells = tab === 'turf' && this.tool === 'erase' ? this.grid.turfRegion(i) : this.grid.region(i, this.tool === 'boundary' ? 'boundary' : 'fill');
        this.hover = { key, cells, i };
        this.draw();
      }
      if (tab === 'terrain') {
        const name = TERRAIN_UI.find(t => t[0] === this.terrainType)[1];
        this.showTip(p, this.tool === 'fill' ? `FILL \u00b7 this area becomes ${name}<small>Roads, coast and terrain edges stop the fill</small>` : `FILL TO BOUNDARY \u00b7 becomes ${name}<small>Ignores roads</small>`);
      } else if (this.tool === 'erase') this.showTip(p, this.hover.cells.length ? 'ERASE \u00b7 make this area unclaimed' : 'ERASE<small>Nothing claimed here</small>');
      else this.showTip(p, `FILL \u00b7 this block (edges = roads + coast)<small>Click to give it to ${GANG_TITLE[GANGS[this.gang - 1]]}</small>`);
    } else if (tab === 'labels') {
      const hit = this.hitLabel(w);
      this.mapEl.classList.toggle('c-move', !!hit);
      this.showTip(p, 'Click to add a label \u00b7 drag a label to move it');
    } else if (tab === 'spawns') {
      const hit = this.hitSpawn(p);
      this.ghost = hit ? null : p;
      if (hit) this.showTip(p, `Spot ${hit.n} \u00b7 ${esc(hit.name || '')}`); else this.showTip(p, `Click to add spot ${this.nextSpotN()}`);
      this.draw();
    } else if (tab === 'footprint') {
      const h = this.fpHandle;
      const near = h && Math.hypot(p.x - h.x, p.y - h.y) < 40;
      if (near) this.showTip({ x: h.x - 100, y: h.y + 30 }, 'CENTER \u00b7 drag to move'); else this.tip.classList.add('hidden');
    }
  }
  onDown(e) {
    if (!this.isOpen || e.button !== 0) return;
    const p = this.local(e), w = this.toWorld(p.x, p.y), tab = this.tab;
    if (tab === 'terrain' || tab === 'turf') {
      const i = this.grid.idx(w.x, w.y);
      if (i < 0) return;
      let cells = tab === 'turf' && this.tool === 'erase' ? this.grid.turfRegion(i) : this.grid.region(i, this.tool === 'boundary' ? 'boundary' : 'fill');
      if (!cells.length) return;
      this.snapshot();
      if (tab === 'terrain') {
        this.grid.paintTerrain(cells, this.terrainType);
        const { cols, cell } = this.grid;
        let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
        for (const k of cells) { const c = k % cols, r = (k - c) / cols; x0 = Math.min(x0, c); x1 = Math.max(x1, c); y0 = Math.min(y0, r); y1 = Math.max(y1, r); }
        this.repaint(x0 * cell, y0 * cell, (x1 + 1) * cell, (y1 + 1) * cell);
        this.drawBase();
      } else {
        this.grid.paintTurf(cells, this.tool === 'erase' ? 0 : this.gang);
        this.renderSide();
      }
      this.hover = null;
      this.changed();
      this.onMove(e);
      this.draw();
    } else if (tab === 'labels') {
      const hit = this.hitLabel(w);
      this.snapshot();
      if (hit) { this.sel = hit.id; this.drag = { kind: 'label', l: hit, dx: w.x - hit.x, dy: w.y - hit.y, moved: false }; }
      else {
        const id = `l${Date.now().toString(36)}`;
        const tier = this.tierSel || this.map.tiers[this.map.tiers.length - 1].id;
        this.map.labels.push({ id, text: 'NEW LABEL', tier, x: Math.round(w.x), y: Math.round(w.y) });
        this.sel = id;
        this.changed();
        setTimeout(() => { const f = this.side.querySelector('#ltext'); f?.focus(); f?.select(); }, 0);
      }
      this.renderLabelsSide(); this.draw();
    } else if (tab === 'spawns') {
      const hit = this.hitSpawn(p);
      this.snapshot();
      if (hit) { this.sel = hit.id; this.drag = { kind: 'spawn', sp: hit, moved: false }; }
      else {
        const n = this.nextSpotN();
        const sp = { id: `s${Date.now().toString(36)}`, n, name: `Stash House ${n}`, x: Math.round(w.x), y: Math.round(w.y) };
        this.map.spawns.push(sp);
        this.sel = sp.id;
        this.changed();
        setTimeout(() => { const f = this.side.querySelector('#spname'); f?.focus(); f?.select(); }, 0);
      }
      this.ghost = null;
      this.renderSpawnsSide(); this.draw();
    } else if (tab === 'footprint') {
      const h = this.fpHandle;
      if (h && (Math.hypot(p.x - h.x, p.y - h.y) < 40 || (p.x > h.a.x && p.x < h.b.x && p.y > h.a.y && p.y < h.b.y))) {
        this.snapshot();
        this.drag = { kind: 'fp', ox: this.map.footprint.cx - w.x, oy: this.map.footprint.cy - w.y };
        this.mapEl.classList.add('c-move');
      }
    }
  }
  onDrag(e) {
    const p = this.local(e), w = this.toWorld(p.x, p.y), d = this.drag;
    if (d.kind === 'label') { d.l.x = Math.round(w.x - d.dx); d.l.y = Math.round(w.y - d.dy); d.moved = true; }
    else if (d.kind === 'spawn') { d.sp.x = Math.round(w.x); d.sp.y = Math.round(w.y); d.moved = true; }
    else if (d.kind === 'fp') {
      const fp = this.map.footprint, fw = 1920 / fp.zoom, fh = 1080 / fp.zoom;
      fp.cx = Math.round(Math.max(fw / 2, Math.min(this.world.w - fw / 2, w.x + d.ox)));
      fp.cy = Math.round(Math.max(fh / 2, Math.min(this.world.h - fh / 2, w.y + d.oy)));
      this.updateFootprintNumbers();
    }
    this.draw();
  }
  onUp() {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    this.mapEl.classList.remove('c-move');
    if (d.kind === 'label' || d.kind === 'spawn') {
      if (d.moved) this.changed(); else this.undoStack.pop(); // a plain click selects; nothing to undo
      if (d.kind === 'spawn') this.renderSpawnsSide();
    }
  }
  hitLabel(w) {
    for (let i = this.map.labels.length - 1; i >= 0; i--) {
      const l = this.map.labels[i], b = this.labelBox(l);
      if (w.x >= b.x0 - 6 && w.x <= b.x1 + 6 && w.y >= b.y0 - 6 && w.y <= b.y1 + 6) return l;
    }
    return null;
  }
  hitSpawn(p) {
    let best = null, bd = 20;
    for (const sp of this.map.spawns) { const q = this.toLocal(sp.x, sp.y), d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = sp; } }
    return best;
  }
  nextSpotN() { return this.map.spawns.reduce((m, s) => Math.max(m, s.n || 0), 0) + 1; }

  onKey(e) {
    if (!this.isOpen) return;
    const typing = e.target.matches?.('input, textarea, select');
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); this.redo(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && !typing && this.sel) { e.preventDefault(); this.deleteSelected(); }
    if (e.key === 'Escape' && typing) e.target.blur();
  }
  deleteSelected() {
    if (this.tab === 'labels') { this.snapshot(); this.map.labels = this.map.labels.filter(l => l.id !== this.sel); this.sel = null; this.changed(); this.renderLabelsSide(); }
    else if (this.tab === 'spawns') { this.snapshot(); this.map.spawns = this.map.spawns.filter(s => s.id !== this.sel); this.sel = null; this.changed(); this.renderSpawnsSide(); }
    this.draw();
  }

  // ---------- undo / save ----------
  snapshot() {
    this.undoStack.push(this.state());
    if (this.undoStack.length > 60) this.undoStack.shift();
    this.redoStack = [];
    this.updateUR();
  }
  state() { return { over: this.grid.over.slice(), turf: this.grid.turf.slice(), map: structuredClone(this.map) }; }
  restore(st) {
    const terrainChanged = st.over.some((v, i) => v !== this.grid.over[i]);
    this.grid.over.set(st.over); this.grid.turf.set(st.turf); this.grid.recompute();
    this.map = st.map;
    if (terrainChanged) { this.prerender(); this.drawBase(); }
    if (this.sel && !this.map.labels.some(l => l.id === this.sel) && !this.map.spawns.some(s => s.id === this.sel)) this.sel = null;
    this.renderSide(); this.draw();
    this.changed(true);
  }
  undo() { if (!this.undoStack.length) return; this.redoStack.push(this.state()); this.restore(this.undoStack.pop()); this.updateUR(); }
  redo() { if (!this.redoStack.length) return; this.undoStack.push(this.state()); this.restore(this.redoStack.pop()); this.updateUR(); }
  updateUR() {
    this.el.querySelector('[data-undo]').disabled = !this.undoStack.length;
    this.el.querySelector('[data-redo]').disabled = !this.redoStack.length;
  }
  changed(fromUndo = false) {
    this.dirty = true;
    this.updateUR();
    if (!this.canSave()) return;
    this.setSaved('Saving\u2026');
    clearTimeout(this.saveT);
    this.saveT = setTimeout(() => this.save(), 500);
  }
  flush() { if (this.saveT) { clearTimeout(this.saveT); this.saveT = null; if (this.canSave()) this.save(); } }
  async save(withFootprint = false) {
    this.saveT = null;
    if (!this.canSave()) return;
    const enc = this.grid.encode();
    const m = { terrain: enc.terrain, turf: enc.turf, tiers: this.map.tiers, labels: this.map.labels, spawns: this.map.spawns, footprint: withFootprint ? this.map.footprint : this.savedFootprint };
    try { await this.getNet().map(m, 'editor'); this.setSaved('Saved \u00b7 map.json'); }
    catch (err) { this.setSaved(`Not saved \u00b7 ${err.message}`, true); }
  }
  setSaved(text, err = false) { this.savedEl.textContent = text; this.savedEl.classList.toggle('err', err); }

  // ---------- fixtures: put each tab in the state its frame shows ----------
  demoState() {
    const at = (x, y) => this.toLocal(x, y);
    const fake = (p) => ({ clientX: 0, clientY: 0, _p: p });
    const hoverAt = (wx, wy) => {
      const p = at(wx, wy);
      const r = this.stage.getBoundingClientRect(), sc = r.width / 1920;
      this.onMove({ clientX: r.left + p.x * sc, clientY: r.top + (p.y + TOP) * sc });
    };
    const fp = this.map.footprint;
    if (this.tab === 'terrain') { this.terrainType = 'forest'; this.renderSide(); hoverAt(fp.cx - 560, fp.cy + 340); }
    if (this.tab === 'labels') {
      const l = this.map.labels.find(x => x.tier === 'hood' && Math.abs(x.x - fp.cx) < 960 && Math.abs(x.y - fp.cy) < 540) || this.map.labels.find(x => x.tier === 'dist') || this.map.labels[0];
      this.sel = l?.id; this.tierEdit = l?.tier; this.renderLabelsSide(); this.draw();
      hoverAt(fp.cx + 400, fp.cy + 360);
    }
    if (this.tab === 'footprint') { this.draw(); hoverAt(fp.cx, fp.cy); }
    if (this.tab === 'turf') {
      // a sample split so the frame isn't empty: four quadrants of land inside the footprint
      const { cols, rows, cell, terrain, turf } = this.grid;
      for (let i = 0; i < turf.length; i++) {
        if (terrain[i] === 2) continue;
        const x = (i % cols + 0.5) * cell, y = (Math.floor(i / cols) + 0.5) * cell;
        if (Math.abs(x - fp.cx) > 1300 || Math.abs(y - fp.cy) > 800) continue;
        const dx = x - fp.cx, dy = y - fp.cy;
        turf[i] = dx > 250 ? (dy > 120 ? 5 : 3) : dx > -380 ? 1 : dy < -150 ? 4 : dy < 220 ? 2 : 5;
      }
      this.gang = 2; this.renderSide(); this.draw();
      // hover a smallish land block left of center
      let best = null;
      for (let dy = -200; dy <= 300 && !best; dy += 40) for (let dx = -800; dx <= -300 && !best; dx += 40) {
        const i = this.grid.idx(fp.cx + dx, fp.cy + dy);
        if (i < 0 || this.grid.terrain[i] === 2) continue;
        const n = this.grid.region(i, 'fill').length;
        if (n > 150 && n < 2500) best = [fp.cx + dx, fp.cy + dy];
      }
      hoverAt(...(best || [fp.cx - 600, fp.cy]));
    }
    if (this.tab === 'spawns') { const sp = this.map.spawns.find(s => s.n === 7) || this.map.spawns[0]; this.sel = sp?.id; this.renderSpawnsSide(); hoverAt(fp.cx - 120, fp.cy + 390); }
  }
}

function toHex(c) {
  if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  const m = String(c).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return m ? '#' + [m[1], m[2], m[3]].map(x => Number(x).toString(16).padStart(2, '0')).join('') : '#ffffff';
}
