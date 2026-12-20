// GGA6 host server: static pages + one WebSocket. The server owns all state.
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { Store } from './store.js';
import { tvView, remoteView } from './views.js';
import { lanAddress } from './lan.js';
import { pickSpawn, pickBlip } from './spawn.js';
import { Narrator, HOST_NAME } from './narrator.js';
import { loadClips } from './clips.js';
import { loadMap, saveMap, normalizeMap } from '../src/map/mapstore.js';
import { buildWorld } from '../src/map/world.js';
import { rasterize, Grid } from '../src/map/grid.js';
import { RuleError, rng, unopened, playerById } from '../src/rules/engine.js';
import { computeStats } from '../src/rules/stats.js';
import { archiveGame, recapHtml, listGames } from './archive.js';
import { buildRecap, recapText } from '../src/rules/recap.js';
import os from 'node:os';
import { upgradeSaveText } from '../src/rules/legacy.js';
import { displayFontPath, saveDisplayFont, removeDisplayFont } from './display-font.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REAL_DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
const PORT = Number(process.env.PORT || 3000);

// Replay mode: `npm run replay -- data/games/<folder>` plays a saved game back on the TV, in a scratch
// data folder so the real game file is never touched.
const replayArg = (() => { const i = process.argv.indexOf('--replay'); return i >= 0 ? (process.argv[i + 1] || 'latest') : process.env.REPLAY || null; })();
let REPLAY = null;
if (replayArg) {
  let src = replayArg === 'latest' ? listGames(REAL_DATA).at(-1) && path.join(REAL_DATA, 'games', listGames(REAL_DATA).at(-1)) : path.resolve(replayArg);
  if (src && fs.existsSync(src) && fs.statSync(src).isDirectory()) src = path.join(src, 'game.json');
  if (!src || !fs.existsSync(src)) { console.error(`[replay] no saved game at ${replayArg}. Saved games: ${listGames(REAL_DATA).join(', ') || 'none'}`); process.exit(1); }
  REPLAY = { file: src, actions: JSON.parse(upgradeSaveText(fs.readFileSync(src, 'utf8'))).actions || [], speed: Number(process.env.REPLAY_SPEED || 1) || 1 };
}
const DATA = REPLAY ? fs.mkdtempSync(path.join(os.tmpdir(), 'gga6-replay-')) : REAL_DATA;
if (REPLAY) for (const f of ['map.json', 'token.txt']) { try { fs.copyFileSync(path.join(REAL_DATA, f), path.join(DATA, f)); } catch {} }
fs.mkdirSync(path.join(DATA, 'backups'), { recursive: true });

// ---------- state ----------
const store = new Store(path.join(DATA, 'game.json'));
const MAP_FILE = path.join(DATA, 'map.json');
let map = loadMap(MAP_FILE);
const world = buildWorld(map.world.seed);
const raster = rasterize(world, map.world.cell);
let grid = new Grid(raster, map.terrain, map.turf);
let mapVersion = Date.now();
const clips = loadClips(path.join(ROOT, 'assets/clips'));
const narrator = new Narrator({ jokesFile: path.join(ROOT, 'content/jokes.json'), meta: store.meta, clips });
const rand = rng(Date.now() & 0xffffffff);

// The remote token survives restarts so the phone stays paired.
const TOKEN_FILE = path.join(DATA, 'token.txt');
let TOKEN = process.env.TOKEN || '';
if (!TOKEN) {
  try { TOKEN = fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch {}
  if (!/^[a-z0-9]{6,}$/.test(TOKEN)) { TOKEN = crypto.randomBytes(4).toString('hex'); fs.writeFileSync(TOKEN_FILE, TOKEN); }
}
// The host PIN is what a new phone types in to pair; it never leaves the server except in this banner.
const PIN_FILE = path.join(DATA, 'pin.txt');
let PIN = process.env.HOST_PIN || '';
if (!PIN) {
  try { PIN = fs.readFileSync(PIN_FILE, 'utf8').trim(); } catch {}
  if (!/^\d{4}$/.test(PIN)) { PIN = String(crypto.randomInt(0, 10000)).padStart(4, '0'); fs.writeFileSync(PIN_FILE, PIN); }
}
const LAN = lanAddress();
const normalizePublicUrl = u => (u || '').trim().replace(/\/+$/, '');
const cliFlag = name => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };
// An HTTPS tunnel (cloudflared/ngrok) in front of the LAN address, e.g. https://xyz.trycloudflare.com.
let PUBLIC_URL = normalizePublicUrl(process.env.PUBLIC_URL || cliFlag('--public-url') || '');
let qrVersion = 0;
const lanUrl = () => `http://${LAN}:${PORT}/remote`;
const remoteUrl = () => (PUBLIC_URL ? `${PUBLIC_URL}/remote` : lanUrl());
const remoteUrlWithToken = () => `${remoteUrl()}?t=${TOKEN}`;

// TV-only presentation state (not game state)
const ui = { phoneApp: null, card: null, qrForced: false, editor: false };

// ---------- http ----------
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '8mb' }));
const noCache = (res) => res.set('Cache-Control', 'no-store');
// Display font: whatever copy the host added (see server/display-font.js). 404 means "use the fallback".
app.get('/fonts/display', (req, res) => {
  noCache(res);
  const p = displayFontPath(REAL_DATA, ROOT);
  if (!p) return res.status(404).end();
  res.type(p.endsWith('.ttf') ? 'font/ttf' : 'font/otf').sendFile(p);
});
// fonts.css only points at /fonts/display when there is one, so a missing font isn't a console error.
app.get('/shared/fonts.css', (req, res) => {
  noCache(res);
  let css = fs.readFileSync(path.join(ROOT, 'public/shared/fonts.css'), 'utf8');
  if (!displayFontPath(REAL_DATA, ROOT)) css = css.replace(", url('/fonts/display')", '');
  res.type('text/css').send(css);
});
app.use('/assets', express.static(path.join(ROOT, 'assets'), { maxAge: '1h' }));
app.use('/src', express.static(path.join(ROOT, 'src'), { setHeaders: noCache }));
app.use('/shared', express.static(path.join(ROOT, 'public/shared'), { setHeaders: noCache }));
app.use('/tv', express.static(path.join(ROOT, 'public/tv'), { setHeaders: noCache }));
app.use('/remote', express.static(path.join(ROOT, 'public/remote'), { setHeaders: noCache }));
app.use('/gallery', express.static(path.join(ROOT, 'public/gallery'), { setHeaders: noCache }));
app.get('/', (req, res) => res.redirect('/tv'));
app.get('/content/jokes.json', (req, res) => res.sendFile(path.join(ROOT, 'content/jokes.json')));
app.get('/api/state', (req, res) => { noCache(res); res.json(tvView(store.state, store.meta)); });
// after-party recap of the current game: /api/recap (text, ?full=1 adds the play-by-play) and /recap (page)
app.get('/api/recap', (req, res) => { noCache(res); res.type('text/plain; charset=utf-8').send(recapText(buildRecap(store.actions), { full: req.query.full === '1' })); });
app.get('/recap', (req, res) => { noCache(res); res.type('html').send(recapHtml(buildRecap(store.actions), ROOT)); });
app.get('/api/map', (req, res) => { noCache(res); res.json({ ...map, version: mapVersion }); });
app.get('/api/info', (req, res) => { noCache(res); res.json({ lan: `http://${LAN}:${PORT}`, host: HOST_NAME, clips: clips.length }); });
app.get('/api/portraits', (req, res) => {
  noCache(res);
  const dir = path.join(ROOT, 'assets', 'gangs');
  let files = [];
  try { files = fs.readdirSync(dir).filter(f => /\.(png|jpe?g|webp)$/i.test(f)); } catch {}
  res.json(Object.fromEntries(files.map(f => [f.replace(/\.[^.]+$/, ''), `/assets/gangs/${f}`])));
});
app.get('/api/qr.svg', async (req, res) => {
  noCache(res);
  res.type('image/svg+xml').send(await QRCode.toString(remoteUrl(), { type: 'svg', margin: 1, color: { dark: '#10131c', light: '#ffffff' } }));
});
// Through a tunnel every request's socket address is 127.0.0.1, so a loopback check alone isn't enough:
// require that nothing forwarded it from the internet either.
const isLocal = req => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
  && !req.headers['cf-connecting-ip'] && !req.headers['x-forwarded-for'] && !req.headers['x-forwarded-host'];
// The laptop (and only the laptop) can fetch the host token for /tv?host=1.
app.get('/api/host-token', (req, res) => {
  noCache(res);
  if (!isLocal(req)) return res.status(403).json({ error: 'Host control only works on the laptop running the server.' });
  res.json({ token: TOKEN, remote: remoteUrlWithToken() });
});

// The laptop can point the QR/terminal at a running tunnel (cloudflared/ngrok), or clear it to go back to the LAN link.
app.post('/api/public-url', (req, res) => {
  noCache(res);
  if (!isLocal(req)) return res.status(403).json({ error: 'This only works on the laptop running the server.' });
  PUBLIC_URL = normalizePublicUrl(req.body?.url);
  qrVersion++;
  broadcastUi();
  res.json({ remote: remoteUrl() });
});

// First-run setup (laptop only): the PIN, the phone link and the display font, until a phone has paired.
const PAIRED_FILE = path.join(DATA, 'paired.txt');
let everPaired = fs.existsSync(PAIRED_FILE);
function markPaired() {
  if (everPaired) return;
  everPaired = true;
  try { fs.writeFileSync(PAIRED_FILE, new Date().toISOString()); } catch {}
}
app.get('/api/setup', (req, res) => {
  noCache(res);
  if (!isLocal(req)) return res.status(403).json({ error: 'This only works on the laptop running the server.' });
  res.json({ pin: PIN, remote: remoteUrl(), paired: everPaired, font: !!displayFontPath(REAL_DATA, ROOT), replay: !!REPLAY });
});
app.post('/api/display-font', express.raw({ type: () => true, limit: '10mb' }), (req, res) => {
  noCache(res);
  if (!isLocal(req)) return res.status(403).json({ error: 'This only works on the laptop running the server.' });
  try { saveDisplayFont(REAL_DATA, req.body); } catch (e) { return res.status(400).json({ error: e.message }); }
  for (const c of clients) send(c, { t: 'reload' });
  res.json({ ok: true });
});
app.delete('/api/display-font', (req, res) => {
  noCache(res);
  if (!isLocal(req)) return res.status(403).json({ error: 'This only works on the laptop running the server.' });
  removeDisplayFont(REAL_DATA);
  for (const c of clients) send(c, { t: 'reload' });
  res.json({ ok: true });
});

// Pairing: a phone with no token trades the host PIN for one. Rate limited by IP so the PIN can't be brute-forced.
const pairAttempts = new Map();
const hash = s => crypto.createHash('sha256').update(String(s)).digest();
app.post('/api/pair', (req, res) => {
  noCache(res);
  const ip = req.socket.remoteAddress;
  const now = Date.now();
  const rec = pairAttempts.get(ip) || { fails: 0, until: 0 };
  if (rec.until > now) return res.status(429).json({ error: 'Too many tries. Wait a minute.' });
  if (crypto.timingSafeEqual(hash(req.body?.pin), hash(PIN))) {
    pairAttempts.delete(ip);
    return res.json({ token: TOKEN });
  }
  rec.fails++;
  if (rec.fails >= 5) { rec.until = now + 60000; rec.fails = 0; }
  pairAttempts.set(ip, rec);
  res.status(401).json({ error: 'Wrong PIN.' });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8 * 1024 * 1024 });

// ---------- broadcast ----------
const clients = new Set();
const remotesConnected = () => [...clients].filter(c => c.role === 'remote' && c.authed).length;
function uiView() { return { ...ui, qr: !REPLAY && (ui.qrForced || remotesConnected() === 0), qrVersion, unread: false }; }
function extra() {
  return {
    lastAction: store.lastDescription(), canUndo: store.actions.length > 0, mapSpawns: map.spawns.length,
    stats: store.state.phase === 'recap' ? computeStats(store.actions) : null, host: HOST_NAME,
  };
}
function viewFor(c) {
  if (!c.authed) {
    // public projection: never the order. The last action and recap stats aren't secret.
    const v = tvView(store.state, store.meta);
    v.lastAction = store.lastDescription();
    if (store.state.phase === 'recap') v.stats = computeStats(store.actions);
    return v;
  }
  const v = remoteView(store.state, store.meta, extra());
  if (!c.wantOrder) delete v.order;
  return v;
}
function send(c, msg) { if (c.ws.readyState === 1) { try { c.ws.send(JSON.stringify(msg)); } catch {} } }
function broadcastState() {
  const stats = store.state.phase === 'recap' ? computeStats(store.actions) : null;
  for (const c of clients) {
    const view = viewFor(c);
    if (stats) view.stats = stats;
    send(c, { t: 'state', view, ui: uiView(), mapVersion });
  }
}
function broadcastEvents(events) {
  const stats = store.state.phase === 'recap' ? computeStats(store.actions) : null;
  for (const c of clients) {
    const view = viewFor(c);
    if (stats) view.stats = stats;
    send(c, { t: 'events', events, view, ui: uiView(), mapVersion });
  }
}
function broadcastUi() { for (const c of clients) send(c, { t: 'ui', ui: uiView() }); }

// ---------- actions ----------
function prepare(a) {
  const s = store.state;
  const ctx = { state: s, map, grid, rand };
  switch (a.type) {
    case 'addPlayer': return { type: 'addPlayer', name: a.name, spawn: pickSpawn(ctx) };
    case 'respawnStash': return { type: 'respawnStash', giftId: a.giftId, spawn: pickSpawn({ ...ctx, exclude: a.giftId }) };
    case 'startGame': return { type: 'startGame', seed: Math.floor(rand() * 2 ** 31) };
    case 'randomRaid': {
      const un = unopened(s);
      if (!un.length) throw new RuleError('There are no stash houses left.');
      return { type: 'targetRaid', giftId: un[Math.floor(rand() * un.length)].id, random: true };
    }
    case 'removePlayer': {
      const un = unopened(s);
      return { type: 'removePlayer', id: a.id, stashId: un.length ? un[Math.floor(rand() * un.length)].id : null };
    }
    default: {
      const { type, ...rest } = a;
      return { type, ...rest };
    }
  }
}

function dispatch(raw) {
  if (REPLAY) throw new RuleError('This is a replay. Controls are off (Space still skips).');
  if (raw.type === 'undo') {
    const prevDesc = store.lastDescription();
    const undone = store.undo();
    if (!undone) throw new RuleError('Nothing to undo.');
    // keep the blip on whoever is active now
    const s = store.state;
    if (!s.activePlayerId || s.phase === 'lobby') store.meta.blip = null;
    else if (store.meta.blip?.playerId !== s.activePlayerId) store.meta.blip = { playerId: s.activePlayerId, ...pickBlip({ state: s, map, grid, rand }) };
    ui.card = null;
    store.save();
    broadcastEvents([narrator.undone(s, prevDesc)]);
    saveFinishedGame();
    return;
  }
  if (raw.type === 'newGame') {
    store.newGame();
    narrator.attach(store.meta);
    Object.assign(ui, { phoneApp: null, card: null });
    broadcastEvents([{ type: 'newGame' }]);
    return;
  }
  commit(prepare(raw));
}

/** Apply a prepared action (random bits already chosen) and broadcast. Replay feeds saved actions straight in. */
function commit(action) {
  const prev = store.state;
  const events = store.dispatch(action);
  narrator.decorate(events, prev, store.state, { map, grid });
  // the phone slides away when a raid or steal starts; detail cards close
  if (events.some(e => ['raidStart', 'stolen', 'phase'].includes(e.type))) { ui.phoneApp = null; ui.card = null; }
  store.save();
  if (events.length) broadcastEvents(events); else broadcastState();
  saveFinishedGame();
}

/** Once a game reaches the recap, keep a copy in data/games/<start time>/ (re-written on later edits). */
function saveFinishedGame() {
  if (REPLAY || store.state.phase !== 'recap') return;
  archiveGame({ dataDir: DATA, root: ROOT, actions: store.actions, meta: { chat: store.meta.chat } });
}

/** "Kick other remotes / change PIN": new token and PIN, every other authed remote goes back to the PIN screen. */
function rotateToken(caller) {
  TOKEN = crypto.randomBytes(4).toString('hex');
  fs.writeFileSync(TOKEN_FILE, TOKEN);
  PIN = String(crypto.randomInt(0, 10000)).padStart(4, '0');
  fs.writeFileSync(PIN_FILE, PIN);
  for (const x of clients) {
    if (x === caller || x.role !== 'remote' || !x.authed) continue;
    x.authed = false;
    send(x, { t: 'welcome', role: 'remote', authed: false, needsToken: true });
  }
  send(caller, { t: 'rotated', token: TOKEN, pin: PIN });
}

function handle(c, msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.t === 'hello') {
    c.role = msg.role === 'remote' ? 'remote' : 'tv';
    c.authed = msg.token === TOKEN;
    if (c.authed && c.role === 'remote') markPaired();
    c.wantOrder = false;
    send(c, { t: 'welcome', role: c.role, authed: c.authed, needsToken: c.role === 'remote' && !c.authed });
    send(c, { t: 'state', view: viewFor(c), ui: uiView(), mapVersion });
    broadcastUi();
    return;
  }
  if (msg.t === 'ping') return send(c, { t: 'pong' });
  if (!c.authed) {
    if (msg.id) send(c, { t: 'ack', id: msg.id, ok: false, error: 'This screen is view-only. Scan the QR on the TV to get the remote.' });
    return;
  }
  try {
    switch (msg.t) {
      case 'act':
        if (!msg.action || typeof msg.action.type !== 'string') throw new RuleError('Unknown action.');
        if (msg.action.type === 'rotateToken') rotateToken(c); else dispatch(msg.action);
        send(c, { t: 'ack', id: msg.id, ok: true });
        break;
      case 'ui': {
        const p = msg.patch || {};
        if ('phoneApp' in p) ui.phoneApp = p.phoneApp || null;
        if ('card' in p) ui.card = p.card || null;
        if ('qrForced' in p) ui.qrForced = !!p.qrForced;
        if ('editor' in p) {
          if (p.editor && !['lobby', 'recap'].includes(store.state.phase)) throw new RuleError('The map editor only opens in the lobby or after the game.');
          ui.editor = !!p.editor;
        }
        broadcastUi();
        send(c, { t: 'ack', id: msg.id, ok: true });
        break;
      }
      case 'order':
        c.wantOrder = !!msg.on;
        send(c, { t: 'state', view: viewFor(c), ui: uiView(), mapVersion });
        break;
      case 'skip':
        for (const x of clients) send(x, { t: 'skip' });
        break;
      case 'map': {
        if (!['lobby', 'recap'].includes(store.state.phase)) throw new RuleError('The map can\u2019t change mid-game.');
        if (!msg.map || typeof msg.map !== 'object' || Array.isArray(msg.map)) throw new RuleError('That map didn\u2019t come through. Try again.');
        map = normalizeMap({ ...map, ...msg.map, world: map.world });
        saveMap(MAP_FILE, map);
        grid = new Grid(raster, map.terrain, map.turf);
        mapVersion = Date.now();
        for (const x of clients) send(x, { t: 'map', mapVersion, from: msg.from || null });
        send(c, { t: 'ack', id: msg.id, ok: true });
        break;
      }
      default:
        throw new RuleError('Unknown message.');
    }
  } catch (e) {
    const plain = e instanceof RuleError ? e.message : 'Something went wrong. Try again.';
    if (!(e instanceof RuleError)) console.error('[ws] error handling', msg?.t, e);
    send(c, { t: 'ack', id: msg.id, ok: false, error: plain });
  }
}

wss.on('connection', (ws) => {
  const c = { ws, role: 'tv', authed: false };
  clients.add(c);
  ws.on('message', (data) => {
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    try { handle(c, msg); } catch (e) { console.error('[ws] handler crashed', e); }
  });
  ws.on('close', () => { clients.delete(c); broadcastUi(); });
  ws.on('error', () => {});
});

// lobby trash talk + "deciding slow" nudges
setInterval(() => {
  try {
    const r = narrator.tick(store.state);
    if (!r) return;
    store.save();
    if (r.chat) broadcastState();
    if (r.event) broadcastEvents([r.event]);
  } catch (e) { console.error('[tick]', e); }
}, 3000).unref();

// ---------- replay ----------
// Paced roughly like a real game; the TV's moment queue never cuts a moment off, so it can't get ahead.
const PAUSE = { addPlayer: 400, startGame: 3000, targetRaid: 5000, reveal: 7000, steal: 6000, finalSwap: 6000, keepGift: 6000, cancelRaid: 1500, removePlayer: 1500 };
async function runReplay() {
  const sleep = ms => new Promise(r => setTimeout(r, ms / REPLAY.speed));
  console.log(`[replay] ${REPLAY.actions.length} actions from ${REPLAY.file}; waiting for a TV`);
  while (![...clients].some(c => c.role === 'tv')) await sleep(500);
  await sleep(2500);
  for (const a of REPLAY.actions) {
    await sleep(PAUSE[a.type] ?? 200);
    try { commit(a); } catch (e) { console.warn('[replay] skipped', a.type, e.message); }
  }
  console.log('[replay] done');
}
if (REPLAY) runReplay();

process.on('uncaughtException', e => console.error('[uncaught]', e));
process.on('unhandledRejection', e => console.error('[unhandled]', e));

server.listen(PORT, '0.0.0.0', () => {
  const line = '-'.repeat(60);
  console.log(`${line}\n  GGA6 host app is running\n`);
  if (REPLAY) console.log(`  REPLAY of ${REPLAY.file} (x${REPLAY.speed}). Open http://localhost:${PORT}/tv\n`);
  console.log(`  TV (this laptop):  http://localhost:${PORT}/tv?host=1`);
  console.log(`  TV (view only):    http://${LAN}:${PORT}/tv`);
  console.log(`  Remote (phone):    ${lanUrl()}?t=${TOKEN}`);
  if (PUBLIC_URL) console.log(`  Remote (public):   ${remoteUrlWithToken()}`);
  console.log(`  Host PIN:          ${PIN}`);
  console.log(`  Gallery:           http://localhost:${PORT}/gallery`);
  console.log(`  Display font:      ${displayFontPath(REAL_DATA, ROOT) ? 'added' : 'not added (optional, see the setup screen)'}`);
  console.log(`\n  Game: ${store.state.phase}, ${store.state.players.length} players, ${store.actions.length} actions\n${line}`);
});

export { server };
