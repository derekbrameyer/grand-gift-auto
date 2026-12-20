import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, initialState, GANGS } from './engine.js';
import { buildRecap, recapText } from './recap.js';

function fullGame() {
  const acts = [];
  let s = initialState();
  const run = a => { const r = apply(s, a); s = r.state; acts.push(a); return r; };
  ['Jen', 'Mike', 'Tyler'].forEach((name, i) => run({ type: 'addPlayer', name, spawn: { x: i, y: 0, gang: GANGS[i] }, at: Date.UTC(2026, 11, 19, 2, i) }));
  run({ type: 'startGame', seed: 7, at: Date.UTC(2026, 11, 19, 2, 5) });
  const labels = ['a new iPod', 'socks', 'a waffle maker'];
  let k = 0;
  while (s.phase === 'raids') {
    const g = s.gifts.find(x => !x.opened);
    run({ type: 'targetRaid', giftId: g.id });
    run({ type: 'reveal', label: labels[k++] });
    if (k === 2) { const target = s.gifts.find(x => x.opened && x.holderId !== s.activePlayerId); run({ type: 'steal', giftId: target.id }); }
  }
  run({ type: 'keepGift' });
  return { acts, s };
}

test('recap: holdings capitalised, stats, play-by-play, text', () => {
  const { acts, s } = fullGame();
  assert.equal(s.phase, 'recap');
  const r = buildRecap(acts);
  assert.equal(r.holdings.length, 3);
  assert.ok(r.holdings.every(h => h.gift && h.gift[0] === h.gift[0].toUpperCase()));
  assert.equal(r.totals.steals, 1);
  assert.ok(r.timeline.some(t => t.kind === 'steal' && / stole a new iPod from | stole socks from /.test(t.text)));
  assert.ok(r.timeline.some(t => t.kind === 'kept'));
  const short = recapText(r), full = recapText(r, { full: true });
  assert.match(short, /WHO GOT WHAT/);
  assert.match(short, /Naughtiest Player: /);
  assert.ok(!/PLAY-BY-PLAY/.test(short));
  assert.match(full, /PLAY-BY-PLAY/);
});
