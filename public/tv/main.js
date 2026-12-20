// TV boot: mount every singleton once, then drive them from the server (or a demo fixture).
import { buildWorld } from '/src/map/world.js';
import { rasterize, Grid } from '/src/map/grid.js';
import { MapView } from '/tv/map/mapview.js';
import { PinLayer } from '/tv/hud/pins.js';
import { PlayerBlip } from '/tv/hud/blip.js';
import { TopBar } from '/tv/hud/topbar.js';
import { NameCard } from '/tv/hud/name-card.js';
import { MomentBanner } from '/tv/hud/banner.js';
import { LocationCard } from '/tv/hud/location-card.js';
import { ChatBanner } from '/tv/hud/chat-banner.js';
import { Phone } from '/tv/hud/phone.js';
import '/tv/hud/apps/index.js';
import { ClipPlayer } from '/tv/hud/clip-player.js';
import { RecapModal } from '/tv/hud/recap.js';
import { Toast } from '/tv/hud/toast.js';
import { Moments } from '/tv/moments.js';
import { Director } from '/tv/director.js';
import { connect } from '/shared/net.js';
import { fixture } from '/shared/fixtures.js';
import { probePortraits } from '/shared/icons.js';
import { h } from '/tv/hud/util.js';

const params = new URLSearchParams(location.search);
const DEMO = params.get('demo');
const FAST = params.get('fast') === '1';
const HOST = params.get('host') === '1';
const stage = document.getElementById('stage');
if (FAST) stage.classList.add('fast');

// ---------- mount once ----------
const worldEl = h('<div id="world"></div>');
const shake = h('<div id="shake"></div>');
stage.appendChild(shake);
shake.appendChild(worldEl);
const mv = new MapView(worldEl);
mv.fast = FAST;
const pins = new PinLayer(worldEl, mv);
const dim = h('<div id="dim"></div>');
shake.appendChild(dim);
const blip = new PlayerBlip(shake, mv, pins);
const hud = h('<div id="hud" class="layer"></div>');
shake.appendChild(hud);
const card = new LocationCard(hud);
const topbar = new TopBar(stage);
const banner = new MomentBanner(shake);
const nameCard = new NameCard(stage, topbar);
const phone = new Phone(stage);
const chat = new ChatBanner(stage);
const clip = new ClipPlayer(stage, topbar);
const recap = new RecapModal(stage);
const toast = new Toast(stage);
const qrEl = h('<div id="qr" class="hidden"><b>GRAB THE REMOTE</b><img alt="QR code for the remote"><span>Scan, then enter the host PIN</span></div>');
stage.appendChild(qrEl);
const connEl = h('<div id="conn" class="hidden">Reconnecting\u2026</div>');
stage.appendChild(connEl);

const moments = new Moments({ fast: FAST, freeze: !!DEMO });
const components = {
  mv, pins, blip, topbar, nameCard, banner, card, phone, chat, clip, recap, toast, dim, shake, worldEl, stage,
  qr(on, version) {
    const show = !!on && !DEMO;
    if (show && qrEl.dataset.loaded !== String(version)) { qrEl.querySelector('img').src = `/api/qr.svg?${version ?? Date.now()}`; qrEl.dataset.loaded = String(version); }
    if (!show) delete qrEl.dataset.loaded;
    qrEl.classList.toggle('hidden', !show);
  },
};

function fit() {
  const s = Math.min(innerWidth / 1920, innerHeight / 1080);
  stage.style.transform = `scale(${s})`;
  stage.style.left = `${(innerWidth - 1920 * s) / 2}px`;
  stage.style.top = `${(innerHeight - 1080 * s) / 2}px`;
  mv.resize(s);
}

// ---------- map ----------
let world = null, raster = null, grid = null, map = null, mapVersion = null;
async function loadMap() {
  map = await (await fetch('/api/map', { cache: 'no-store' })).json();
  mapVersion = map.version;
  if (!world) { world = buildWorld(map.world.seed); raster = rasterize(world, map.world.cell); }
  grid = new Grid(raster, map.terrain, map.turf);
  mv.setWorld(world, grid, map);
  components.map = { world, raster, grid, map };
}

await Promise.all([
  document.fonts.load("400 40px 'Pricedown'"), document.fonts.load("400 26px 'Anton'"), document.fonts.load("400 34px 'Kaushan Script'"),
  ...[500, 600, 700, 800].map(w => document.fonts.load(`${w} 20px 'Barlow Semi Condensed'`)), document.fonts.load("400 18px 'Inter'"),
  probePortraits(),
]).catch(() => {});
await loadMap();
fit();
addEventListener('resize', fit);

// ---------- host (laptop) control ----------
let host = null;
let net = null;
if (HOST && !DEMO) {
  try {
    const r = await fetch('/api/host-token');
    if (r.ok) {
      const { token } = await r.json();
      const { HostControls } = await import('/tv/host.js');
      host = new HostControls({ components, token, getNet: () => net, getView: () => director.view, getUi: () => director.ui, reloadMap: loadMap });
    } else toast.show('Host control only works on the laptop running the server.', { ms: 5000, error: true });
  } catch (e) { console.error(e); }
} else if (HOST && DEMO) {
  const { HostControls } = await import('/tv/host.js');
  host = new HostControls({ components, token: 'demo', getNet: () => null, getView: () => director.view, getUi: () => director.ui, demo: true, reloadMap: loadMap });
}

const director = new Director(components, moments, { host });

// ---------- first-run setup (laptop only) ----------
let setup = null;
if (HOST && (!DEMO || DEMO === 'setup')) {
  const { Setup } = await import('/tv/setup.js');
  setup = new Setup(stage, { demo: DEMO });
}
window.__director = director;

// ---------- editor ----------
let editor = null;
let editorLoading = null;
components.editor = async (open) => {
  if (open && !editor) {
    editorLoading ||= import('/tv/editor/editor.js').then(({ Editor }) => {
      editor = new Editor({ stage, components, host, getNet: () => net, demo: !!DEMO, onClose: (dirty) => { if (dirty) loadMap(); } });
    });
    await editorLoading;
  }
  if (!editor) return;
  if (open && !editor.isOpen) {
    editor.open(DEMO?.startsWith('editor-') ? { 'editor-spawns': 'spawns' }[DEMO] || DEMO.slice(7) : null);
    if (DEMO) setTimeout(() => { window.__ready = true; }, 200);
  } else if (!open && editor.isOpen) editor.close();
};

// ---------- keyboard fallback ----------
addEventListener('keydown', (e) => {
  if (e.target.matches?.('input, textarea')) return;
  if (editor?.isOpen && e.key !== 'Escape') return;
  const k = e.key.toLowerCase();
  if (setup?.open) { if (k === 'escape') setup.hide(); return; }
  if (k === ' ') { e.preventDefault(); moments.skip(); }
  if (!host || !net) { if (k === ' ') return; }
  if (k === 'u') host?.undo();
  else if (k === 'r') host?.randomRaid();
  else if (k === 'q') host?.toggleQr();
  else if (k === 'e') host?.openEditor();
  else if (k === 's') setup?.show(true);
  else if (k === 'escape') { if (editor?.isOpen) host?.closeEditor(); else host?.escape(); }
});

// ---------- demo or live ----------
if (DEMO) {
  const fx = fixture(DEMO === 'setup' ? 'lobby-full' : DEMO);
  if (!fx) { toast.show(`Unknown fixture "${DEMO}"`, { ms: 0, error: true }); window.__ready = true; }
  else runFixture(fx);
  if (DEMO === 'setup') setup.show().then(() => setTimeout(() => { window.__ready = true; }, 300));
} else {
  net = connect({
    role: 'tv', token: host?.token || '',
    onStatus: s => connEl.classList.toggle('hidden', s === 'open'),
    onMessage: async (msg) => {
      if (msg.t === 'reload') return location.reload();
      if (setup?.open && msg.ui && msg.ui.qr === false) setup.hide();
      if (msg.t === 'state') { if (msg.mapVersion && msg.mapVersion !== mapVersion && !editor?.isOpen) await loadMap(); director.onState(msg.view, msg.ui); }
      else if (msg.t === 'events') director.onEvents(msg.events, msg.view, msg.ui);
      else if (msg.t === 'ui') director.onUi(msg.ui);
      else if (msg.t === 'skip') moments.skip();
      else if (msg.t === 'map') { if (msg.mapVersion !== mapVersion && !(editor?.isOpen && msg.from === 'editor')) await loadMap(); }
      else if (msg.t === 'ack' && !msg.ok && host) toast.show(msg.error, { ms: 3000, error: true });
    },
  });
  host?.attach(net);
  setup?.show();
  window.__ready = true;
}

function runFixture(fx) {
  topbar.render({ clock: fx.clock });
  director.demoClock = fx.demoClock;
  if (fx.mapOnly) {
    for (const el of [topbar.el, pins.el]) el.classList.add('hidden');
    director.commit(fx.view, fx.ui);
    phone.close();
    window.__ready = true;
    return;
  }
  director.commit(fx.view, fx.ui);
  topbar.render({ clock: fx.clock, turnLabel: topbar.turnEl.textContent, picker: topbar.playerEl.textContent, counts: fx.view.counts, wiped: fx.view.wipedOut, gold: fx.view.phase === 'finalSwap', noAnim: true });
  if (fx.newest) pins.markNew(fx.newest);
  if (fx.dim) director.setDim(fx.dim);
  if (fx.chatPin) chat.pin(fx.chatPin);
  if (fx.bars) return runBars(fx);
  if (fx.popover && host) host.showPopover(fx.popover);
  if (fx.editor) return;
  const evs = fx.events.filter(Boolean);
  for (const e of evs) {
    if (e.type === 'blipOnly') moments.push('blip', ctx => blip.drop({ name: e.name, x: e.blip.x, y: e.blip.y }, ctx));
    else if (e.type === 'clipOnly') moments.push('clip', ctx => clip.play({ ...e.clip, gang: e.gang, title: e.title, sub: e.sub }, ctx));
    else director.queueEvents([e], fx.after || fx.view, fx.ui, fx.view);
  }
  if (fx.showAfterView && fx.after) moments.push('commit', async () => director.commit(fx.after, fx.ui));
  if (!evs.length) { setTimeout(() => { window.__ready = true; }, 100); }
}

/** bars fixture: the one TopBar rendered in each phase, captured into four strips. */
function runBars(fx) {
  const S = fx.view;
  const full = { 'MALL SANTAS': 7, 'GINGERBREAD MAFIA': 4, 'RAIN-DEER': 3, 'GREEN MEANIES': 4, 'ELVES ANGELS': 6 };
  const all = ['MALL SANTAS', 'GINGERBREAD MAFIA', 'RAIN-DEER', 'GREEN MEANIES', 'ELVES ANGELS'];
  const rows = [
    ['LOBBY', { clock: '8:12 pm', counts: full, wiped: [], unread: true }],
    ['RAIDS (A TURN)', { clock: '9:03 pm', turnLabel: 'TURN 16', picker: 'Uncle Ray', counts: S.counts, wiped: S.wipedOut, unread: true }],
    ['FINAL SWAP', { clock: '10:21 pm', turnLabel: 'FINAL SWAP', picker: 'Aunt Carol', gold: false, counts: {}, wiped: all, unread: true }],
    ['RECAP', { clock: '10:24 pm', counts: {}, wiped: all, unread: false }],
  ];
  phone.close();
  stage.style.background = '#1a1e2a';
  worldEl.style.visibility = 'hidden';
  dim.style.opacity = 0;
  const strips = h('<div class="layer" style="z-index:30;background:#1a1e2a"></div>');
  rows.forEach(([label, props], i) => {
    topbar.render({ ...props, noAnim: true });
    const strip = h(`<div style="position:absolute;left:0;top:${60 + i * 250}px;width:1920px;height:180px;overflow:hidden"></div>`);
    const shot = document.createElement('canvas');
    shot.width = 1920 * 2; shot.height = 180 * 2;
    shot.style.cssText = 'position:absolute;left:0;top:0;width:1920px;height:180px';
    const g = shot.getContext('2d');
    g.drawImage(mv.canvas, 0, (200 + i * 150) * mv.k, 1920 * mv.k, 180 * mv.k, 0, 0, shot.width, shot.height);
    strip.appendChild(shot);
    const bar = topbar.el.cloneNode(true);
    bar.removeAttribute('id');
    bar.style.cssText = 'position:absolute;left:0;right:0;top:46px;height:88px;background:var(--bar-bg);display:grid;grid-template-columns:1fr auto 1fr;align-items:center;column-gap:30px;padding:0 30px';
    strip.appendChild(bar);
    strip.appendChild(h(`<div style="position:absolute;left:30px;top:10px;font:800 18px/1 var(--f-barlow);color:#fff;letter-spacing:3px;background:rgba(26,30,42,0.85);padding:6px 10px">${label}</div>`));
    strips.appendChild(strip);
  });
  stage.appendChild(strips);
  topbar.el.classList.add('hidden');
  window.__ready = true;
}
