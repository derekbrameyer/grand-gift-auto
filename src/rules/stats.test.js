import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, initialState, GANGS } from './engine.js';
import { computeStats } from './stats.js';

function play(n, script) {
  const acts = [];
  for (let i = 0; i < n; i++) acts.push({ type: 'addPlayer', name: `P${i + 1}`, spawn: { x: i, y: 0, gang: GANGS[i % 5] } });
  acts.push({ type: 'startGame', seed: 1 });
  let s = initialState();
  for (const a of acts) s = apply(s, a).state;
  acts.push({ type: 'reorder', order: s.players.map(p => p.id) });
  s = apply(s, acts.at(-1)).state;
  // reorder doesn't change the active player; force P1 by replaying a fresh start is overkill: use the order's first
  const ctx = {
    get s() { return s; },
    id: name => s.players.find(p => p.name === name).id,
    held: name => s.gifts.find(g => g.opened && g.holderId === ctx.id(name)).id,
    raid(label) { const g = s.gifts.find(x => !x.opened).id; ctx.do({ type: 'targetRaid', giftId: g }); ctx.do({ type: 'reveal', label }); },
    steal(from) { ctx.do({ type: 'steal', giftId: ctx.held(from) }); },
    do(a) { s = apply(s, a).state; acts.push(a); },
  };
  script(ctx);
  return { acts, s };
}

test('stats: naughtiest, most robbed, hottest, chain, last gang', () => {
  const { acts, s } = play(5, c => {
    const first = c.s.activePlayerId;
    const name = id => c.s.players.find(p => p.id === id).name;
    const a = name(first);
    c.raid('Ninja air fryer, 6 quart');
    const b = name(c.s.activePlayerId);
    c.steal(a); // b robs a
    c.raid('Mug'); // a raids
    const d = name(c.s.activePlayerId);
    c.steal(b); // d robs b
    c.steal(a); // b robs a (mug)
    c.raid('Hat'); // a raids
  });
  const st = computeStats(acts);
  const byKey = Object.fromEntries(st.map(x => [x.key, x]));
  assert.equal(st.map(x => x.key).join(), 'naughtiest,robbed,hottest,chain,lastGang');
  assert.match(byKey.hottest.value, /^Ninja air fryer, stolen 2 times$/);
  assert.match(byKey.chain.value, /^2 in a row, turn 3$/);
  assert.equal(byKey.robbed.n, 2);
  assert.ok(s.phase === 'raids');
});

test('stats: ties list both names; no steals', () => {
  const none = computeStats([{ type: 'addPlayer', name: 'A', spawn: { x: 0, y: 0, gang: 'RAIN-DEER' } }]);
  assert.equal(none[0].value, 'Nobody. Suspiciously polite.');
  const { acts } = play(4, c => {
    c.raid('one'); // p1
    c.raid('two'); // p2
    const name = id => c.s.players.find(p => p.id === id).name;
    const p3 = name(c.s.activePlayerId);
    const victims = c.s.gifts.filter(g => g.opened).map(g => name(g.holderId));
    c.steal(victims[0]); // p3 robs p1
    c.raid('three'); // p1 raids -> p4
    c.steal(p3); // p4 robs p3
    c.raid('four');
  });
  const st = computeStats(acts);
  assert.match(st[0].value, / & .*, 1 steal$/);
});
