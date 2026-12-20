// Undo, More (Rules, Map, Options, QR, New game), and the Options form.
import { esc } from '/shared/icons.js';
import { RULES_HTML } from '/tv/hud/apps/index.js';

export const undo = {
  title: 'Undo',
  header() { return { title: 'Undo', sub: 'Last action' }; },
  render(c) {
    const v = c.view;
    return `<div class="card"><div class="small muted">Last action</div><div style="font:700 19px/1.3 var(--f-inter);margin-top:4px">${esc(v.lastAction || 'Nothing yet')}</div></div>
      <div class="btns"><button class="btn red" id="undo" ${v.canUndo === false ? 'disabled' : ''}>Undo it</button></div>
      <p class="small muted">The TV shows "Rewinding\u2026" and puts everything back exactly as it was.</p>`;
  },
  bind(root, c) {
    root.querySelector('#undo').onclick = () => c.confirmSheet({ title: 'Undo?', text: `Undo: <b>${esc(c.view.lastAction || 'last action')}</b>`, yes: 'Undo', cls: 'red' }, btn => c.act({ type: 'undo' }, btn));
  },
};

export const more = {
  title: 'More',
  header(c) { return { title: 'More', sub: `Hosted by ${c.view.host || 'Santa'}` }; },
  render(c) {
    const qr = c.ui.qrForced;
    const canEdit = ['lobby', 'recap'].includes(c.view.phase);
    return `<div class="list">
      <button class="li" data-go="options"><div class="grow"><div class="t">Options</div><div class="s m">Game rules and TV presentation</div></div>\u203a</button>
      <button class="li" data-go="rules"><div class="grow"><div class="t">Rules</div><div class="s m">Shows the house rules on the TV phone</div></div>\u203a</button>
      <button class="li" data-go="map"><div class="grow"><div class="t">Map</div><div class="s m">${canEdit ? 'Open the map editor on the TV' : 'Editor opens in the lobby or after the game'}</div></div>\u203a</button>
      <button class="li" id="qr"><div class="grow"><div class="t">${qr ? 'Hide' : 'Show'} the remote QR on the TV</div><div class="s m">For a second phone, or if this one dies</div></div></button>
      <button class="li" id="home"><div class="grow"><div class="t">Close the TV phone</div><div class="s m">Slides the on-TV phone away</div></div></button>
      <button class="li" id="rotate"><div class="grow"><div class="t" style="color:var(--red)">Kick other remotes / change PIN</div><div class="s m">Other paired phones must re-enter the new PIN. This phone keeps working.</div></div></button>
      ${['lobby', 'recap'].includes(c.view.phase) ? '<button class="li" id="newgame"><div class="grow"><div class="t" style="color:var(--red)">New game</div><div class="s m">Clears players and gifts</div></div></button>' : ''}
    </div>`;
  },
  bind(root, c) {
    root.querySelectorAll('[data-go]').forEach(b => (b.onclick = () => c.go(b.dataset.go)));
    root.querySelector('#qr').onclick = () => c.uiPatch({ qrForced: !c.ui.qrForced });
    root.querySelector('#home').onclick = () => c.uiPatch({ phoneApp: null });
    root.querySelector('#rotate').onclick = () => c.confirmSheet({ title: 'Kick other remotes?', text: 'Generates a new PIN. Any other paired phone goes back to the PIN screen. This phone keeps working.', yes: 'Rotate', cls: 'red' }, btn => c.act({ type: 'rotateToken' }, btn));
    root.querySelector('#newgame')?.addEventListener('click', () => c.confirmSheet({ title: 'Start a new game?', text: 'Players and gifts are cleared. Options and the map stay.', yes: 'New game', cls: 'red' }, btn => c.act({ type: 'newGame' }, btn)));
  },
};

const back = '<button class="btn ghost sm" id="back" style="margin-bottom:8px">\u2039 More</button>';
const bindBack = (root, c) => { root.querySelector('#back').onclick = () => c.go('more'); };

export const rules = {
  title: 'Rules', tab: 'more',
  render(c) { return `${back}<div class="ruleslist">${RULES_HTML(c.view.settings)}</div>`; },
  bind: bindBack,
};

export const mapApp = {
  title: 'Map', tab: 'more',
  render(c) {
    const ok = ['lobby', 'recap'].includes(c.view.phase);
    return `${back}<h2>Map editor</h2>
      <p class="muted">The editor opens full screen on the TV. Drive it with the laptop's mouse and keyboard. ${ok ? '' : '<br><b style="color:var(--gold)">It can\u2019t open mid-game.</b>'}</p>
      <p class="small muted">Spawn spots: ${c.view.mapSpawns ?? '?'} \u00b7 players: ${c.view.players.length}</p>
      <div class="btns"><button class="btn pink" id="open" ${ok ? '' : 'disabled'}>${c.ui.editor ? 'Close map editor' : 'Open map editor on TV'}</button></div>`;
  },
  bind(root, c) { bindBack(root, c); root.querySelector('#open').onclick = () => c.uiPatch({ editor: !c.ui.editor }); },
};

// [key, label, kind, note]
const OPTIONS = [
  ['lockAfterSteals', 'Lock after N steals', 'num'],
  ['freezeJustStolen', 'Just-stolen gift is safe until the next raid'],
  ['finalSwap', 'Final swap for the first picker'],
  ['finalSwapCanTakeLocked', 'Final swap can take a locked gift'],
  ['useSpawnSpots', 'Use spawn spots', null, 'Else random land points inside the TV view'],
  ['spawnInTurf', 'Stash houses spawn in their gang\u2019s turf'],
  ['wipedTurfGrey', 'Wiped-out gang\u2019s turf fades grey', 'live'],
  ['jokes', 'Joke banners', 'live'],
  ['blipSpotlight', 'Player blip spotlight', 'live'],
  ['clips', 'Video clips', 'live'],
  ['clipSound', 'Clip sound', 'live'],
  ['clipMode', 'Clip size', 'seg:full=Full,pip=PiP'],
  ['momentSpeed', 'Moment speed', 'seg:normal=Normal,fast=Fast'],
];
const LIVE = new Set(['wipedTurfGrey', 'jokes', 'blipSpotlight', 'clips', 'clipSound', 'clipMode', 'momentSpeed']);

export const options = {
  title: 'Options', tab: 'more',
  header(c) { return { title: 'Options', sub: c.view.phase === 'lobby' ? 'Before Start' : 'Game rules are locked' }; },
  render(c) {
    const s = c.view.settings;
    const lobby = c.view.phase === 'lobby';
    return `${back}${lobby ? '' : '<p class="small muted" style="margin:0 0 6px">The game is running, so only the TV presentation options can change.</p>'}
      ${OPTIONS.map(([k, label, kind, note]) => {
        const off = !lobby && !LIVE.has(k) ? 'disabled' : '';
        let ctl;
        if (kind === 'num') ctl = `<div class="seg" ${off}>${[2, 3, 4, 5].map(n => `<button data-k="${k}" data-v="${n}" class="${s[k] === n ? 'on' : ''}" ${off}>${n}</button>`).join('')}</div>`;
        else if (kind?.startsWith('seg:')) ctl = `<div class="seg" ${off}>${kind.slice(4).split(',').map(p => { const [v, l] = p.split('='); return `<button data-k="${k}" data-v="${v}" data-str="1" class="${s[k] === v ? 'on' : ''}" ${off}>${l}</button>`; }).join('')}</div>`;
        else ctl = `<button class="sw ${s[k] ? 'on' : ''}" data-k="${k}" data-bool="1" aria-pressed="${!!s[k]}" aria-label="${esc(label)}" ${off}></button>`;
        return `<div class="opt"><div class="lbl">${esc(label)}${note ? `<small>${esc(note)}</small>` : ''}</div>${ctl}</div>`;
      }).join('')}
      <p class="small muted" style="margin-top:12px">The map has ${c.view.mapSpawns ?? '?'} spawn spots.</p>`;
  },
  bind(root, c) {
    bindBack(root, c);
    root.querySelectorAll('[data-k]').forEach(b => (b.onclick = () => {
      const k = b.dataset.k;
      const value = b.dataset.bool ? !c.view.settings[k] : b.dataset.str ? b.dataset.v : Number(b.dataset.v);
      c.act({ type: 'setOption', key: k, value });
    }));
  },
};
