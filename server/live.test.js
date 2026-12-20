// End-to-end over real sockets: secrecy of the order, view-only TV, a 25-player game to the recap
// with a server kill + restart in the middle (state must survive), and undo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import QRCode from 'qrcode';
import { lanAddress } from './lan.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 3900 + Math.floor(Math.random() * 90);
const TOKEN = 'testtoken42';
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'gga6-'));
const BASE = `http://127.0.0.1:${PORT}`;

function startServer(extraEnv = {}) {
  const p = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, TOKEN, ...extraEnv }, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '';
  p.stderr.on('data', d => { err += d; });
  p.errText = () => err;
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('server did not start: ' + err)), 10000);
    p.stdout.on('data', d => { if (String(d).includes('Remote')) { clearTimeout(t); resolve(p); } });
    p.on('exit', code => { clearTimeout(t); reject(new Error(`server exited ${code}: ${err}`)); });
  });
}
const stop = p => new Promise(r => { p.removeAllListeners('exit'); p.once('exit', r); p.kill('SIGKILL'); });

function client(role, token = '') {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const c = { ws, msgs: [], last: null, seq: 0 };
  ws.on('message', d => { const m = JSON.parse(d); c.msgs.push(m); if (m.view) c.last = m.view; });
  c.ready = new Promise(r => ws.on('open', () => { ws.send(JSON.stringify({ t: 'hello', role, token })); r(); }));
  c.send = (m) => ws.send(JSON.stringify(m));
  c.req = (m) => new Promise((resolve) => {
    const id = ++c.seq;
    const on = d => { const x = JSON.parse(d); if (x.t === 'ack' && x.id === id) { ws.off('message', on); resolve(x); } };
    ws.on('message', on);
    c.send({ ...m, id });
  });
  c.act = (action) => c.req({ t: 'act', action });
  c.close = () => ws.close();
  return c;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const state = async () => (await fetch(BASE + '/api/state')).json();

test('live server: secrecy, view-only TV, 25-player game with restart, undo', { timeout: 120000 }, async () => {
  let srv = await startServer();
  try {
    const tv = client('tv');
    let remote = client('remote', TOKEN);
    await Promise.all([tv.ready, remote.ready]);
    await sleep(200);

    // a plain /tv is view-only
    const refused = await tv.act({ type: 'addPlayer', name: 'Hacker' });
    assert.equal(refused.ok, false);
    assert.match(refused.error, /view-only/i);

    // 25 players
    const names = Array.from({ length: 25 }, (_, i) => `Player ${i + 1}`);
    for (const n of names) assert.equal((await remote.act({ type: 'addPlayer', name: n })).ok, true);
    assert.equal((await remote.act({ type: 'startGame' })).ok, true);

    // the remote only gets the order inside the Turn Order app
    await sleep(100);
    assert.equal(remote.last.order, undefined, 'order must not be sent until asked');
    remote.send({ t: 'order', on: true });
    await sleep(200);
    assert.equal(remote.last.order.length, 25);
    // ...and the TV and /api/state never see it
    assert.equal(JSON.stringify(tv.msgs).includes('"order"'), false, 'TV socket must never receive the order');
    assert.equal('order' in (await state()), false);
    remote.send({ t: 'order', on: false });

    // play: mostly raids, a steal now and then, restart the server halfway
    let rounds = 0, restarted = false, steals = 0;
    while (rounds++ < 400) {
      const s = await state();
      if (s.phase === 'recap') break;
      if (s.phase === 'finalSwap') { assert.equal((await remote.act({ type: 'keepGift' })).ok, true); continue; }
      const opened = s.gifts.filter(g => g.opened).length;
      if (!restarted && opened >= 12) {
        // kill -9 mid-game, restart, reconnect: nothing lost
        const before = s;
        tv.close(); remote.close();
        await stop(srv);
        srv = await startServer();
        remote = client('remote', TOKEN);
        await remote.ready; await sleep(150);
        const after = await state();
        assert.equal(after.turn, before.turn);
        assert.equal(after.active?.id, before.active?.id);
        assert.deepEqual(after.gifts.map(g => [g.id, g.holderId, g.steals]), before.gifts.map(g => [g.id, g.holderId, g.steals]));
        restarted = true;
        continue;
      }
      const stealable = s.gifts.filter(g => g.opened && !g.block);
      if (stealable.length && rounds % 4 === 0) {
        const r = await remote.act({ type: 'steal', giftId: stealable[0].id });
        assert.equal(r.ok, true, r.error); steals++;
        continue;
      }
      assert.equal((await remote.act({ type: 'randomRaid' })).ok, true);
      const r = await remote.act({ type: 'reveal', label: `Gift ${opened + 1}` });
      assert.equal(r.ok, true, r.error);
    }
    assert.ok(restarted, 'the restart happened');
    assert.ok(steals > 0, 'some steals happened');
    const end = await state();
    assert.equal(end.phase, 'recap');
    const holders = end.gifts.map(g => g.holderId);
    assert.equal(new Set(holders).size, 25, 'everyone ends with exactly one gift');
    assert.ok(end.players.every(p => p.hasGift));

    // the finished game is saved for later: replayable log + text and visual recaps
    const games = fs.readdirSync(path.join(DATA, 'games'));
    assert.equal(games.length, 1);
    const dir = path.join(DATA, 'games', games[0]);
    for (const f of ['game.json', 'recap.txt', 'recap.html', 'recap.json']) assert.ok(fs.existsSync(path.join(dir, f)), f);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'game.json'), 'utf8'));
    assert.ok(saved.actions.length > 50);
    const txt = await (await fetch(`${BASE}/api/recap`)).text();
    assert.match(txt, /WHO GOT WHAT/);
    assert.equal(txt.split('\n').filter(l => /^Player \d+: Gift \d+/.test(l)).length, 25);
    assert.match(await (await fetch(`${BASE}/recap`)).text(), /WHO CONTROLS YULETIDA/);

    // undo from the recap goes back one step
    assert.equal((await remote.act({ type: 'undo' })).ok, true);
    assert.notEqual((await state()).phase, 'recap');
    remote.close();
  } finally {
    await stop(srv);
    fs.rmSync(DATA, { recursive: true, force: true });
  }
});

test('PIN-gated pairing: QR has no token, rate limiting, rotation', { timeout: 30000 }, async () => {
  const port2 = PORT + 1;
  const base2 = `http://127.0.0.1:${port2}`;
  const data2 = fs.mkdtempSync(path.join(os.tmpdir(), 'gga6-'));
  const token2 = 'pintesttoken';
  const pin = '4821';
  const p = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT, env: { ...process.env, PORT: String(port2), DATA_DIR: data2, TOKEN: token2, HOST_PIN: pin }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let err = '';
  p.stderr.on('data', d => { err += d; });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('server did not start: ' + err)), 10000);
    p.stdout.on('data', d => { if (String(d).includes('Remote')) { clearTimeout(t); resolve(); } });
    p.on('exit', code => { clearTimeout(t); reject(new Error(`server exited ${code}: ${err}`)); });
  });
  try {
    // the QR encodes the bare /remote URL, never the token
    const svg = await (await fetch(`${base2}/api/qr.svg`)).text();
    const expected = await QRCode.toString(`http://${lanAddress()}:${port2}/remote`, { type: 'svg', margin: 1, color: { dark: '#10131c', light: '#ffffff' } });
    assert.equal(svg, expected);
    assert.ok(!svg.includes(token2));

    // wrong PIN -> 401, five times, then the sixth try (even with the right PIN) -> 429
    for (let i = 0; i < 5; i++) {
      const r = await fetch(`${base2}/api/pair`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pin: '0000' }) });
      assert.equal(r.status, 401);
      assert.match((await r.json()).error, /wrong pin/i);
    }
    const locked = await fetch(`${base2}/api/pair`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pin }) });
    assert.equal(locked.status, 429);
    assert.match((await locked.json()).error, /too many/i);

    // the token is never in /api/state
    assert.equal(JSON.stringify(await (await fetch(`${base2}/api/state`)).json()).includes(token2), false);

    // a WS hello with no token is unauthed and actions are refused
    const unauthed = client2(port2, '');
    await unauthed.ready;
    await sleep(150);
    assert.equal(unauthed.msgs.find(m => m.t === 'welcome')?.authed, false);
    const refused = await unauthed.act({ type: 'addPlayer', name: 'x' });
    assert.equal(refused.ok, false);
    unauthed.close();
  } finally {
    p.kill('SIGKILL');
    await new Promise(r => p.once('exit', r));
  }

  // a fresh server with a reset lockout: the right PIN returns a token that authenticates
  const p2 = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT, env: { ...process.env, PORT: String(port2), DATA_DIR: data2, TOKEN: token2, HOST_PIN: pin }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('server did not restart')), 10000);
    p2.stdout.on('data', d => { if (String(d).includes('Remote')) { clearTimeout(t); resolve(); } });
    p2.on('exit', code => { clearTimeout(t); reject(new Error(`server exited ${code}`)); });
  });
  try {
    const paired = await fetch(`${base2}/api/pair`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pin }) });
    assert.equal(paired.status, 200);
    const { token: pairedToken } = await paired.json();
    assert.ok(pairedToken);
    const authed = client2(port2, pairedToken);
    await authed.ready;
    await sleep(150);
    assert.equal(authed.msgs.find(m => m.t === 'welcome')?.authed, true);

    // rotating the token kicks other remotes; their old token no longer authenticates
    const other = client2(port2, pairedToken);
    await other.ready;
    await sleep(150);
    assert.equal(other.msgs.find(m => m.t === 'welcome')?.authed, true);
    const rot = await authed.act({ type: 'rotateToken' });
    assert.equal(rot.ok, true);
    await sleep(200);
    assert.equal(other.msgs.filter(m => m.t === 'welcome').at(-1)?.authed, false);
    const reconnectOld = client2(port2, pairedToken);
    await reconnectOld.ready;
    await sleep(150);
    assert.equal(reconnectOld.msgs.find(m => m.t === 'welcome')?.authed, false);
    authed.close(); other.close(); reconnectOld.close();
  } finally {
    p2.kill('SIGKILL');
    await new Promise(r => p2.once('exit', r));
    fs.rmSync(data2, { recursive: true, force: true });
  }
});

test('PUBLIC_URL tunnel link, and loopback-only endpoints reject tunnel-forwarded requests', { timeout: 30000 }, async () => {
  const port3 = PORT + 2;
  const base3 = `http://127.0.0.1:${port3}`;
  const data3 = fs.mkdtempSync(path.join(os.tmpdir(), 'gga6-'));
  const token3 = 'tunneltesttoken';
  const publicUrl = 'https://abc123.trycloudflare.com';
  const p = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT, env: { ...process.env, PORT: String(port3), DATA_DIR: data3, TOKEN: token3, PUBLIC_URL: publicUrl + '/' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  p.stdout.on('data', d => { out += d; });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('server did not start')), 10000);
    p.stdout.on('data', d => { if (String(d).includes('Remote')) { clearTimeout(t); resolve(); } });
    p.on('exit', code => { clearTimeout(t); reject(new Error(`server exited ${code}`)); });
  });
  try {
    // /api/host-token's remote starts with the (trailing-slash-trimmed) public URL
    const hostToken = await (await fetch(`${base3}/api/host-token`)).json();
    assert.ok(hostToken.remote.startsWith(`${publicUrl}/remote?t=`));

    // the QR target is the public URL's /remote, with no token
    const svg = await (await fetch(`${base3}/api/qr.svg`)).text();
    const expected = await QRCode.toString(`${publicUrl}/remote`, { type: 'svg', margin: 1, color: { dark: '#10131c', light: '#ffffff' } });
    assert.equal(svg, expected);

    // both the LAN and public links are printed in the banner
    assert.match(out, /Remote \(phone\):\s+http:\/\//);
    assert.match(out, new RegExp(`Remote \\(public\\):\\s+${publicUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));

    // a request with tunnel-forwarding headers is never treated as local, even from 127.0.0.1
    const spoofed = await fetch(`${base3}/api/host-token`, { headers: { 'X-Forwarded-For': '1.2.3.4' } });
    assert.equal(spoofed.status, 403);
    const spoofed2 = await fetch(`${base3}/api/host-token`, { headers: { 'CF-Connecting-IP': '1.2.3.4' } });
    assert.equal(spoofed2.status, 403);

    // /api/public-url is loopback-only and rejects tunnel-forwarded requests the same way
    const spoofedSet = await fetch(`${base3}/api/public-url`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Forwarded-For': '1.2.3.4' }, body: JSON.stringify({ url: 'https://evil.example' }) });
    assert.equal(spoofedSet.status, 403);

    // setting a new public URL from the laptop updates the QR
    const newUrl = 'https://xyz999.trycloudflare.com';
    const set = await fetch(`${base3}/api/public-url`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: newUrl }) });
    assert.equal(set.status, 200);
    const svg2 = await (await fetch(`${base3}/api/qr.svg`)).text();
    const expected2 = await QRCode.toString(`${newUrl}/remote`, { type: 'svg', margin: 1, color: { dark: '#10131c', light: '#ffffff' } });
    assert.equal(svg2, expected2);
  } finally {
    p.kill('SIGKILL');
    await new Promise(r => p.once('exit', r));
    fs.rmSync(data3, { recursive: true, force: true });
  }
});

function client2(port, token) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const c = { ws, msgs: [], seq: 0 };
  ws.on('message', d => { c.msgs.push(JSON.parse(d)); });
  c.ready = new Promise(r => ws.on('open', () => { ws.send(JSON.stringify({ t: 'hello', role: 'remote', token })); r(); }));
  c.req = (m) => new Promise((resolve) => {
    const id = ++c.seq;
    const on = d => { const x = JSON.parse(d); if (x.t === 'ack' && x.id === id) { ws.off('message', on); resolve(x); } };
    ws.on('message', on);
    ws.send(JSON.stringify({ ...m, id }));
  });
  c.act = (action) => c.req({ t: 'act', action });
  c.close = () => ws.close();
  return c;
}
