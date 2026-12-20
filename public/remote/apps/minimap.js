// The remote's small map: the footprint area, drag / pinch / +- zoom, tap a pin to pick it.
import { buildWorld } from '/src/map/world.js';
import { rasterize, Grid } from '/src/map/grid.js';
import { drawWorld } from '/tv/map/render.js';
import { GANG_COLOR, gangIcon } from '/shared/icons.js';

const GIFT_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#1b1f2a" stroke-width="2.4" stroke-linejoin="round"><rect x="3" y="9" width="18" height="12" rx="1.5"/><rect x="2" y="6" width="20" height="4" rx="1"/><path d="M12 6v15"/></svg>';
const LOCK_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#1b1f2a" stroke-width="2.6" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const img = (svg) => { const i = new Image(); i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); return i; };

export class MiniMap {
  constructor({ onPick }) {
    this.onPick = onPick;
    this.el = document.createElement('div');
    this.el.className = 'mapbox';
    this.el.innerHTML = '<canvas></canvas><div class="zoom"><button data-z="1.4" aria-label="Zoom in">+</button><button data-z="0.71" aria-label="Zoom out">\u2212</button></div><div class="hint">Tap a stash house</div>';
    this.canvas = this.el.querySelector('canvas');
    this.hint = this.el.querySelector('.hint');
    this.gifts = [];
    this.icons = {};
    this.giftImg = img(GIFT_SVG);
    this.lockImg = img(LOCK_SVG);
    this.cam = null;
    this.version = null;
    this.el.querySelectorAll('[data-z]').forEach(b => (b.onclick = (e) => { e.stopPropagation(); this.zoomBy(Number(b.dataset.z)); }));
    this.bindGestures();
    new ResizeObserver(() => this.draw()).observe(this.el);
  }

  async load(version) {
    if (this.loading && version === this.loadingVersion) return this.loading;
    this.loadingVersion = version;
    this.loading = (async () => {
      const m = await (await fetch('/api/map', { cache: 'no-store' })).json();
      if (!this.world || this.seed !== m.world.seed) { this.world = buildWorld(m.world.seed); this.raster = rasterize(this.world, m.world.cell); this.seed = m.world.seed; }
      this.map = m;
      this.grid = new Grid(this.raster, m.terrain, m.turf);
      this.version = version ?? m.version ?? null;
      this.prerender();
      this._fitKey = this.gifts.map(g => g.id).join(','); this.home();
      this.draw();
    })();
    return this.loading;
  }

  prerender() {
    const fp = this.map.footprint;
    const w = (1920 / fp.zoom) * 1.3, h = (1080 / fp.zoom) * 1.6;
    const x0 = fp.cx - w / 2, y0 = fp.cy - h / 2;
    const ks = Math.min(1.4, 4096 / w);
    const c = document.createElement('canvas');
    c.width = Math.round(w * ks); c.height = Math.round(h * ks);
    const g = c.getContext('2d');
    g.setTransform(ks, 0, 0, ks, -x0 * ks, -y0 * ks);
    drawWorld(g, this.world, this.grid, { view: { x0, y0, x1: x0 + w, y1: y0 + h }, turf: true, labelList: this.map.labels, tiers: this.map.tiers });
    this.off = { c, x0, y0, w, h, ks };
  }

  /** Fit every pin (or the footprint if there are none), clear of the zoom buttons and the hint. */
  home() {
    const fp = this.map.footprint;
    const r = this.el.getBoundingClientRect();
    const W = r.width || 360, H = r.height || 330;
    const pad = { l: 26, r: 62, t: 26, b: 52 };
    let x0, y0, x1, y1;
    if (this.gifts.length) {
      x0 = Math.min(...this.gifts.map(g => g.x)); x1 = Math.max(...this.gifts.map(g => g.x));
      y0 = Math.min(...this.gifts.map(g => g.y)); y1 = Math.max(...this.gifts.map(g => g.y));
    } else {
      x0 = fp.cx - 960 / fp.zoom; x1 = fp.cx + 960 / fp.zoom; y0 = fp.cy - 540 / fp.zoom; y1 = fp.cy + 540 / fp.zoom;
    }
    const s = Math.max(0.12, Math.min(0.8, (W - pad.l - pad.r) / Math.max(1, x1 - x0), (H - pad.t - pad.b) / Math.max(1, y1 - y0)));
    // centre of the free area, shifted for the uneven padding
    const cx = (x0 + x1) / 2 + (pad.r - pad.l) / 2 / s, cy = (y0 + y1) / 2 + (pad.b - pad.t) / 2 / s;
    this.cam = { cx, cy, s };
  }

  /** gifts from the view; opts: { pickable(g) -> bool, target: giftId, hint } */
  update(view, opts = {}) {
    const key = (view?.gifts || []).map(g => g.id).join(',');
    this.gifts = view?.gifts || [];
    this.opts = opts;
    // re-fit when the set of pins changes (lobby joins, start, new game); keep the user's pan otherwise
    if (this.map && key !== this._fitKey) { this._fitKey = key; this.home(); }
    this.hint.textContent = opts.hint || 'Tap a stash house';
    this.hint.classList.toggle('hidden', opts.hint === '');
    requestAnimationFrame(() => this.draw());
  }

  zoomBy(f, px, py) {
    if (!this.cam) return;
    const r = this.el.getBoundingClientRect();
    px ??= r.width / 2; py ??= r.height / 2;
    const wx = this.cam.cx + (px - r.width / 2) / this.cam.s, wy = this.cam.cy + (py - r.height / 2) / this.cam.s;
    const s = Math.max(0.12, Math.min(1.6, this.cam.s * f));
    this.cam.cx = wx - (px - r.width / 2) / s; this.cam.cy = wy - (py - r.height / 2) / s; this.cam.s = s;
    this.clamp(); this.draw();
  }
  clamp() {
    if (!this.off) return;
    const o = this.off, r = this.el.getBoundingClientRect();
    const hw = r.width / 2 / this.cam.s, hh = r.height / 2 / this.cam.s;
    this.cam.cx = Math.max(o.x0 + Math.min(hw, o.w / 2), Math.min(o.x0 + o.w - Math.min(hw, o.w / 2), this.cam.cx));
    this.cam.cy = Math.max(o.y0 + Math.min(hh, o.h / 2), Math.min(o.y0 + o.h - Math.min(hh, o.h / 2), this.cam.cy));
  }

  toScreen(x, y, r) { return { x: (x - this.cam.cx) * this.cam.s + r.width / 2, y: (y - this.cam.cy) * this.cam.s + r.height / 2 }; }

  draw() {
    if (!this.off || !this.cam || !this.el.isConnected) return;
    const r = this.el.getBoundingClientRect();
    if (!r.width) return;
    const dpr = Math.min(3, devicePixelRatio || 1);
    const cv = this.canvas;
    if (cv.width !== Math.round(r.width * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#2aa0d6'; g.fillRect(0, 0, r.width, r.height);
    const o = this.off, s = this.cam.s;
    const p0 = this.toScreen(o.x0, o.y0, r);
    g.imageSmoothingQuality = 'high';
    g.drawImage(o.c, p0.x, p0.y, o.w * s, o.h * s);
    const pick = this.opts?.pickable || (() => true);
    const target = this.opts?.target;
    for (const gf of this.gifts) {
      const p = this.toScreen(gf.x, gf.y, r);
      if (p.x < -30 || p.y < -30 || p.x > r.width + 30 || p.y > r.height + 30) continue;
      const on = pick(gf);
      g.globalAlpha = on ? 1 : 0.45;
      if (gf.id === target) {
        g.beginPath(); g.arc(p.x, p.y, 24, 0, Math.PI * 2); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
      }
      if (!gf.opened) {
        const sz = 26;
        g.fillStyle = GANG_COLOR[gf.gang]; g.strokeStyle = '#1b1f2a'; g.lineWidth = 2;
        rr(g, p.x - sz / 2, p.y - sz / 2, sz, sz, 6); g.fill(); g.stroke();
        const ic = this.icons[gf.gang] ||= img(gangIcon(gf.gang, '#fff', 22).replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'));
        if (ic.complete) g.drawImage(ic, p.x - 8.5, p.y - 8.5, 17, 17);
      } else {
        g.beginPath(); g.arc(p.x, p.y, 13, 0, Math.PI * 2); g.fillStyle = gf.locked ? '#ffe3a1' : '#fff'; g.fill();
        g.lineWidth = 2.5; g.strokeStyle = '#1b1f2a'; g.stroke();
        const ic = gf.locked || gf.holderLeft ? this.lockImg : this.giftImg;
        if (ic.complete) g.drawImage(ic, p.x - 8, p.y - 8, 16, 16);
      }
      g.globalAlpha = 1;
    }
    if (!this._iconsWait) {
      const pending = [...Object.values(this.icons), this.giftImg, this.lockImg].filter(i => !i.complete);
      if (pending.length) { this._iconsWait = true; Promise.all(pending.map(i => new Promise(res => { i.onload = i.onerror = res; }))).then(() => { this._iconsWait = false; this.draw(); }); }
    }
  }

  hit(px, py) {
    const r = this.el.getBoundingClientRect();
    const pick = this.opts?.pickable || (() => true);
    let best = null, bd = 30;
    for (const gf of this.gifts) {
      if (!pick(gf)) continue;
      const p = this.toScreen(gf.x, gf.y, r);
      const d = Math.hypot(p.x - px, p.y - py);
      if (d < bd) { bd = d; best = gf; }
    }
    return best;
  }

  bindGestures() {
    const pts = new Map();
    let start = null, moved = false;
    const local = e => { const r = this.el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    this.el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      this.el.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, local(e));
      moved = false;
      start = { cam: { ...this.cam }, pts: new Map([...pts].map(([k, v]) => [k, { ...v }])) };
    });
    this.el.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId) || !this.cam) return;
      pts.set(e.pointerId, local(e));
      const a = [...pts.values()], b = [...start.pts.values()];
      if (a.length === 1 && b.length >= 1) {
        const dx = a[0].x - b[0].x, dy = a[0].y - b[0].y;
        if (Math.hypot(dx, dy) > 6) moved = true;
        if (moved) { this.cam.cx = start.cam.cx - dx / this.cam.s; this.cam.cy = start.cam.cy - dy / this.cam.s; }
      } else if (a.length >= 2 && b.length >= 2) {
        moved = true;
        const d0 = Math.hypot(b[0].x - b[1].x, b[0].y - b[1].y) || 1, d1 = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
        const s = Math.max(0.12, Math.min(1.6, start.cam.s * d1 / d0));
        const r = this.el.getBoundingClientRect();
        const m0 = { x: (b[0].x + b[1].x) / 2, y: (b[0].y + b[1].y) / 2 }, m1 = { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 };
        const wx = start.cam.cx + (m0.x - r.width / 2) / start.cam.s, wy = start.cam.cy + (m0.y - r.height / 2) / start.cam.s;
        this.cam = { s, cx: wx - (m1.x - r.width / 2) / s, cy: wy - (m1.y - r.height / 2) / s };
      }
      this.clamp(); this.draw();
    });
    const up = (e) => {
      if (!pts.has(e.pointerId)) return;
      const p = pts.get(e.pointerId);
      pts.delete(e.pointerId);
      if (!moved && pts.size === 0) { const g = this.hit(p.x, p.y); if (g) this.onPick?.(g.id); }
      start = { cam: { ...this.cam }, pts: new Map([...pts].map(([k, v]) => [k, { ...v }])) };
    };
    this.el.addEventListener('pointerup', up);
    this.el.addEventListener('pointercancel', (e) => { pts.delete(e.pointerId); moved = true; });
    this.el.addEventListener('wheel', (e) => { e.preventDefault(); const p = local(e); this.zoomBy(e.deltaY < 0 ? 1.15 : 0.87, p.x, p.y); }, { passive: false });
  }
}

function rr(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
