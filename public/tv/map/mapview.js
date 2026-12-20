// MapView: the one map canvas + the one camera {cx, cy, zoom}.
// The world is pre-rendered once (per map change) to an offscreen canvas around the footprint;
// camera moves only re-blit it with a transform.
import { drawWorld } from './render.js';

const ease = t => 1 - Math.pow(1 - t, 3);
const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class MapView {
  constructor(parent) {
    this.el = document.createElement('div');
    this.el.className = 'mapview';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'map-canvas';
    this.el.appendChild(this.canvas);
    parent.appendChild(this.el);
    this.ctx = this.canvas.getContext('2d');
    this.cam = { cx: 2400, cy: 1350, zoom: 1 };
    this.home = { cx: 2400, cy: 1350, zoom: 1 };
    this.listeners = [];
    this.off = null;
    this.anim = null;
    this.scale = 1;
    this.fast = false;
  }

  /** stage scale (stage px -> CSS px) and devicePixelRatio decide the canvas backing size */
  resize(stageScale) {
    this.scale = stageScale;
    const k = stageScale * (window.devicePixelRatio || 1);
    this.k = k;
    const w = Math.round(1920 * k), h = Math.round(1080 * k);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.prerender();
    this.draw();
  }

  setWorld(world, grid, map, opts = {}) {
    Object.assign(this, { world, grid, map });
    this.opts = opts;
    this.footprint = { ...map.footprint };
    this.prerender();
    this.draw();
  }
  setOpts(opts) {
    const key = JSON.stringify(opts);
    if (key === this._optsKey) return;
    this._optsKey = key;
    this.opts = { ...this.opts, ...opts };
    this.prerender();
    this.draw();
  }

  /** Render the world region around the footprint (1.9x its size) into an offscreen canvas. */
  prerender(center = null) {
    if (!this.world || !this.k) return;
    const fp = center || this.footprint;
    const w = (1920 / fp.zoom) * 1.9, h = (1080 / fp.zoom) * 1.9;
    let x0 = fp.cx - w / 2, y0 = fp.cy - h / 2;
    const ks = Math.min(this.k * fp.zoom * (this.quality || 1), 8192 / w, 8192 / h);
    const c = this.off?.canvas || document.createElement('canvas');
    c.width = Math.round(w * ks); c.height = Math.round(h * ks);
    const g = c.getContext('2d');
    g.setTransform(ks, 0, 0, ks, -x0 * ks, -y0 * ks);
    drawWorld(g, this.world, this.grid, {
      view: { x0, y0, x1: x0 + w, y1: y0 + h }, turf: true, wipedGrey: this.opts?.wipedGrey || [],
      labelList: this.map?.labels, tiers: this.map?.tiers,
    });
    this.off = { canvas: c, x0, y0, w, h, ks };
  }

  draw() {
    const { ctx, cam, off } = this;
    if (!this.k) return;
    ctx.setTransform(this.k, 0, 0, this.k, 0, 0);
    ctx.fillStyle = '#3db8e2';
    ctx.fillRect(0, 0, 1920, 1080);
    if (off) {
      // blit only the visible part of the pre-render (sampling the whole 8K offscreen each frame is slow)
      const vx0 = cam.cx - 960 / cam.zoom, vx1 = cam.cx + 960 / cam.zoom, vy0 = cam.cy - 540 / cam.zoom, vy1 = cam.cy + 540 / cam.zoom;
      const sx0 = Math.max(vx0, off.x0), sy0 = Math.max(vy0, off.y0);
      const sx1 = Math.min(vx1, off.x0 + off.w), sy1 = Math.min(vy1, off.y0 + off.h);
      if (sx1 > sx0 && sy1 > sy0) {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = this.anim ? 'low' : 'high';
        ctx.drawImage(off.canvas,
          (sx0 - off.x0) * off.ks, (sy0 - off.y0) * off.ks, (sx1 - sx0) * off.ks, (sy1 - sy0) * off.ks,
          (sx0 - cam.cx) * cam.zoom + 960, (sy0 - cam.cy) * cam.zoom + 540, (sx1 - sx0) * cam.zoom, (sy1 - sy0) * cam.zoom);
      }
      // re-render lazily if the view leaves the pre-rendered area
      if ((vx0 < off.x0 || vy0 < off.y0 || vx1 > off.x0 + off.w || vy1 > off.y0 + off.h) && !this.anim) {
        clearTimeout(this._re);
        this._re = setTimeout(() => { this.prerender({ cx: cam.cx, cy: cam.cy, zoom: Math.min(cam.zoom, this.footprint.zoom) }); this.draw(); }, 50);
      }
    }
    for (const fn of this.listeners) fn(cam);
  }

  onCamera(fn) { this.listeners.push(fn); }

  /** world -> stage px, plus the pin scale relative to the footprint zoom */
  toStage(x, y) {
    const c = this.cam;
    return { x: (x - c.cx) * c.zoom + 960, y: (y - c.cy) * c.zoom + 540, s: c.zoom / (this.footprint?.zoom || 1) };
  }
  toWorld(sx, sy) {
    const c = this.cam;
    return { x: (sx - 960) / c.zoom + c.cx, y: (sy - 540) / c.zoom + c.cy };
  }

  /** The camera that shows the footprint (or, with the lobby phone open, fits it left of the phone). */
  homeCamera(mode = 'full') {
    const f = this.footprint;
    if (mode === 'left') {
      const z = f.zoom * 0.735;
      return { cx: f.cx + (960 - 720) / z, cy: f.cy + (540 - 573) / z, zoom: z };
    }
    return { ...f };
  }

  /** Animate the camera. Returns a promise. ms=0 (or fast) snaps. */
  moveTo(target, ms = 600, easing = easeInOut) {
    if (this.anim) { this.anim.cancel(); }
    const from = { ...this.cam };
    if (!ms || this.fast) { this.cam = { ...target }; this.draw(); return Promise.resolve(); }
    return new Promise(resolve => {
      const t0 = performance.now();
      let raf;
      const step = now => {
        const t = Math.min(1, (now - t0) / ms), e = easing(t);
        // zoom interpolates in log space so it feels even
        this.cam = {
          cx: from.cx + (target.cx - from.cx) * e,
          cy: from.cy + (target.cy - from.cy) * e,
          zoom: Math.exp(Math.log(from.zoom) + (Math.log(target.zoom) - Math.log(from.zoom)) * e),
        };
        if (t >= 1) this.anim = null;
        this.draw();
        if (t < 1) raf = requestAnimationFrame(step); else resolve();
      };
      this.anim = { cancel: () => { cancelAnimationFrame(raf); this.anim = null; resolve(); } };
      raf = requestAnimationFrame(step);
    });
  }

  /** Focus a world point at a zoom multiple of the footprint zoom, placed at stage (qx, qy). */
  focus(x, y, mult = 1.6, ms = 800, qx = 960, qy = 560) {
    const z = this.footprint.zoom * mult;
    return this.moveTo({ cx: x - (qx - 960) / z, cy: y - (qy - 540) / z, zoom: z }, ms, ease);
  }
  goHome(mode = 'full', ms = 600) { return this.moveTo(this.homeCamera(mode), ms); }
}
