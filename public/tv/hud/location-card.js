// LocationCard singleton: the GTA location card.
import { GANG_COLOR, GANG_TITLE, gangGlyph, checkSvg, esc, GOLD, RED, GREEN } from '/shared/icons.js';
import { h } from './util.js';

export class LocationCard {
  constructor(parent) {
    this.el = h('<div id="loccard" class="out"><div class="label hidden"></div><div class="lc"></div><div class="prog hidden"><b>RAIDING...</b><div class="bar"><div class="fill"></div></div></div><div class="hostslot"></div></div>');
    parent.appendChild(this.el);
    this.key = null;
  }

  /** props: { gang, title, check, text(html), rows:[[label, value, color]], side:'left'|'right', label, progress:null|0..1 } */
  show(p) {
    const key = JSON.stringify([p.gang, p.title, p.check, p.text, p.rows, p.side, p.label]);
    if (key !== this.key) {
      this.key = key;
      const c = GANG_COLOR[p.gang] || '#555';
      this.el.querySelector('.lc').innerHTML = `<div class="hd"><div class="badge" style="background:${c}">${gangGlyph(p.gang, '#fff', 40)}</div><div class="title">${esc(p.title)}</div></div>
        <div class="check"><i>${checkSvg()}</i>${esc(p.check)}</div><div class="text">${p.text}</div>
        <div>${p.rows.map(([a, b, col]) => `<div class="row"><span>${esc(a)}</span><span style="color:${col}">${esc(b)}</span></div>`).join('')}</div>`;
      const lab = this.el.querySelector('.label');
      lab.textContent = p.label || '';
      lab.classList.toggle('hidden', !p.label);
    }
    this.el.style.left = p.side === 'right' ? '1270px' : p.left != null ? `${p.left}px` : '90px';
    this.el.style.top = `${p.top ?? 200}px`;
    this.progress(p.progress);
    this.el.classList.remove('out');
    this.shown = true;
  }
  progress(v, ms = 0) {
    const pr = this.el.querySelector('.prog');
    pr.classList.toggle('hidden', v == null);
    const fill = pr.querySelector('.fill');
    if (v == null) return;
    fill.style.transition = ms ? `width ${ms}ms linear` : 'none';
    void fill.offsetWidth;
    fill.style.width = `${Math.round(v * 100)}%`;
  }
  hostSlot() { return this.el.querySelector('.hostslot'); }
  hide() { this.el.classList.add('out'); this.shown = false; this.key = null; this.hostSlot().innerHTML = ''; }
}

const SECURITY = ['LOW', 'MEDIUM', 'HIGH', 'MAXIMUM'];
function hash(s) { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; }

/** Card props for an unopened stash house. */
export function stashCardProps(g, { targeted = false, picker = null, flavor = null } = {}) {
  const gt = GANG_TITLE[g.gang];
  const fl = flavor || ['keeps this one behind the bakery ovens', 'keeps this one under lock and tinsel', 'guards this one around the clock', 'hid this one where nobody looks'][hash(g.id) % 4];
  const sec = SECURITY[hash(g.stash) % 4];
  return {
    gang: g.gang, title: g.stash,
    check: targeted ? 'Stash house targeted' : 'Unopened stash house',
    text: targeted
      ? `The <b>${esc(gt)}</b> ${esc(fl)}. ${esc(picker || 'Someone')} is going in.`
      : `The <b>${esc(gt)}</b> ${esc(fl)}. Nobody knows what\u2019s inside. Yet.`,
    rows: [['SECURITY', sec, RED], ['TAKE VALUE', '???', GREEN]],
  };
}

/** Card props for a recovered gift. */
export function giftCardProps(g, max = 3) {
  const status = g.holderLeft ? ['STATUS', 'LEFT WITH IT', GOLD] : g.locked ? ['STATUS', 'LOCKED', GOLD] : g.safe ? ['STATUS', 'CAN\u2019T BE STOLEN AGAIN THIS TURN', '#9fdcff'] : ['STATUS', 'CAN BE STOLEN', GREEN];
  const left = max - g.steals;
  const more = g.locked ? 'Nobody can touch it again.' : g.steals === 0 ? 'Nobody has stolen it yet.' : `It has been stolen ${g.steals === 1 ? 'once' : g.steals === 2 ? 'twice' : `${g.steals} times`} since${left === 1 ? ', so one more steal locks it' : ''}.`;
  return {
    gang: g.gang, title: g.label,
    check: `Recovered by ${g.openedBy || g.holder}${g.openedTurn ? ` on turn ${g.openedTurn}` : ''}`,
    text: `<b>${esc(g.openedBy || g.holder)}</b> pulled this out of a <b>${esc(GANG_TITLE[g.gang])}</b> stash house. ${esc(more)}`,
    rows: [['HELD BY', (g.holder || '').toUpperCase(), '#fff'], ['STEALS', `${g.steals} OF ${max}`, GOLD], status],
  };
}
