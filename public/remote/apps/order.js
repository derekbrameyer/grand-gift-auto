// Turn Order: remote only. The secret order, who has played, who's up. Drag (or arrows) to fix mistakes.
import { esc, lockSvg, checkSvg } from '/shared/icons.js';

export const order = {
  title: 'Turn Order',
  header(c) { return { title: 'Turn Order', sub: 'Secret \u00b7 only on this phone' }; },
  render(c) {
    const v = c.view;
    const banner = `<div class="lockbanner">${lockSvg('#ffc94a', 20)} Only you can see this</div>`;
    if (v.phase === 'lobby') return `${banner}<p class="muted">The order is shuffled in secret when you press Start. Come back here after that to see it.</p>`;
    if (!v.order) return `${banner}<div class="empty">Loading the order\u2026</div>`;
    return `${banner}
      <p class="small muted" style="margin:0 0 8px">\u2713 = has a gift. Drag \u2261 to fix the order.</p>
      <div class="list" id="ordlist">${v.order.map((o, i) => `<div class="ord ${o.played ? 'played' : ''}" data-id="${o.id}">
        <span class="n">${i + 1}</span>
        <span class="t">${esc(o.name)}${o.left ? ' <span class="chip">LEFT</span>' : ''}</span>
        ${o.active ? '<span class="chip pink">UP NOW</span>' : o.played ? `<span class="chip" style="background:var(--green)">${checkSvg('#1b1f2a', 14)}</span>` : ''}
        <span class="grip" aria-label="Drag to move">\u2261</span>
      </div>`).join('')}</div>`;
  },
  bind(root, c) {
    const list = root.querySelector('#ordlist');
    if (!list) return;
    let drag = null;
    list.querySelectorAll('.grip').forEach(grip => {
      grip.addEventListener('pointerdown', (e) => {
        const row = grip.closest('.ord');
        grip.setPointerCapture(e.pointerId);
        const rows = [...list.children];
        drag = { row, y0: e.clientY, h: row.getBoundingClientRect().height, from: rows.indexOf(row), to: rows.indexOf(row) };
        row.classList.add('dragging');
      });
      grip.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const dy = e.clientY - drag.y0;
        drag.row.style.transform = `translateY(${dy}px)`;
        const n = list.children.length;
        drag.to = Math.max(0, Math.min(n - 1, drag.from + Math.round(dy / drag.h)));
      });
      const end = async () => {
        if (!drag) return;
        const { row, from, to } = drag;
        drag = null;
        row.classList.remove('dragging'); row.style.transform = '';
        if (from === to) return;
        const ids = c.view.order.map(o => o.id);
        const [m] = ids.splice(from, 1);
        ids.splice(to, 0, m);
        await c.act({ type: 'reorder', order: ids });
      };
      grip.addEventListener('pointerup', end);
      grip.addEventListener('pointercancel', end);
    });
  },
};
