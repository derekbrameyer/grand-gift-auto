// PlayerBlip singleton: the picker's GTA-style blip, positioned with the camera.
import { navArrow, esc } from '/shared/icons.js';
import { h, replay } from './util.js';

export class PlayerBlip {
  constructor(parent, mapView, pins) {
    this.mv = mapView;
    this.el = h(`<div id="blip" class="hidden idle"><div class="rings"><div class="r1"></div><div class="r2"></div><div class="r3"></div></div><div class="dot">${navArrow(30)}</div><div class="lbl"><span class="nm"></span><span class="oc">ON THE CLOCK</span></div></div>`);
    pins.el.appendChild(this.el);
    this.spot = h('<div id="spotlight"></div>');
    parent.appendChild(this.spot);
    this.pos = null;
    pins.extras.push(() => this.place());
  }
  /** idle state from the view: { name, x, y } or null */
  render(b) {
    if (!b) { this.el.classList.add('hidden'); this.pos = null; return; }
    this.el.querySelector('.nm').textContent = b.name;
    this.pos = { x: b.x, y: b.y };
    this.el.classList.remove('hidden');
    if (!this.el.classList.contains('drop')) this.el.classList.add('idle');
    this.el.querySelector('.rings').classList.add('pulse');
    this.place();
  }
  place() {
    if (!this.pos) return;
    const { x, y, s } = this.mv.toStage(this.pos.x, this.pos.y);
    this.el.style.transform = `translate(${x}px, ${y}px) scale(${Math.max(0.7, Math.min(1.6, s))})`;
    this._stage = { x, y };
  }
  /** The drop moment: blip falls in, rings pulse, spotlight dims the map for ~2s. */
  async drop(b, ctx, spotlight = true) {
    this.render(b);
    this.el.classList.remove('idle');
    replay(this.el, 'drop');
    if (spotlight) {
      const { x, y } = this._stage;
      this.spot.style.background = `radial-gradient(circle 420px at ${x}px ${y}px, rgba(0,0,0,0) 0%, rgba(0,0,0,0) 55%, rgba(8,10,20,0.45) 100%)`;
      this.spot.style.opacity = '1';
    }
    await ctx.hold(2000);
    this.spot.style.opacity = '0';
    this.el.classList.remove('drop');
    this.el.classList.add('idle');
  }
  hide() { this.el.classList.add('hidden'); this.spot.style.opacity = '0'; }
}
