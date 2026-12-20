// RecapModal singleton.
import { GANG_COLOR, lockSvg, esc, GOLD } from '/shared/icons.js';
import { h } from './util.js';

export class RecapModal {
  constructor(parent) {
    this.el = h('<div id="recap" class="out"><div class="mp">Mission passed</div><div class="who">WHO CONTROLS YULETIDA</div><div class="rows"></div><div class="tiles"></div></div>');
    parent.appendChild(this.el);
    this.key = null;
  }
  /** props: { rows:[{name, gift, locked}], stats:[{label, value, color, gang}] } */
  show(p, { animate = true } = {}) {
    const key = JSON.stringify(p);
    if (key !== this.key) {
      this.key = key;
      const rows = [...p.rows].sort((a, b) => a.name.localeCompare(b.name));
      const per = Math.max(1, Math.ceil(rows.length / 3));
      const rowsEl = this.el.querySelector('.rows');
      rowsEl.style.gridTemplateRows = `repeat(${per}, auto)`;
      const small = rows.length > 27;
      rowsEl.innerHTML = rows.map((r, i) => `<div class="rr" style="animation-delay:${400 + i * 30}ms${small ? ';padding:6px 0' : ''}"><b>${esc(r.name)}</b><span>${esc(r.gift)}</span>${r.locked ? lockSvg(GOLD, 17) : ''}</div>`).join('');
      const t0 = 400 + rows.length * 30 + 200;
      this.el.querySelector('.tiles').innerHTML = (p.stats || []).map((s, i) => `<div class="tl" style="--c:${s.gang ? GANG_COLOR[s.gang] : s.color};animation-delay:${t0 + i * 150}ms"><b>${esc(s.label)}</b><span>${esc(s.value)}</span></div>`).join('');
      this.el.classList.toggle('anim', animate);
    }
    this.el.classList.remove('out');
    this.shown = true;
  }
  hide() { this.el.classList.add('out'); this.shown = false; this.key = null; }
}
