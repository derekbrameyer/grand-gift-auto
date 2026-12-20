// PinLayer singleton: stash houses + recovered gift pins, positioned with the MapView camera.
import { GANG_COLOR, GANG_TITLE, gangGlyph, giftSvg, lockSvg, shieldSvg, pips, shortGift, esc, ICE } from '/shared/icons.js';
import { h, replay } from './util.js';

export class PinLayer {
  constructor(parent, mapView) {
    this.mv = mapView;
    this.el = h('<div id="pins"></div>');
    parent.appendChild(this.el);
    this.pins = new Map(); // giftId -> { el, data, kind }
    this.extras = []; // other positioned things (blip) register here
    mapView.onCamera(() => this.place());
    this.onPinClick = null;
  }

  /** gifts: view.gifts. opts: { targeted, highlight:{id,color}, flick, newId, hide:Set } */
  render(gifts, opts = {}) {
    const seen = new Set();
    gifts.forEach((g, i) => {
      seen.add(g.id);
      const kind = g.opened ? 'gift' : 'stash';
      let p = this.pins.get(g.id);
      const sig = JSON.stringify([kind, g.gang, g.label, g.holder, g.holderLeft, g.steals, g.locked, g.safe, opts.targeted === g.id, opts.highlight?.id === g.id ? opts.highlight.color : 0, opts.flick === g.id, opts.dim && !g.opened]);
      if (p && p.sig === sig && p.kind === kind) { p.data = g; return; }
      const wasStash = p && p.kind === 'stash' && kind === 'gift';
      if (!p) {
        p = { el: h('<div class="pin"><div class="pin-in"></div></div>') };
        this.el.appendChild(p.el);
        this.pins.set(g.id, p);
        p.el.addEventListener('click', (e) => { e.stopPropagation(); this.onPinClick?.(p.data, p.el); });
      }
      Object.assign(p, { data: g, kind, sig });
      const inner = p.el.firstChild;
      const c = GANG_COLOR[g.gang];
      if (kind === 'stash') {
        p.el.className = `pin stash bob${opts.dim ? ' dim' : ''}`;
        p.el.style.setProperty('--c', c);
        p.el.style.setProperty('--d', `${-(i * 0.37) % 3}s`);
        inner.innerHTML = `${opts.targeted === g.id ? '<div class="target"></div>' : ''}${opts.flick === g.id ? '<div class="flick"></div>' : ''}<div class="sq" style="background:${c}">${gangGlyph(g.gang, '#fff', 24)}</div><div class="pin-hit"></div>`;
      } else {
        const st = g.locked ? 'locked' : g.safe ? 'safe' : '';
        p.el.className = `pin gift ${st}${g.holderLeft ? ' left' : ''}${opts.highlight?.id === g.id ? ' hl' : ''}`;
        if (opts.highlight?.id === g.id) p.el.style.setProperty('--hl', opts.highlight.color);
        const holder = g.holderLeft ? `${g.holder} (left)` : g.holder;
        inner.innerHTML = `<div class="dot">${g.locked ? lockSvg('#1b1f2a', 17) : giftSvg('#1b1f2a', 17, 2.4)}</div>
          <div class="tag"><span class="t">${esc(shortGift(g.label))}</span><span class="h"><span class="n">${esc(holder || '')}</span>${pips(g.steals, { size: 9, gap: 3 })}${g.safe ? `<span class="safe-chip">${shieldSvg(ICE, 12)}SAFE</span>` : ''}</span></div><div class="pin-hit"></div>`;
        if (wasStash) replay(p.el, 'morph');
      }
    });
    for (const [id, p] of this.pins) if (!seen.has(id)) { p.el.remove(); this.pins.delete(id); }
    this.place();
  }

  place() {
    for (const p of this.pins.values()) {
      const { x, y, s } = this.mv.toStage(p.data.x, p.data.y);
      const sc = Math.max(0.6, Math.min(2.2, s));
      p.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${sc.toFixed(3)})`;
      if (p.kind === 'gift') p.el.classList.toggle('flip', x > 1600);
      p.el.style.display = x < -300 || x > 2200 || y < -200 || y > 1300 ? 'none' : '';
    }
    for (const fn of this.extras) fn();
  }

  /** Lobby add: the new stash drops in with a ring pulse and the NEW STASH HOUSE SPOTTED tag. */
  drop(giftId, { tag = true } = {}) {
    const p = this.pins.get(giftId);
    if (!p || p.kind !== 'stash') return;
    // only the newest keeps its ring + tag
    this.el.querySelectorAll('.ring, .newtag').forEach(x => x.remove());
    const inner = p.el.firstChild;
    inner.insertAdjacentHTML('afterbegin', `<div class="ring pulse"></div>`);
    if (tag) inner.insertAdjacentHTML('beforeend', `<div class="newtag"><b>NEW STASH HOUSE SPOTTED</b><span>${esc(p.data.gang)}</span></div>`);
    replay(p.el, 'drop');
    p.el.parentNode.appendChild(p.el); // on top
    clearTimeout(this._tagT);
    this._tagT = setTimeout(() => { const t = inner.querySelector('.newtag'); if (t) t.style.opacity = '0'; }, 3000);
  }
  /** keep the newest ring/tag (used by fixtures) */
  markNew(giftId) { this.drop(giftId); clearTimeout(this._tagT); }
  clearNew() { this.el.querySelectorAll('.ring, .newtag').forEach(x => x.remove()); }

  get(giftId) { return this.pins.get(giftId); }
}
