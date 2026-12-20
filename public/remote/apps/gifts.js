// Gifts: every gift. Tap one to show its card on the TV, fix its description, or steal it.
import { esc, GANG_COLOR, GANG_TITLE } from '/shared/icons.js';
import { gangSq, giftSq, pipsHtml, reasonChip } from './play.js';

export const gifts = {
  title: 'Gifts',
  header(c) {
    const v = c.view;
    const opened = v.gifts.filter(g => g.opened).length;
    return { title: 'Gifts', sub: `${opened} recovered \u00b7 ${v.gifts.length - opened} stash houses` };
  },
  render(c) {
    const v = c.view;
    const opened = v.gifts.filter(g => g.opened);
    const rank = g => (g.locked || g.holderLeft ? 2 : g.safe ? 1 : 0);
    opened.sort((a, b) => rank(a) - rank(b));
    const stash = v.gifts.filter(g => !g.opened);
    const max = v.settings.lockAfterSteals;
    return `${opened.length ? `<h3>Recovered \u00b7 ${opened.length}</h3><div class="list">${opened.map(g => `<button class="li ${g.locked || g.holderLeft ? 'off' : ''}" data-g="${g.id}">${giftSq(g.locked || g.holderLeft)}
        <div class="grow"><div class="t">${esc(g.label)}</div><div class="s">${esc(g.holder || '')}${g.holderLeft ? ' (left)' : ''}</div></div>
        ${v.phase === 'raids' && g.block && !/already yours/i.test(g.block) ? reasonChip(g, v) : g.safe ? '<span class="chip ice">SAFE</span>' : pipsHtml(g.steals, max)}</button>`).join('')}</div>` : ''}
      <h3>Stash houses \u00b7 ${stash.length}</h3>
      <div class="list">${stash.map(g => `<button class="li" data-g="${g.id}">${gangSq(g.gang)}<div class="grow"><div class="t">${esc(g.stash)}</div><div class="s" style="color:${GANG_COLOR[g.gang]}">${esc(GANG_TITLE[g.gang])}</div></div></button>`).join('') || '<div class="empty">Every stash house has been raided.</div>'}</div>`;
  },
  bind(root, c) {
    root.querySelectorAll('[data-g]').forEach(b => (b.onclick = () => giftSheet(c, b.dataset.g)));
  },
};

function giftSheet(c, id) {
  const v = c.view;
  const g = v.gifts.find(x => x.id === id);
  if (!g) return;
  const canSteal = v.phase === 'raids' && g.opened && !v.pending;
  c.sheet(`<h2>${esc(g.opened ? g.label : g.stash)}</h2>
    <p class="small muted">${g.opened ? `Held by <b>${esc(g.holder)}</b> \u00b7 stolen ${g.steals} of ${v.settings.lockAfterSteals}${g.locked ? ' \u00b7 locked' : g.safe ? ' \u00b7 can\u2019t be stolen again this turn' : ''}` : `${esc(GANG_TITLE[g.gang])} stash house \u00b7 unopened`}</p>
    ${g.opened ? `<h3>Description</h3><div class="addrow"><input id="label" class="field" value="${esc(g.raw ?? g.label)}" maxlength="80" autocomplete="off" autocapitalize="none" enterkeyhint="done"><button class="btn pink" id="save">Save</button></div>` : ''}
    <div class="btns">
      <button class="btn" id="show">${c.ui.card === g.id ? 'Hide card on TV' : 'Show card on TV'}</button>
      ${canSteal ? `<button class="btn red" id="steal" ${g.block ? 'disabled' : ''}>${g.block ? esc(g.block) : `Steal for ${esc(v.active?.name || '')}`}</button>` : ''}
      <button class="btn ghost" data-close>Close</button>
    </div>`, (panel, close) => {
    panel.querySelector('#show').onclick = async () => { if (await c.uiPatch({ card: c.ui.card === g.id ? null : g.id })) close(); };
    const inp = panel.querySelector('#label');
    if (inp) {
      const save = async (btn) => { const label = inp.value.trim(); if (label && label !== (g.raw ?? g.label) && await c.act({ type: 'setLabel', giftId: g.id, label }, btn)) { c.toast('Saved'); close(); } };
      panel.querySelector('#save').onclick = e => save(e.currentTarget);
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') save(panel.querySelector('#save')); });
    }
    panel.querySelector('#steal')?.addEventListener('click', e => c.act({ type: 'steal', giftId: g.id }, e.currentTarget).then(ok => { if (ok) { close(); c.go('play', { mirror: false }); } }));
  });
}
