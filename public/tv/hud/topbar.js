// TopBar singleton: clock + TURN n / FINAL SWAP, gang legend with counts, current picker, phone icon.
import { GANGS, GANG_COLOR, gangGlyph, phoneSvg, esc } from '/shared/icons.js';
import { h, replay, clock } from './util.js';

/** Gang names in the legend sit on two lines: MALL / SANTAS, RAIN- / DEER. */
function twoLines(g) {
  const i = g.indexOf(' ');
  if (i > 0) return [g.slice(0, i), g.slice(i + 1)];
  const k = g.indexOf('-');
  return k > 0 ? [g.slice(0, k + 1), g.slice(k + 1)] : [g];
}

export class TopBar {
  constructor(parent) {
    this.el = h(`<div id="topbar">
      <div class="tb-left"><span class="tb-clock"></span><span class="tb-turn"></span></div>
      <div class="tb-legend">${GANGS.map(g => `<div class="chip" data-g="${g}"><div class="ic" style="background:${GANG_COLOR[g]}">${gangGlyph(g, '#fff', 32)}<span class="sup">0</span></div><span class="nm">${twoLines(g).map(l => `<span>${l}</span>`).join('')}</span></div>`).join('')}</div>
      <div class="tb-right"><span class="tb-host"></span><span class="pd tb-player"></span><div class="tb-phone">${phoneSvg()}<span class="dot hidden"></span></div></div>
    </div>`);
    parent.appendChild(this.el);
    this.clockEl = this.el.querySelector('.tb-clock');
    this.turnEl = this.el.querySelector('.tb-turn');
    this.playerEl = this.el.querySelector('.tb-player');
    this.phoneEl = this.el.querySelector('.tb-phone');
    this.hostEl = this.el.querySelector('.tb-host');
    this.counts = {};
    this.fixedClock = null;
    const tick = () => { this.clockEl.textContent = this.fixedClock || clock(); };
    tick();
    setInterval(tick, 5000);
  }

  /** props: { turnLabel, picker, gold, counts, wiped, unread, clock } */
  render(p) {
    if (p.clock !== undefined) { this.fixedClock = p.clock; this.clockEl.textContent = p.clock || clock(); }
    this.turnEl.textContent = p.turnLabel || '';
    this.turnEl.classList.toggle('hidden', !p.turnLabel);
    const name = p.picker || '';
    if (this.playerEl.textContent !== name) {
      this.playerEl.textContent = name;
      if (name && !p.noAnim) replay(this.playerEl, 'flip');
    }
    this.playerEl.classList.toggle('gold', !!p.gold);
    this.playerEl.classList.toggle('hidden', !name);
    for (const g of GANGS) {
      const chip = this.el.querySelector(`.chip[data-g="${g}"]`);
      const dead = (p.wiped || []).includes(g);
      chip.classList.toggle('dead', dead);
      const ic = chip.querySelector('.ic');
      ic.style.background = dead ? 'var(--wiped)' : GANG_COLOR[g];
      const sup = chip.querySelector('.sup');
      sup.classList.toggle('hidden', dead);
      const n = p.counts?.[g] ?? 0;
      if (String(n) !== sup.textContent) {
        sup.textContent = n;
        if (this.counts[g] !== undefined && !p.noAnim) replay(sup, 'bump');
      }
      this.counts[g] = n;
      // regenerated (not just recolored) so a portrait that loads in after boot replaces the glyph
      const fresh = gangGlyph(g, dead ? '#c9ced8' : '#fff', 32);
      if (ic.firstElementChild.outerHTML !== fresh) ic.firstElementChild.outerHTML = fresh;
    }
    this.phoneEl.querySelector('.dot').classList.toggle('hidden', !p.unread);
  }

  playerRect() { return this.playerEl; }
  hide(on) { this.el.classList.toggle('gone', on); }
  setHost(html) { this.hostEl.innerHTML = html; }
}
