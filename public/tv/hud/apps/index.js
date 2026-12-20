// The phone's apps. Each renders from props { view, ui, host } and never moves or restyles the phone.
// Host controls (laptop) are wired through props.host = { act(action), ui(patch), confirm(text) }.
import { registerApp } from '../phone.js';
import { groupAvatar, appIcon, giftSvg, lockSvg, shieldSvg, pips, esc, GOLD, ICE, PINK, GANG_TITLE } from '/shared/icons.js';
import { clock } from '../util.js';

export const DOCK = [['claus-crew', 'Claus Crew', 'chat', PINK], ['gifts', 'Gifts', 'gift', '#e0a21f'], ['turn-order', 'Turn Order', 'list', '#8a5cf0'], ['undo', 'Undo', 'undo', '#e0393e']];
export const JOKE_APPS = [['Ruber', 'nose', '#111'], ['Naughty List', 'naughty', '#c62828'], ['CoalBase', 'coal', '#2b2f3a'], ['SleighTok', 'note', '#0d0d12'],
  ['NogDash', 'cup', '#f07a2a'], ['ElfCam', 'cam', '#6a6f7e'], ['Antlr', 'flame', '#ff4f7a'], ['Krampus', 'bell', '#7a1f2b'], ['Snowmail', 'mail', '#2aa7e0'],
  ['Yelf', 'star', '#d32f2f'], ['Stockings', 'chart', '#14161f'], ['Fruitcake', 'cake', '#8a5cf0']];
export const GRID_APPS = [...JOKE_APPS.map(([n, g, c]) => [null, n, g, c]), ['rules', 'Rules', 'book', '#178f4f'], ['map', 'Map', 'pin', '#1e88e5']];

const tile = (id, name, glyph, color, badge = 0) => `<div class="tile" data-app="${id || ''}" data-name="${esc(name)}" style="${id || true ? 'pointer-events:auto;cursor:pointer' : ''}"><div class="ti" style="background:${color}">${appIcon(glyph, 36)}${badge ? `<span class="bd">${badge}</span>` : ''}</div><span>${esc(name)}</span></div>`;

// ---------- Claus Crew (chat + pinned roster) ----------
registerApp('claus-crew', {
  title: 'Claus Crew',
  render({ view, host, newestId }, root) {
    const players = view.players.filter(p => !p.left || view.phase !== 'lobby');
    const n = players.length;
    const cols = n > 4 ? 3 : 2;
    const size = n > 18 ? 16 : 17;
    const newest = newestId ?? view.players.at(-1)?.id;
    const chips = players.map(p => `<div class="nc${p.id === newest && view.phase === 'lobby' ? ' new' : ''}${p.left ? ' left' : ''}" style="font-size:${size}px">${esc(p.name)}</div>`).join('');
    const chat = (view.chat || []).slice(-14).map(m => m.kind === 'sys'
      ? `<div class="sys" data-id="${m.id}">${esc(m.text)}</div>`
      : `<div class="m" data-id="${m.id}"><span style="color:${m.color || PINK}">${esc(m.from)}</span><div>${esc(m.text)}</div></div>`).join('');
    const composer = host
      ? `<input class="add-input" placeholder="Add person (type a name, Enter)" maxlength="24">`
      : `<div>Only the host can add people</div>`;
    return `<div class="ph-head">${groupAvatar()}<div><div class="t">Claus Crew</div><div class="s">${n} member${n === 1 ? '' : 's'}</div></div></div>
      <div class="pinned"><div class="ph"><span>PINNED \u00b7 IN THE GAME</span><b>${n}</b></div><div class="grid" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${chips}</div></div>
      <div class="chatlog">${chat}</div><div class="composer">${composer}</div>`;
  },
  mounted(root, { host, prevChatIds }) {
    const log = root.querySelector('.chatlog');
    // fade in lines we haven't shown before
    for (const el of log.children) if (prevChatIds && !prevChatIds.has(Number(el.dataset.id))) el.classList.add('fresh');
    if (host) {
      const inp = root.querySelector('.add-input');
      inp.addEventListener('keydown', async (e) => {
        if (e.key === 'Enter' && inp.value.trim()) {
          const name = inp.value.trim();
          inp.value = '';
          inp.blur(); // the laptop's lobby key capture keeps feeding it; shortcuts work in between
          await host.act({ type: 'addPlayer', name });
        }
        e.stopPropagation();
      });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Escape') { inp.value = ''; inp.blur(); } });
    }
  },
});

// ---------- Home ----------
registerApp('home', {
  title: 'Home',
  render({ view, unread = 0, demoClock }) {
    const d = new Date();
    const time = demoClock || clock(d).replace(/ [ap]m$/, '');
    const date = d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    return `<div class="home"><div class="clock">${time}</div><div class="date">${esc(date)}</div>
      <div class="apps">${GRID_APPS.map(([id, n, g, c]) => tile(id, n, g, c)).join('')}</div><div style="flex:1"></div>
      <div class="note">${lockSvg(GOLD, 14)}<span>Edits open on your remote, not the TV</span></div>
      <div class="dock">${DOCK.map(([id, n, g, c]) => tile(id, n, g, c, id === 'claus-crew' ? unread : 0)).join('')}</div></div>`;
  },
  mounted(root, { host }) {
    root.querySelectorAll('.tile').forEach(t => t.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = t.dataset.app;
      t.classList.remove('wiggle', 'open'); void t.offsetWidth;
      if (!id) { t.classList.add('wiggle'); return; }
      if (!host) return;
      t.classList.add('open');
      host.openApp(id);
    }));
  },
});

// ---------- Gifts ----------
export function sortedGifts(view) {
  const g = view.gifts.filter(x => x.opened);
  const rank = x => (x.locked || x.holderLeft ? 2 : x.safe ? 1 : 0);
  return g.sort((a, b) => rank(a) - rank(b));
}
registerApp('gifts', {
  title: 'Gifts',
  render({ view, host }) {
    const gifts = sortedGifts(view);
    const can = gifts.filter(x => !x.block).length;
    const left = view.gifts.filter(x => !x.opened).length;
    const sub = view.phase === 'raids' ? `${can} you can steal \u00b7 ${left} stash house${left === 1 ? '' : 's'} left` : `${gifts.length} recovered \u00b7 ${left} stash house${left === 1 ? '' : 's'} left`;
    const rows = gifts.map(g => {
      const dimmed = g.locked || g.safe || g.holderLeft;
      const tag = g.locked || g.holderLeft ? lockSvg(GOLD, 16) : g.safe ? `<span style="display:inline-flex;gap:3px;align-items:center;font:800 12px/1 var(--f-barlow);color:${ICE}">${shieldSvg(ICE, 12)}SAFE</span>` : pips(g.steals, { size: 10, gap: 3 });
      return `<div class="gr${dimmed ? ' dimmed' : ''}" data-id="${g.id}" style="${host ? 'pointer-events:auto;cursor:pointer' : ''}"><div class="a"><b>${esc(g.label)}</b><span>${esc(g.holder)}${g.holderLeft ? ' (left)' : ''}</span></div>${tag}</div>`;
    }).join('');
    return `<div class="giftsapp"><div class="hd"><div class="ai" style="background:#e0a21f">${giftSvg('#fff', 24)}</div><div><div class="t">Gifts</div><div class="s">${sub}</div></div></div><div class="list">${rows || '<div class="s" style="color:var(--muted);font:400 16px var(--f-inter);margin-top:20px">No gifts recovered yet.</div>'}</div></div>`;
  },
  mounted(root, { host }) {
    if (!host) return;
    root.querySelectorAll('.gr').forEach(r => r.addEventListener('click', (e) => { e.stopPropagation(); host.giftMenu(r.dataset.id, r); }));
  },
});

// ---------- Rules ----------
export const RULES_HTML = (s = { lockAfterSteals: 3 }) => `<ol>
  <li>Everyone brings one wrapped gift. Each one is a <b>stash house</b> on the map, held by a gang.</li>
  <li>The app picks a <b>secret</b> turn order. You find out it's your turn when your name comes up.</li>
  <li>On your turn, <b>raid a stash house</b> (open a new gift) or <b>steal</b> a recovered gift.</li>
  <li>Opening is permanent.</li>
  <li>If your gift is stolen, you go right away.</li>
  <li><b>No instant steal-back.</b> A just-stolen gift is safe until the next stash house is raided.</li>
  <li>A gift <b>locks</b> on its ${s.lockAfterSteals === 1 ? '1st' : s.lockAfterSteals === 2 ? '2nd' : s.lockAfterSteals === 3 ? '3rd' : `${s.lockAfterSteals}th`} steal.</li>
  <li>When every stash house is raided, the first picker gets <b>one last swap</b> (or keeps their gift).</li>
  <li>Leaving early? Your gift locks and goes home with you.</li></ol>`;
registerApp('rules', {
  title: 'Rules',
  render({ view }) {
    return `<div class="giftsapp"><div class="hd"><div class="ai" style="background:#178f4f">${appIcon('book', 24)}</div><div><div class="t">House rules</div><div class="s">Grand Gift Auto 6</div></div></div><div class="rules">${RULES_HTML(view.settings)}</div></div>`;
  },
});

// ---------- Map ----------
registerApp('map', {
  title: 'Map',
  render({ view, host }) {
    const ok = ['lobby', 'recap'].includes(view.phase);
    return `<div class="giftsapp"><div class="hd"><div class="ai" style="background:#1e88e5">${appIcon('pin', 24)}</div><div><div class="t">Map</div><div class="s">Yuletida map editor</div></div></div>
      <div class="rules"><p>Edit terrain, labels, the TV footprint, gang turf and stash-house spawn spots.</p>
      <p>${ok ? 'It opens full screen on the TV and saves by itself.' : 'The editor is locked while a game is in progress.'}</p>
      ${host && ok ? '<button class="ph-btn gold open-ed" style="margin-top:10px">Open map editor</button>' : ''}</div></div>`;
  },
  mounted(root, { host }) { root.querySelector('.open-ed')?.addEventListener('click', e => { e.stopPropagation(); host.openEditor(); }); },
});

// ---------- Undo (laptop) ----------
registerApp('undo', {
  title: 'Undo',
  render({ view, host }) {
    return `<div class="giftsapp"><div class="hd"><div class="ai" style="background:#e0393e">${appIcon('undo', 24)}</div><div><div class="t">Undo</div><div class="s">Rewind the last action</div></div></div>
      <div class="rules"><p>${view.lastAction ? `Last action: <b>${esc(view.lastAction)}</b>` : 'Nothing to undo yet.'}</p>
      ${host && view.canUndo ? '<button class="ph-btn red do-undo" style="margin-top:10px">Undo it</button>' : ''}</div></div>`;
  },
  mounted(root, { host, view }) {
    root.querySelector('.do-undo')?.addEventListener('click', async e => { e.stopPropagation(); if (await host.confirm(`Undo \u201c${view.lastAction}\u201d?`)) host.act({ type: 'undo' }); });
  },
});

// ---------- Turn Order (remote-only; on the laptop after a warning) ----------
registerApp('turn-order', {
  title: 'Turn Order', remoteOnly: true,
  render({ view }) {
    const rows = (view.order || []).map((p, i) => `<li><span>${i + 1}. ${esc(p.name)}${p.left ? ' (left)' : ''}</span><span>${p.active ? '<b style="color:var(--pink)">UP NOW</b>' : p.played ? '\u2713' : ''}</span></li>`).join('');
    return `<div class="giftsapp"><div class="hd"><div class="ai" style="background:#8a5cf0">${appIcon('list', 24)}</div><div><div class="t">Turn Order</div><div class="s">The secret order</div></div></div>
      <div class="warn">${lockSvg(GOLD, 12)} Only you can see this. Close it before guests look.</div>
      <ol class="order" style="list-style:none;padding:0;margin:10px 0 0;overflow:auto">${rows || '<li>Shuffled when the game starts.</li>'}</ol></div>`;
  },
});

// ---------- Options (laptop) ----------
const OPTS = [['lockAfterSteals', 'Lock after N steals', 'num'], ['freezeJustStolen', 'Just-stolen gift is safe until the next raid'], ['finalSwap', 'Final swap for first picker'],
  ['finalSwapCanTakeLocked', 'Final swap can take a locked gift'], ['useSpawnSpots', 'Use spawn spots'], ['spawnInTurf', 'Stash houses spawn in their gang\u2019s turf'],
  ['wipedTurfGrey', 'Wiped-out gang\u2019s turf fades grey'], ['jokes', 'Joke banners'], ['clips', 'Video clips'], ['clipSound', 'Clip sound'], ['blipSpotlight', 'Player blip spotlight']];
export { OPTS };
registerApp('options', {
  title: 'Options',
  render({ view, host }) {
    const s = view.settings;
    const rows = OPTS.map(([k, label, t]) => `<div class="gr" style="pointer-events:auto"><div class="a"><b style="white-space:normal">${esc(label)}</b></div>${t === 'num'
      ? `<span style="display:flex;gap:6px;align-items:center"><button class="ph-btn ghost" data-k="${k}" data-d="-1">\u2212</button><b style="font:700 20px var(--f-inter);width:22px;text-align:center">${s[k]}</b><button class="ph-btn ghost" data-k="${k}" data-d="1">+</button></span>`
      : `<button class="ph-btn ${s[k] ? 'gold' : 'ghost'}" data-k="${k}">${s[k] ? 'ON' : 'OFF'}</button>`}</div>`).join('');
    return `<div class="giftsapp"><div class="hd"><div class="ai" style="background:#555c6b">${appIcon('gear', 24)}</div><div><div class="t">Options</div><div class="s">${view.phase === 'lobby' ? 'Set these before Start' : 'Game rules are locked now'}</div></div></div><div class="list" style="overflow:auto">${rows}</div></div>`;
  },
  mounted(root, { host, view }) {
    if (!host) return;
    root.querySelectorAll('button[data-k]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation();
      const k = b.dataset.k;
      const value = b.dataset.d ? view.settings[k] + Number(b.dataset.d) : !view.settings[k];
      host.act({ type: 'setOption', key: k, value });
    }));
  },
});
