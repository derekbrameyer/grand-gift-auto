// Claus Crew: add people fast, rename / remove / re-roll their stash house, Start game.
import { esc, GANG_TITLE, GANG_COLOR } from '/shared/icons.js';
import { gangSq } from './play.js';

export const crew = {
  title: 'Claus Crew',
  header(c) {
    const n = c.view.players.filter(p => !p.left).length;
    return { title: 'Claus Crew', sub: `${n} ${n === 1 ? 'person' : 'people'} \u00b7 ${c.view.phase === 'lobby' ? 'lobby' : 'in the game'}` };
  },
  render(c) {
    const v = c.view;
    const canAdd = !['recap', 'finalSwap'].includes(v.phase);
    const players = v.players.slice().reverse(); // newest first: the one you just added is on top
    const stashOf = p => v.gifts.find(g => g.ownerId === p.id && !g.opened);
    const n = v.players.filter(p => !p.left).length;
    return `${canAdd ? `<div class="addrow"><input id="addname" class="field" placeholder="Add person" autocomplete="off" autocapitalize="words" enterkeyhint="send" maxlength="24"><button class="btn pink" id="add" aria-label="Add">Add</button></div>
      <p class="small muted" style="margin:6px 2px 0">Enter adds them. Each new person drops a stash house on the map.${v.phase === 'raids' ? ' Late arrivals go to the end of the order.' : ''}</p>` : ''}
      ${v.phase === 'lobby' ? `<div class="btns"><button class="btn gold" id="start" ${n >= 2 ? '' : 'disabled'}>Start game (${n})</button></div>` : ''}
      <h3>In the game \u00b7 ${n}</h3>
      <div class="list">${players.map(p => {
        const s = stashOf(p);
        const held = v.gifts.find(g => g.opened && g.holderId === p.id);
        const sub = p.left ? '<div class="s m">Left the party</div>' : held ? `<div class="s">${esc(held.label)}</div>` : s ? `<div class="s" style="color:${GANG_COLOR[s.gang]}">${esc(s.stash)}</div>` : '';
        return `<div class="li ${p.left ? 'off' : ''}">${s ? gangSq(s.gang) : '<span class="gang-sq" style="background:#2a3142"></span>'}
          <div class="grow"><div class="t">${esc(p.name)}${v.active?.id === p.id ? ' <span class="chip pink">UP NOW</span>' : ''}</div>${sub}</div>
          ${p.left ? '' : `<button class="icon-b" data-edit="${p.id}" aria-label="Edit ${esc(p.name)}">\u22ef</button>`}</div>`;
      }).join('') || '<div class="empty">Nobody yet. Type a name above.</div>'}</div>`;
  },
  bind(root, c) {
    const v = c.view;
    const input = root.querySelector('#addname');
    const add = async () => {
      const name = input.value.trim();
      if (!name) return input.focus();
      input.value = '';
      input.focus(); // keyboard stays open for rapid entry
      if (!(await c.act({ type: 'addPlayer', name }))) { if (!input.value) input.value = name; }
    };
    if (input) {
      root.querySelector('#add').onclick = add;
      input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    }
    root.querySelector('#start')?.addEventListener('click', () => {
      const n = v.players.filter(p => !p.left).length;
      c.confirmSheet({ title: `Start with ${n} people?`, text: 'The turn order is shuffled in secret. People can still join late.', yes: 'Start', cls: 'gold' }, btn => c.act({ type: 'startGame' }, btn));
    });
    root.querySelectorAll('[data-edit]').forEach(b => (b.onclick = () => editSheet(c, b.dataset.edit)));
  },
};

function editSheet(c, id) {
  const v = c.view;
  const p = v.players.find(x => x.id === id);
  if (!p) return;
  const stash = v.gifts.find(g => g.ownerId === p.id && !g.opened);
  const held = v.gifts.find(g => g.opened && g.holderId === p.id);
  c.sheet(`<h2>${esc(p.name)}</h2>
    ${stash ? `<p class="small muted">Stash house: <b style="color:${GANG_COLOR[stash.gang]}">${esc(stash.stash)}</b> (${esc(GANG_TITLE[stash.gang])})</p>` : ''}
    <div class="addrow" style="margin-top:10px"><input id="rename" class="field" value="${esc(p.name)}" maxlength="24" autocomplete="off" autocapitalize="words" enterkeyhint="done"><button class="btn pink" id="save">Save</button></div>
    <div class="btns">
      ${v.phase === 'lobby' && stash ? '<button class="btn" id="reroll">Re-roll stash house spot</button>' : ''}
      <button class="btn red" id="remove">Remove ${esc(p.name)}</button>
      <button class="btn ghost" data-close>Close</button>
    </div>`, (panel, close) => {
    const inp = panel.querySelector('#rename');
    const save = async (btn) => { const name = inp.value.trim(); if (name && name !== p.name && await c.act({ type: 'renamePlayer', id, name }, btn)) close(); else if (name === p.name) close(); };
    panel.querySelector('#save').onclick = e => save(e.currentTarget);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') save(panel.querySelector('#save')); });
    panel.querySelector('#reroll')?.addEventListener('click', async e => { if (await c.act({ type: 'respawnStash', giftId: stash.id }, e.currentTarget)) c.toast('Moved their stash house'); });
    panel.querySelector('#remove').onclick = () => {
      const text = held ? `They leave with <b>${esc(held.raw ?? held.label)}</b>. It locks and stays theirs.` : 'Their stash house comes off the map.';
      c.confirmSheet({ title: `Remove ${p.name}?`, text, yes: 'Remove', cls: 'red' }, btn => c.act({ type: 'removePlayer', id }, btn));
    };
  });
}
