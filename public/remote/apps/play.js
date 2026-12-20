// Play: raid (default during raids), steal list, final swap, recap.
import { esc, GANG_COLOR, GANG_TITLE, gangIcon, giftSvg, lockSvg } from '/shared/icons.js';

export const pipsHtml = (n, max = 3) => `<span class="pips">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
export const gangSq = g => `<span class="gang-sq" style="background:${GANG_COLOR[g]}">${gangIcon(g, '#fff', 22)}</span>`;
export const giftSq = (locked) => `<span class="gift-sq">${locked ? lockSvg('#1b1f2a', 18) : giftSvg('#1b1f2a', 20, 2.4)}</span>`;

/** Short reason chip for a blocked gift. */
export function reasonChip(g, view) {
  if (!g.block) return '';
  const b = g.block;
  if (/already yours/i.test(b)) return '<span class="chip pink">YOURS</span>';
  if (/left with/i.test(b)) return '<span class="chip">LEFT</span>';
  if (/locked/i.test(b)) return '<span class="chip gold">LOCKED</span>';
  if (/just stolen/i.test(b)) return '<span class="chip ice wrap">CAN\u2019T BE STOLEN AGAIN THIS TURN</span>';
  return '<span class="chip">NO</span>';
}

function pickerName(v) { return v.active?.name || '?'; }

export const play = {
  title: 'Raid',
  header(c) {
    const v = c.view;
    if (v.phase === 'finalSwap') return { title: 'Final swap', sub: 'Last move of the night' };
    if (v.phase === 'recap') return { title: 'Mission passed', sub: 'Recap' };
    return { title: 'Raid', sub: `${v.gifts.filter(g => !g.opened).length} stash houses left` };
  },
  mapOpts(c) {
    const v = c.view;
    if (v.phase === 'raids') return { pickable: g => !g.opened || !g.block, target: v.pending?.giftId, hint: 'Tap a stash house, or a gift to steal it' };
    if (v.phase === 'finalSwap') return { pickable: g => g.opened && !g.block, hint: 'Tap a gift to swap' };
    return { pickable: () => false, hint: '' };
  },
  pick(c, id) {
    const v = c.view;
    const g = v.gifts.find(x => x.id === id);
    if (!g) return;
    if (v.phase === 'raids') {
      if (v.pending) return c.toast('Finish revealing the last stash house first.', { error: true });
      if (!g.opened) return c.confirmSheet({ title: `Raid ${g.stash}?`, text: `${esc(pickerName(v))} opens a <b style="color:${GANG_COLOR[g.gang]}">${esc(GANG_TITLE[g.gang])}</b> stash house.`, yes: 'Raid' },
        btn => c.act({ type: 'targetRaid', giftId: g.id, random: false }, btn));
      return confirmSteal(c, g);
    }
    if (v.phase === 'finalSwap') return confirmSwap(c, g);
  },
  render(c) {
    const v = c.view;
    if (v.phase === 'recap') return recap(c);
    if (v.phase === 'finalSwap') return finalSwap(c);
    const robbed = v.active?.robbed ? '<span class="chip red">JUST ROBBED</span>' : '';
    const head = `<div class="turnhd"><div class="who">TURN ${v.turn} \u00b7 <span>${esc(pickerName(v))}</span>\u2019s pick</div>${robbed}</div>`;
    if (v.pending) {
      const g = v.gifts.find(x => x.id === v.pending.giftId);
      return `${head}
      <div class="raiding">
        <div class="top">${gangSq(g.gang)}<div><b>Raiding</b><span>${esc(g.stash)}</span></div></div>
        <div class="body">
          <input id="what" class="field" placeholder="What is it?" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="done" maxlength="80" autofocus>
          <div class="btns"><button class="btn gold" id="reveal">Reveal</button><button class="btn ghost sm" id="cancel" style="width:100%">Cancel (mis-tap)</button></div>
        </div>
      </div>`;
    }
    const left = v.gifts.filter(g => !g.opened).length;
    const stealable = v.gifts.filter(g => g.opened && !g.block).length;
    return `${head}
      <div id="mapslot"></div>
      <div class="btns">
        <button class="btn pink" id="random" ${left ? '' : 'disabled'}>Random stash house <span class="muted" style="color:rgba(255,255,255,.75)">(${left})</span></button>
        <button class="btn" id="steal" ${stealable ? '' : 'disabled'}>Steal a gift <span class="muted">(${stealable})</span></button>
      </div>`;
  },
  bind(root, c) {
    const v = c.view;
    root.querySelector('#random')?.addEventListener('click', e => c.act({ type: 'randomRaid' }, e.currentTarget));
    root.querySelector('#steal')?.addEventListener('click', () => c.go('steal', { mirror: false }));
    const what = root.querySelector('#what');
    if (what) {
      const reveal = async (btn) => {
        const label = what.value.trim();
        if (!label) { c.toast('Type what the gift is first.', { error: true }); what.focus(); return; }
        if (await c.act({ type: 'reveal', label }, btn)) what.value = '';
      };
      root.querySelector('#reveal').onclick = e => reveal(e.currentTarget);
      what.addEventListener('keydown', e => { if (e.key === 'Enter') reveal(root.querySelector('#reveal')); });
      root.querySelector('#cancel').onclick = e => c.act({ type: 'cancelRaid' }, e.currentTarget);
      if (document.activeElement !== what) setTimeout(() => what.focus(), 30);
    }
    bindFinal(root, c);
    root.querySelector('#textrecap')?.addEventListener('click', () => recapSheet(c));
    root.querySelector('#newgame')?.addEventListener('click', () => c.confirmSheet({ title: 'Start a new game?', text: 'Players and gifts are cleared. Options and the map stay. (Undo can\u2019t bring this back.)', yes: 'New game', cls: 'red' }, btn => c.act({ type: 'newGame' }, btn)));
  },
};

/** The recap as text to paste into a group text: Copy (works on plain http too) and Share. */
export async function recapSheet(c) {
  const get = async full => (await fetch(`/api/recap${full ? '?full=1' : ''}`, { cache: 'no-store' })).text();
  let full = false, text = await get(false).catch(() => '');
  c.sheet(`<h2>Text recap</h2>
    <label class="small muted" style="display:flex;gap:10px;align-items:center;margin:4px 0 10px"><input type="checkbox" id="full" style="width:22px;height:22px"> Add the play-by-play</label>
    <textarea id="rt" class="field" readonly style="width:100%;height:46dvh;font:500 14px/1.4 var(--f-inter);white-space:pre-wrap;resize:none;background:#fff;color:#10131c;border-color:rgba(0,0,0,0.12)"></textarea>
    <div class="btns two"><button class="btn pink" id="copy">Copy</button><button class="btn gold" id="share">Share</button></div>
    <button class="btn ghost" data-close>Close</button>`, (p) => {
    const ta = p.querySelector('#rt');
    ta.value = text;
    p.querySelector('#full').onchange = async e => { full = e.target.checked; ta.value = text = await get(full); };
    p.querySelector('#copy').onclick = async () => {
      let ok = false;
      try { await navigator.clipboard.writeText(text); ok = true; } catch {}
      if (!ok) { ta.focus(); ta.select(); ta.setSelectionRange(0, text.length); try { ok = document.execCommand('copy'); } catch {} }
      c.toast(ok ? 'Copied. Paste it into your group text.' : 'Select the text and copy it.', { error: !ok });
    };
    const share = p.querySelector('#share');
    if (!navigator.share) share.disabled = true;
    share.onclick = () => navigator.share?.({ title: 'GGA6 recap', text }).catch(() => {});
  });
}

function confirmSteal(c, g) {
  const v = c.view;
  if (g.block) return c.toast(g.block, { error: true });
  c.confirmSheet({ title: `Steal ${g.raw ?? g.label}?`, text: `${esc(pickerName(v))} takes it from <b>${esc(g.holder)}</b>. Steal ${g.steals + 1} of ${v.settings.lockAfterSteals}${g.steals + 1 >= v.settings.lockAfterSteals ? ' \u2014 it locks.' : '.'}`, yes: 'Steal', cls: 'red' },
    async btn => { const ok = await c.act({ type: 'steal', giftId: g.id }, btn); if (ok && c.st.app === 'steal') c.go('play', { mirror: false }); return ok; });
}
function confirmSwap(c, g) {
  if (g.block) return c.toast(g.block, { error: true });
  const v = c.view;
  const mine = v.gifts.find(x => x.opened && x.holderId === v.firstPickerId);
  c.confirmSheet({ title: `Swap for ${g.raw ?? g.label}?`, text: `${esc(pickerName(v))} gives ${esc(g.holder)} <b>${esc(mine?.raw ?? mine?.label ?? 'their gift')}</b>.`, yes: 'Swap', cls: 'gold' },
    btn => c.act({ type: 'finalSwap', giftId: g.id }, btn));
}

function giftRow(g, v, { chip = true } = {}) {
  return `<button class="li ${g.block ? 'off' : ''}" data-g="${g.id}">${giftSq(g.locked || g.holderLeft)}
    <div class="grow"><div class="t">${esc(g.label)}</div><div class="s">${esc(g.holder || '')}${g.holderLeft ? ' (left)' : ''}</div></div>
    ${chip && g.block ? reasonChip(g, v) : pipsHtml(g.steals, v.settings.lockAfterSteals)}</button>`;
}

export const steal = {
  title: 'Steal', tab: 'play',
  header(c) { return { title: 'Steal a gift', sub: `Turn ${c.view.turn} \u00b7 ${pickerName(c.view)}` }; },
  render(c) {
    const v = c.view;
    if (v.phase !== 'raids') return '<div class="empty">Stealing only happens during raids.</div>';
    const opened = v.gifts.filter(g => g.opened);
    const ok = opened.filter(g => !g.block), no = opened.filter(g => g.block);
    return `<button class="btn ghost sm" id="back" style="margin-bottom:6px">\u2039 Back to raid</button>
      ${opened.length ? '' : '<div class="empty">No gifts have been recovered yet.</div>'}
      <div class="list">${ok.map(g => giftRow(g, v)).join('')}${no.map(g => giftRow(g, v)).join('')}</div>`;
  },
  bind(root, c) {
    root.querySelector('#back').onclick = () => c.go('play', { mirror: false });
    root.querySelectorAll('[data-g]').forEach(b => (b.onclick = () => confirmSteal(c, c.view.gifts.find(g => g.id === b.dataset.g))));
  },
};

function finalSwap(c) {
  const v = c.view;
  const mine = v.gifts.find(g => g.opened && g.holderId === v.firstPickerId);
  const opened = v.gifts.filter(g => g.opened && g.holderId !== v.firstPickerId);
  const ok = opened.filter(g => !g.block), no = opened.filter(g => g.block);
  return `<div class="turnhd"><div class="who">FINAL SWAP \u00b7 <span>${esc(pickerName(v))}</span></div></div>
    <div class="card"><div class="small muted">${esc(pickerName(v))} has</div><div style="font:700 18px/1.3 var(--f-inter)">${esc(mine?.label || '\u2014')}</div></div>
    <div class="btns"><button class="btn gold" id="keep">Keep my gift</button></div>
    <h3>Or swap with</h3>
    <div class="list">${ok.map(g => giftRow(g, v)).join('')}${no.map(g => giftRow(g, v)).join('')}</div>`;
}
function bindFinal(root, c) {
  root.querySelector('#keep')?.addEventListener('click', () => c.confirmSheet({ title: 'Keep the gift?', text: 'That ends the game and shows the recap.', yes: 'Keep it', cls: 'gold' }, btn => c.act({ type: 'keepGift' }, btn)));
  if (c.view.phase === 'finalSwap') root.querySelectorAll('[data-g]').forEach(b => (b.onclick = () => confirmSwap(c, c.view.gifts.find(g => g.id === b.dataset.g))));
}

function recap(c) {
  const v = c.view;
  const stats = (v.stats || []).map(s => `<div class="card"><div class="small" style="font:800 12px/1 var(--f-barlow);letter-spacing:2px;color:${s.color || 'var(--gold)'}">${esc(s.label)}</div><div style="font:700 18px/1.3 var(--f-barlow);margin-top:4px">${esc(s.value)}</div></div>`).join('');
  return `<h2>Who controls Yuletida</h2>
    <p class="muted small">The recap is on the TV. It stays up until you start a new game. A copy of the game is saved on the laptop (data/games).</p>
    ${stats}
    <div class="btns two"><button class="btn gold" id="textrecap">Text recap</button><a class="btn ghost" href="/recap" target="_blank" rel="noopener">Visual recap</a></div>
    <div class="btns"><button class="btn red" id="newgame">New game</button></div>`;
}
