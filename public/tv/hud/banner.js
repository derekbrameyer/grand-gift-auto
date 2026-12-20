// MomentBanner singleton: STASH HOUSE SECURED / GIFT STOLEN / GIFTS SWAPPED / KEPT / WIPED OUT.
// Banner, tag strip and card are centered as one group (gen6.moment).
import { giftSvg, gangGlyph, pips, shieldSvg, lockSvg, esc, GOLD, ICE } from '/shared/icons.js';
import { h, typeText, replay } from './util.js';

export class MomentBanner {
  constructor(parent) {
    this.el = h('<div id="moment" class="hidden"></div>');
    parent.appendChild(this.el);
  }

  /** props: { title, color, tag, card: { iconColor, title, line(html), extra(html), steals, max, status } } */
  async play(p, ctx) {
    const el = this.el;
    el.className = '';
    el.innerHTML = `<span class="big" style="color:${p.color}">${esc(p.title)}</span><span class="sub">${esc(p.tag)}</span>
      <div class="card" style="--c:${p.color}"><div class="ico">${giftSvg(p.card.iconColor, 70, 2.2)}</div>
      <div class="txt"><span class="ti"></span><span class="ln">${p.card.line}</span>${p.card.extra ? `<span class="ex">${p.card.extra}</span>` : ''}</div></div>`;
    const big = el.querySelector('.big'), card = el.querySelector('.card'), ti = el.querySelector('.ti');
    card.style.visibility = 'hidden';
    replay(big, 'slam');
    await ctx.wait(220);
    card.style.visibility = '';
    replay(card, 'flip');
    await ctx.wait(350);
    await typeText(ti, p.card.title, ctx, 45);
    if (p.card.pipsAnim) await p.card.pipsAnim(el, ctx);
    await ctx.hold(p.hold ?? 4000);
  }

  /** WIPED OUT: gang icon with a slash, big white WIPED OUT, sub line. */
  async playWiped(p, ctx) {
    const el = this.el;
    el.className = 'wipe-layout';
    el.innerHTML = `<div class="wiped"><div class="gi">${gangGlyph(p.gang, '#c9ced8', 90)}<div class="slash"></div></div><span class="big" style="color:#fff">WIPED OUT</span></div><span class="sub">${esc(p.tag)}</span>`;
    replay(el.querySelector('.big'), 'slam');
    await ctx.wait(120);
    el.querySelector('.slash').classList.add('on');
    await ctx.hold(p.hold ?? 3500);
  }

  hide() { this.el.className = 'hidden'; this.el.innerHTML = ''; }
}

/** Card "extra" line for a steal: pips + STEAL n OF max + CAN\u2019T BE STOLEN AGAIN THIS TURN / LOCKED */
export function stealExtra(steals, max, status, filled = steals) {
  const st = status === 'locked'
    ? `<span class="st" style="color:${GOLD}">${lockSvg(GOLD, 20)}LOCKED</span>`
    : status === 'safe' ? `<span class="st" style="color:${ICE}">${shieldSvg(ICE, 20)}CAN\u2019T BE STOLEN AGAIN THIS TURN</span>` : '';
  return `<span class="steals">${pips(filled, { size: 14, gap: 5, max })}STEAL ${steals} OF ${max}</span>${st}`;
}
