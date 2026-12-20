import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from './store.js';
import { tvView, remoteView } from './views.js';
import { GANGS } from '../src/rules/engine.js';

const quiet = { log() {}, warn() {} };
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gga6-')), 'game.json');

function game(store, n = 5) {
  for (let i = 0; i < n; i++) store.dispatch({ type: 'addPlayer', name: `P${i}`, spawn: { x: i, y: i, gang: GANGS[i % 5] } });
  store.dispatch({ type: 'startGame', seed: 9 });
}

test('store saves, reloads by replay, and undoes', () => {
  const file = tmp();
  const a = new Store(file, { log: quiet });
  game(a);
  const g = a.state.gifts[0].id;
  a.dispatch({ type: 'targetRaid', giftId: g });
  a.dispatch({ type: 'reveal', label: 'mug' });
  const b = new Store(file, { log: quiet });
  assert.deepEqual(b.state, a.state);
  assert.equal(b.lastDescription(), 'Reveal \u201cmug\u201d');
  b.undo();
  assert.equal(b.state.pending.giftId, g);
  const c = new Store(file, { log: quiet });
  assert.deepEqual(c.state, b.state);
});

test('store survives a corrupt file', () => {
  const file = tmp();
  fs.writeFileSync(file, '{nope');
  const s = new Store(file, { log: quiet });
  assert.equal(s.state.phase, 'lobby');
});

test('new game archives and keeps options', () => {
  const file = tmp();
  const s = new Store(file, { log: quiet });
  s.dispatch({ type: 'setOption', key: 'lockAfterSteals', value: 2 });
  game(s);
  s.newGame();
  assert.equal(s.state.phase, 'lobby');
  assert.equal(s.state.players.length, 0);
  assert.equal(s.state.settings.lockAfterSteals, 2);
  assert.ok(fs.readdirSync(path.join(path.dirname(file), 'backups')).some(f => f.includes('archived')));
});

test('tvView never contains the order or names anyone upcoming', () => {
  const s = new Store(tmp(), { log: quiet });
  game(s, 8);
  const v = tvView(s.state, {});
  const json = JSON.stringify(v);
  assert.ok(!('order' in v));
  assert.ok(!json.includes('"order"'));
  assert.ok(!json.includes('turnPlayerId'));
  assert.equal(v.active.id, s.state.order[0]);
  const r = remoteView(s.state, {});
  assert.equal(r.order.length, 8);
});
