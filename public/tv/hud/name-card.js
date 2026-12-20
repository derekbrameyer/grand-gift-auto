// NameCard singleton: the GTA turn card.
import { h, typeText } from './util.js';

export class NameCard {
  constructor(parent, topbar) {
    this.topbar = topbar;
    this.el = h(`<div id="namecard" class="hidden"><div class="slab"></div><div class="body"><span class="turn"></span><span class="name"></span><span class="rule"></span><span class="line"></span></div></div>`);
    parent.appendChild(this.el);
  }

  /** props: { turnLabel, name, line, gold } */
  async play(p, ctx, { fly = true } = {}) {
    const el = this.el, body = el.querySelector('.body');
    const slab = el.querySelector('.slab'), name = el.querySelector('.name'), rule = el.querySelector('.rule'), line = el.querySelector('.line');
    el.classList.toggle('gold', !!p.gold);
    el.querySelector('.turn').textContent = p.turnLabel;
    name.textContent = p.name;
    line.textContent = '';
    body.style.transform = ''; body.style.opacity = '1'; body.style.transition = 'none';
    slab.style.transition = 'none'; slab.style.transform = 'scaleX(0)'; slab.style.opacity = '1';
    name.style.opacity = '0'; rule.style.transition = 'none'; rule.style.transform = 'scaleX(0)';
    el.querySelector('.turn').style.opacity = '0';
    el.classList.remove('hidden');
    void el.offsetWidth;
    const fast = ctx.instant();
    const tr = (e, v) => { e.style.transition = fast ? 'none' : v; };
    tr(slab, 'transform 300ms cubic-bezier(.2,.8,.2,1)');
    slab.style.transform = 'none';
    await ctx.wait(220);
    el.querySelector('.turn').style.opacity = '1';
    name.style.opacity = '1';
    if (!fast) name.animate([{ transform: 'scale(1.15)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' });
    await ctx.wait(200);
    tr(rule, 'transform 400ms cubic-bezier(.2,.8,.2,1)');
    rule.style.transform = 'none';
    await ctx.wait(300);
    await typeText(line, p.line || '', ctx);
    await ctx.hold(3000);
    if (fly && !ctx.instant()) {
      // shrink + fly into the top bar's player slot
      const target = this.topbar.playerRect().getBoundingClientRect();
      const stage = el.parentNode.getBoundingClientRect();
      const s = stage.width / 1920;
      const nb = name.getBoundingClientRect();
      const dx = ((target.right || stage.left + 1800 * s) - nb.right) / s;
      const dy = ((target.top || stage.top + 24 * s) - nb.top) / s;
      body.style.transition = 'transform 450ms cubic-bezier(.6,0,.4,1), opacity 450ms';
      body.style.transformOrigin = '100% 0';
      const sc = 40 / 160;
      body.style.transform = `translate(${dx}px, ${dy}px) scale(${sc})`;
      body.style.opacity = '0.2';
      slab.style.transition = 'opacity 300ms';
      slab.style.opacity = '0';
      await ctx.wait(450);
    }
    el.classList.add('hidden');
  }
  hide() { this.el.classList.add('hidden'); }
}
