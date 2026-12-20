// Host remote. One page, tabbed apps; every action goes over the socket and waits for the server's ack.
import { connect } from '/shared/net.js';
import { appIcon, esc } from '/shared/icons.js';
import { fixture } from '/shared/fixtures.js';
import { APPS, TV_APP } from '/remote/apps/index.js';
import { MiniMap } from '/remote/apps/minimap.js';

const params = new URLSearchParams(location.search);
const DEMO = params.get('demo');
let TOKEN = params.get('t') || localStorage.getItem('gga6-token') || '';
if (params.get('t')) localStorage.setItem('gga6-token', params.get('t'));

const $ = s => document.querySelector(s);
const main = $('#main'), tabs = $('#tabs'), sheetEl = $('#sheet'), toastEl = $('#toast');

const st = {
  view: null, ui: {}, app: null, sub: {}, // sub: per-app local state (e.g. steal list open, editing id)
  connected: false, authed: !!DEMO,
};

// ---------- feedback ----------
let toastT;
function toast(text, { error = false, ms = 2600 } = {}) {
  toastEl.textContent = text;
  toastEl.classList.toggle('err', error);
  toastEl.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => toastEl.classList.remove('on'), ms);
}

// ---------- network ----------
let net = null;
async function act(action, btn) {
  if (DEMO) { toast(`Demo: ${action.type}`); return true; }
  btn?.classList.add('busy');
  try { await net.act(action); return true; } catch (e) { toast(e.message, { error: true }); return false; } finally { btn?.classList.remove('busy'); }
}
async function uiPatch(patch) {
  if (DEMO) return true;
  try { await net.ui(patch); return true; } catch (e) { toast(e.message, { error: true }); return false; }
}

// ---------- pairing (trade the host PIN for a token) ----------
async function pair(pin, btn) {
  btn?.classList.add('busy');
  try {
    const r = await fetch('/api/pair', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pin }) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return toast(data.error || 'Wrong PIN.', { error: true });
    localStorage.setItem('gga6-token', data.token);
    location.reload();
  } catch { toast('Couldn’t reach the TV. Try again.', { error: true }); }
  finally { btn?.classList.remove('busy'); }
}

// ---------- sheet (confirm / forms) ----------
function sheet(html, bind) {
  sheetEl.querySelector('.sh-panel').innerHTML = html;
  sheetEl.classList.remove('hidden');
  const close = () => sheetEl.classList.add('hidden');
  // a tap that opened the sheet (map pin on pointerup) is followed by a click on the same spot: ignore it
  const openedAt = performance.now();
  sheetEl.querySelector('.sh-bg').onclick = () => { if (performance.now() - openedAt > 450) close(); };
  sheetEl.querySelectorAll('[data-close]').forEach(b => (b.onclick = close));
  bind?.(sheetEl.querySelector('.sh-panel'), close);
  const f = sheetEl.querySelector('[autofocus]');
  if (f) setTimeout(() => f.focus(), 50);
}
function confirmSheet({ title, text = '', yes = 'Yes', cls = 'pink' }, run) {
  sheet(`<h2>${esc(title)}</h2>${text ? `<p>${text}</p>` : ''}<div class="btns two"><button class="btn ghost" data-close>Cancel</button><button class="btn ${cls}" data-yes>${esc(yes)}</button></div>`,
    (p, close) => { p.querySelector('[data-yes]').onclick = async (e) => { if (await run(e.currentTarget) !== false) close(); }; });
}

// ---------- tabs ----------
function tabsFor(view) {
  const phase = view?.phase || 'lobby';
  const play = phase === 'lobby' ? null : { id: 'play', label: phase === 'finalSwap' ? 'Swap' : phase === 'recap' ? 'Recap' : 'Raid', icon: 'raid' };
  return [play, { id: 'claus-crew', label: 'Crew', icon: 'chat' }, { id: 'gifts', label: 'Gifts', icon: 'gift' },
    { id: 'turn-order', label: 'Order', icon: 'list' }, { id: 'undo', label: 'Undo', icon: 'undo' }, { id: 'more', label: 'More', icon: 'gear' }].filter(Boolean);
}
function defaultApp(view) { return !view || view.phase === 'lobby' ? 'claus-crew' : 'play'; }

function go(app, { mirror = true } = {}) {
  const prev = st.app;
  if (app === 'steal' || app === 'rules' || app === 'map' || app === 'options') st.sub.parent = app === 'steal' ? 'play' : 'more';
  st.app = app;
  if (prev === 'turn-order' && app !== 'turn-order') net?.send({ t: 'order', on: false });
  if (app === 'turn-order' && prev !== 'turn-order') net?.send({ t: 'order', on: true });
  // mirror onto the TV phone (turn order and edit forms stay on the remote)
  if (mirror && !DEMO && st.authed) {
    const tvApp = TV_APP[app];
    if (tvApp !== undefined && tvApp !== st.ui.phoneApp) uiPatch({ phoneApp: tvApp });
  }
  render();
  main.scrollTop = 0;
}

// ---------- render ----------
const map = new MiniMap({ onPick: (id) => APPS.play.pick?.(ctx(), id) });
let mapReady = null;

function ctx() {
  return { view: st.view, ui: st.ui, st, act, uiPatch, go, toast, sheet, confirmSheet, render, map, demo: !!DEMO, send: m => net?.send(m) };
}

function render() {
  const v = st.view;
  if (!st.authed) {
    $('#hd-title').textContent = 'GGA6 Remote';
    $('#hd-sub').textContent = '';
    tabs.innerHTML = '';
    main.innerHTML = `<div class="gate">
      <b>GGA6</b>
      <p>Enter the host PIN from the TV to take the remote.</p>
      <input id="pin" class="field pin" inputmode="numeric" autocomplete="one-time-code" maxlength="4" placeholder="••••" autofocus>
      <button class="btn pink" id="pair">Take the remote</button>
    </div>`;
    const pinEl = $('#pin'), pairBtn = $('#pair');
    const submit = () => { if (/^\d{4}$/.test(pinEl.value)) pair(pinEl.value, pairBtn); else toast('Enter the 4-digit PIN.', { error: true }); };
    pairBtn.onclick = submit;
    pinEl.onkeydown = (e) => { if (e.key === 'Enter') submit(); };
    setTimeout(() => pinEl.focus(), 50);
    return;
  }
  if (!v) { main.innerHTML = '<div class="empty">Connecting\u2026</div>'; return; }
  const list = tabsFor(v);
  if (!st.app || (!APPS[st.app]) || (st.app === 'play' && v.phase === 'lobby')) st.app = defaultApp(v);
  const tabId = APPS[st.app].tab || st.app;
  tabs.innerHTML = list.map(t => `<button data-tab="${t.id}" class="${t.id === tabId ? 'on' : ''}">${appIcon(t.icon, 26)}<span>${t.label}</span>${t.id === 'claus-crew' && st.ui.unread ? '<i class="badge"></i>' : ''}</button>`).join('');
  tabs.querySelectorAll('button').forEach(b => (b.onclick = () => go(b.dataset.tab)));

  const app = APPS[st.app];
  const c = ctx();
  const head = app.header?.(c) || { title: app.title, sub: '' };
  $('#hd-title').textContent = head.title;
  $('#hd-sub').textContent = head.sub || '';

  // keep focus + typed text across re-renders
  const ae = document.activeElement;
  const keep = ae && ae.id && main.contains(ae) ? { id: ae.id, value: ae.value, s: ae.selectionStart, e: ae.selectionEnd } : null;
  main.innerHTML = app.render(c);
  const slot = main.querySelector('#mapslot');
  if (slot) { slot.appendChild(map.el); map.update(v, app.mapOpts?.(c) || {}); }
  app.bind?.(main, c);
  if (keep) {
    const el = document.getElementById(keep.id);
    if (el) { el.value = keep.value; el.focus(); try { el.setSelectionRange(keep.s, keep.e); } catch {} }
  }
}

// ---------- boot ----------
$('#skip').onclick = () => { if (DEMO) return toast('Demo: skip'); net?.send({ t: 'skip' }); toast('Skipped', { ms: 900 }); };

if (DEMO) {
  if (DEMO === 'pin') st.authed = false;
  const fx = fixture(DEMO);
  st.view = fx?.remoteView || fx?.view || null;
  st.ui = fx?.ui || {};
  st.app = params.get('app') || null;
  if (st.app === 'raid') st.app = 'play';
  $('#conn').classList.add('on');
  mapReady = map.load();
  await mapReady;
  render();
  setTimeout(() => { window.__ready = true; }, 150);
} else {
  if (!TOKEN) { st.authed = false; render(); }
  else {
    map.load().then(() => render());
    net = connect({
      role: 'remote', token: TOKEN,
      onStatus: s => { st.connected = s === 'open'; $('#conn').classList.toggle('on', st.connected); if (s === 'open' && st.app === 'turn-order') setTimeout(() => net.send({ t: 'order', on: true }), 50); },
      onMessage: (msg) => {
        if (msg.t === 'reload') return location.reload();
        if (msg.t === 'welcome') { st.authed = msg.authed; if (!msg.authed) { localStorage.removeItem('gga6-token'); render(); } }
        else if (msg.t === 'state') { st.view = msg.view; st.ui = msg.ui || st.ui; if (msg.mapVersion !== map.version) map.load(msg.mapVersion).then(render); render(); }
        else if (msg.t === 'events') {
          const before = st.view?.phase;
          st.view = msg.view; st.ui = msg.ui || st.ui;
          // jump to the screen that matters when the phase changes
          if (before !== st.view.phase && ['raids', 'finalSwap', 'recap'].includes(st.view.phase) && st.app !== 'turn-order') st.app = 'play';
          if (st.view.phase === 'lobby' && st.app === 'play') st.app = 'claus-crew';
          render();
        }
        else if (msg.t === 'ui') { st.ui = msg.ui; render(); }
        else if (msg.t === 'map') { map.load(msg.mapVersion).then(render); }
        else if (msg.t === 'rotated') { TOKEN = msg.token; localStorage.setItem('gga6-token', TOKEN); toast(`New PIN: ${msg.pin}`, { ms: 8000 }); }
      },
    });
    window.__net = net;
    window.__ready = true;
  }
}
