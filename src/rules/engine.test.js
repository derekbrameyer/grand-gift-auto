import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, initialState, replay, rng, GANGS, giftHeldBy, stealBlock, RuleError } from './engine.js';

const spawn = (i, gang) => ({ x: 100 + i * 10, y: 100, gang: gang ?? GANGS[i % 5], spotId: null, name: `Spot ${i}` });

/** Build a state by applying actions; returns { state, events (of the last action) }. */
function run(actions, base = initialState()) {
  let s = base, events = [];
  for (const a of actions) ({ state: s, events } = apply(s, a));
  return { state: s, events };
}
function lobby(n, opts = {}) {
  const acts = [];
  for (let i = 0; i < n; i++) acts.push({ type: 'addPlayer', name: `P${i + 1}`, spawn: spawn(i, opts.gangs?.[i]) });
  for (const [key, value] of Object.entries(opts.settings || {})) acts.push({ type: 'setOption', key, value });
  return run(acts).state;
}
/** Start with a fixed order: P1, P2, ... (reorder after start). */
function started(n, opts) {
  let s = lobby(n, opts);
  s = apply(s, { type: 'startGame', seed: 42 }).state;
  s = apply(s, { type: 'reorder', order: s.players.map(p => p.id) }).state;
  s.turnPlayerId = s.activePlayerId = s.order[0];
  return s;
}
const pid = (s, name) => s.players.find(p => p.name === name).id;
const firstUnopened = s => s.gifts.find(g => !g.opened).id;
const raid = (s, label = 'thing', giftId = firstUnopened(s)) => {
  s = apply(s, { type: 'targetRaid', giftId }).state;
  return apply(s, { type: 'reveal', label });
};
const held = (s, name) => giftHeldBy(s, pid(s, name));
const throwsMsg = (fn, msg) => assert.throws(fn, e => e instanceof RuleError && (msg instanceof RegExp ? msg.test(e.message) : e.message === msg));

test('start requires 2 players', () => {
  throwsMsg(() => apply(lobby(1), { type: 'startGame', seed: 1 }), 'Add at least 2 people first.');
  const s = apply(lobby(3), { type: 'startGame', seed: 1 }).state;
  assert.equal(s.phase, 'raids');
  assert.equal(s.turn, 1);
  assert.equal(s.order.length, 3);
});

test('start is deterministic per seed', () => {
  const a = apply(lobby(10), { type: 'startGame', seed: 7 }).state.order;
  const b = apply(lobby(10), { type: 'startGame', seed: 7 }).state.order;
  assert.deepEqual(a, b);
});

test('steal your own gift', () => {
  let s = started(3);
  s = raid(s, 'mug').state; // P1 opens; P2 up
  s = raid(s, 'socks').state; // P2 opens; P3 up
  s = apply(s, { type: 'steal', giftId: held(s, 'P1').id }).state; // P3 steals mug from P1 -> P1 active
  throwsMsg(() => apply(s, { type: 'steal', giftId: held(s, 'P1')?.id ?? 'x' }), /./);
  // P1 is active and holds nothing; P3 holds mug. P1 stealing socks is fine; stealing own (none) n/a.
  // Direct own-gift case: make P3 active holding nothing is impossible, so check via stealBlock
  const g = held(s, 'P3');
  assert.equal(stealBlock({ ...s, activePlayerId: pid(s, 'P3') }, g), 'That\u2019s already yours.');
  throwsMsg(() => apply({ ...s, activePlayerId: pid(s, 'P3') }, { type: 'steal', giftId: g.id }), /already/);
});

test('steal a frozen gift, including by the original owner in the chain', () => {
  let s = started(4);
  s = raid(s, 'mug').state; // P1
  s = raid(s, 'socks').state; // P2
  const mug = held(s, 'P1').id;
  s = apply(s, { type: 'steal', giftId: mug }).state; // P3 takes mug from P1, P1 active
  throwsMsg(() => apply(s, { type: 'steal', giftId: mug }), 'That gift was just stolen. It\u2019s safe until the next turn.');
  s = apply(s, { type: 'steal', giftId: held(s, 'P2').id }).state; // P1 takes socks from P2, P2 active
  throwsMsg(() => apply(s, { type: 'steal', giftId: mug }), /just stolen/);
  throwsMsg(() => apply(s, { type: 'steal', giftId: held(s, 'P1').id }), /just stolen/);
});

test('steal a locked gift; 3rd steal across turns locks it', () => {
  let s = started(6);
  s = raid(s, 'mug').state; // P1 mug
  const mug = held(s, 'P1').id;
  s = apply(s, { type: 'steal', giftId: mug }).state; // P2 takes, P1 active (turn 2)
  s = raid(s, 'a').state; // P1 raids, turn 3 -> P3
  s = apply(s, { type: 'steal', giftId: mug }).state; // P3 takes from P2 (2)
  s = raid(s, 'b').state; // P2 raids, turn 4 -> P4
  const r = apply(s, { type: 'steal', giftId: mug }); // P4 takes from P3 (3)
  const ev = r.events.find(e => e.type === 'stolen');
  assert.equal(ev.steals, 3);
  assert.equal(ev.locked, true);
  s = r.state;
  s = raid(s, 'c').state; // P3 raids; next is P5
  throwsMsg(() => apply(s, { type: 'steal', giftId: mug }), 'That gift is locked. It\u2019s been stolen 3 times.');
});

test('chain: A<-B<-C<-D then D raids: turn ends, frozen clears, next free player', () => {
  let s = started(7);
  // P1..P3 open gifts (turns 1-3). Order is P1..P7.
  s = raid(s, 'g1').state; s = raid(s, 'g2').state; s = raid(s, 'g3').state;
  // Now P4's turn. Chain: P4 steals from P3, P3 from P2, P2 from P1, P1 raids.
  assert.equal(s.activePlayerId, pid(s, 'P4'));
  const turn = s.turn;
  s = apply(s, { type: 'steal', giftId: held(s, 'P3').id }).state;
  s = apply(s, { type: 'steal', giftId: held(s, 'P2').id }).state;
  s = apply(s, { type: 'steal', giftId: held(s, 'P1').id }).state;
  assert.equal(s.activePlayerId, pid(s, 'P1'));
  assert.equal(s.frozenGiftIds.length, 3);
  const r = apply(s, { type: 'targetRaid', giftId: firstUnopened(s) });
  const { state, events } = apply(r.state, { type: 'reveal', label: 'new' });
  assert.equal(state.turn, turn + 1);
  assert.deepEqual(state.frozenGiftIds, []);
  assert.equal(state.activePlayerId, pid(state, 'P5'));
  assert.equal(events.at(-1).type, 'turnStart');
});

test('after a raid, a previously frozen gift can be stolen again', () => {
  let s = started(5);
  s = raid(s, 'mug').state; s = raid(s, 'socks').state;
  const mug = held(s, 'P1').id;
  s = apply(s, { type: 'steal', giftId: mug }).state; // P3 takes mug, P1 active
  s = raid(s, 'x').state; // P1 raids; turn -> P4
  assert.doesNotThrow(() => apply(s, { type: 'steal', giftId: mug }));
});

test('raiding the last stash house of a gang emits secured then wipedOut', () => {
  let s = started(3, { gangs: ['MALL SANTAS', 'RAIN-DEER', 'RAIN-DEER'] });
  const santa = s.gifts.find(g => g.gang === 'MALL SANTAS').id;
  const { state, events } = raid(s, 'hat', santa);
  assert.deepEqual(events.slice(0, 2).map(e => e.type), ['secured', 'wipedOut']);
  assert.equal(events[1].gang, 'MALL SANTAS');
  assert.deepEqual(state.wipedOut, ['MALL SANTAS']);
});

test('last stash house goes to finalSwap, or recap when finalSwap=false', () => {
  let s = started(2);
  s = raid(s, 'a').state;
  let r = raid(s, 'b');
  assert.equal(r.state.phase, 'finalSwap');
  assert.equal(r.state.firstPickerId, r.state.order[0]);
  assert.ok(r.events.some(e => e.type === 'turnStart' && e.final));
  s = started(2, { settings: { finalSwap: false } });
  s = raid(s, 'a').state;
  r = raid(s, 'b');
  assert.equal(r.state.phase, 'recap');
});

test('first player removed before the end skips the final swap', () => {
  let s = started(3);
  s = raid(s, 'a').state; // P1 holds a
  s = apply(s, { type: 'removePlayer', id: pid(s, 'P1') }).state; // leaves with it
  s = raid(s, 'b').state;
  const r = raid(s, 'c');
  assert.equal(r.state.phase, 'recap');
});

test('final swap cannot take a locked gift; can give a locked gift (defaults)', () => {
  let s = started(5);
  s = raid(s, 'mug').state; // P1
  const mug = held(s, 'P1').id;
  s = apply(s, { type: 'steal', giftId: mug }).state; // P2, P1 active
  s = raid(s, 'a').state; // P1 -> P3
  s = apply(s, { type: 'steal', giftId: mug }).state; // P3 (2), P2 active
  s = raid(s, 'b').state; // P2 -> P4
  s = apply(s, { type: 'steal', giftId: mug }).state; // P4 (3) locked, P3 active
  s = raid(s, 'c').state; // P3 -> P5
  s = raid(s, 'd').state; // P5 last -> finalSwap
  assert.equal(s.phase, 'finalSwap');
  throwsMsg(() => apply(s, { type: 'finalSwap', giftId: mug }), /locked/);
  // give a locked gift: make P1 hold the locked mug by swapping holders directly
  const t = structuredClone(s);
  const p1gift = t.gifts.find(g => g.holderId === t.firstPickerId);
  const m = t.gifts.find(g => g.id === mug);
  [p1gift.holderId, m.holderId] = [m.holderId, p1gift.holderId];
  const other = t.gifts.find(g => g.opened && !g.locked && g.holderId !== t.firstPickerId);
  const r = apply(t, { type: 'finalSwap', giftId: other.id });
  assert.equal(r.state.phase, 'recap');
  assert.equal(r.state.gifts.find(g => g.id === mug).holderId, other.holderId);
  assert.equal(r.events[0].type, 'swapped');
});

test('final swap trades without counting as a steal; keep goes to recap', () => {
  let s = started(3);
  s = raid(s, 'a').state; s = raid(s, 'b').state; s = raid(s, 'c').state;
  const target = held(s, 'P2');
  const r = apply(s, { type: 'finalSwap', giftId: target.id });
  assert.equal(held(r.state, 'P1').id, target.id);
  assert.equal(held(r.state, 'P1').steals, 0);
  const k = apply(s, { type: 'keepGift' });
  assert.equal(k.state.phase, 'recap');
  assert.equal(k.events[0].type, 'kept');
});

test('late arrival in raids: end of order, stash on map, gets a turn', () => {
  let s = started(2);
  s = apply(s, { type: 'addPlayer', name: 'Late', spawn: spawn(9) }).state;
  assert.equal(s.order.at(-1), pid(s, 'Late'));
  assert.equal(s.gifts.filter(g => !g.opened).length, 3);
  s = raid(s, 'a').state; s = raid(s, 'b').state;
  assert.equal(s.activePlayerId, pid(s, 'Late'));
});

test('removing a player who holds a gift locks it and keeps it with them', () => {
  let s = started(4);
  s = raid(s, 'mug').state;
  const p1 = pid(s, 'P1');
  s = apply(s, { type: 'removePlayer', id: p1 }).state;
  const mug = s.gifts.find(g => g.holderId === p1);
  assert.equal(mug.locked, true);
  assert.ok(s.players.find(p => p.id === p1).leftAt);
  throwsMsg(() => apply(s, { type: 'steal', giftId: mug.id }), /left with that gift/);
  // never picked again; play out
  s = raid(s).state; s = raid(s).state; s = raid(s).state;
  assert.notEqual(s.activePlayerId, p1);
  assert.equal(s.phase, 'recap'); // P1 was first picker and left -> no final swap
  assert.ok(s.gifts.some(g => g.holderId === p1));
});

test('removing a player before they played removes them and one stash house', () => {
  let s = started(4);
  const p4 = pid(s, 'P4');
  s = apply(s, { type: 'removePlayer', id: p4 }).state;
  assert.equal(s.players.length, 3);
  assert.equal(s.gifts.length, 3);
  assert.ok(!s.order.includes(p4));
});

test('removing the active turn player passes the turn; mid-chain removal throws', () => {
  let s = started(4);
  const r = apply(s, { type: 'removePlayer', id: pid(s, 'P1') });
  assert.equal(r.state.activePlayerId, pid(r.state, 'P2'));
  s = raid(s, 'a').state; s = raid(s, 'b').state;
  s = apply(s, { type: 'steal', giftId: held(s, 'P1').id }).state; // P3 robs P1, P1 active
  throwsMsg(() => apply(s, { type: 'removePlayer', id: pid(s, 'P1') }), 'Finish this steal first.');
});

test('freezeJustStolen=false allows an instant steal-back (still subject to lock)', () => {
  let s = started(4, { settings: { freezeJustStolen: false } });
  s = raid(s, 'mug').state; s = raid(s, 'x').state;
  const mug = held(s, 'P1').id;
  s = apply(s, { type: 'steal', giftId: mug }).state; // P3, P1 active
  s = apply(s, { type: 'steal', giftId: mug }).state; // P1 takes back (2), P3 active
  s = apply(s, { type: 'steal', giftId: mug }).state; // P3 (3) locked, P1 active
  throwsMsg(() => apply(s, { type: 'steal', giftId: mug }), /locked/);
});

test('undo of a steal restores exactly (replay)', () => {
  const acts = [];
  for (let i = 0; i < 4; i++) acts.push({ type: 'addPlayer', name: `P${i + 1}`, spawn: spawn(i) });
  acts.push({ type: 'startGame', seed: 3 });
  let s = replay(acts).state;
  acts.push({ type: 'targetRaid', giftId: s.gifts[0].id }, { type: 'reveal', label: 'mug' });
  acts.push({ type: 'targetRaid', giftId: s.gifts[1].id }, { type: 'reveal', label: 'hat' });
  const before = replay(acts).state;
  acts.push({ type: 'steal', giftId: before.gifts[0].id });
  const after = replay(acts).state;
  assert.notDeepEqual(after, before);
  acts.pop();
  assert.deepEqual(replay(acts).state, before);
});

test('undo of a reveal restores the stash house and un-wipes the gang; undo of start returns to lobby', () => {
  const acts = [];
  acts.push({ type: 'addPlayer', name: 'A', spawn: spawn(0, 'GREEN MEANIES') });
  acts.push({ type: 'addPlayer', name: 'B', spawn: spawn(1, 'RAIN-DEER') });
  acts.push({ type: 'addPlayer', name: 'C', spawn: spawn(2, 'RAIN-DEER') });
  const lobbyState = replay(acts).state;
  acts.push({ type: 'startGame', seed: 1 });
  const pre = replay(acts).state;
  const grinch = pre.gifts.find(g => g.gang === 'GREEN MEANIES').id;
  acts.push({ type: 'targetRaid', giftId: grinch });
  const targeted = replay(acts).state;
  acts.push({ type: 'reveal', label: 'x' });
  assert.deepEqual(replay(acts).state.wipedOut, ['GREEN MEANIES']);
  acts.pop();
  const back = replay(acts).state;
  assert.deepEqual(back, targeted);
  assert.equal(back.gifts.find(g => g.id === grinch).opened, false);
  assert.deepEqual(back.wipedOut, []);
  acts.pop(); acts.pop();
  assert.deepEqual(replay(acts).state, lobbyState);
});

test('error messages: raid while pending, not your move', () => {
  let s = started(3);
  s = apply(s, { type: 'targetRaid', giftId: firstUnopened(s) }).state;
  throwsMsg(() => apply(s, { type: 'targetRaid', giftId: s.gifts[1].id }), 'Finish revealing the last stash house first.');
  throwsMsg(() => apply(s, { type: 'steal', giftId: s.gifts[1].id }), 'Finish revealing the last stash house first.');
  const t = raid(started(3), 'a').state;
  const bad = { ...t, activePlayerId: pid(t, 'P1') };
  throwsMsg(() => apply(bad, { type: 'targetRaid', giftId: firstUnopened(t) }), 'P1 already has a gift. It\u2019s P1\u2019s pick.');
});

test('options lock after start except presentation options', () => {
  const s = started(2);
  throwsMsg(() => apply(s, { type: 'setOption', key: 'lockAfterSteals', value: 2 }), /locks once/);
  assert.equal(apply(s, { type: 'setOption', key: 'jokes', value: false }).state.settings.jokes, false);
});

test('fuzz: 30 players, random legal play to the end (200 seeded runs)', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const r = rng(seed);
    let s = initialState();
    for (let i = 0; i < 30; i++) s = apply(s, { type: 'addPlayer', name: `N${i}`, spawn: spawn(i, GANGS[Math.floor(r() * 5)]) }).state;
    if (seed % 3 === 0) s = apply(s, { type: 'setOption', key: 'freezeJustStolen', value: false }).state;
    s = apply(s, { type: 'startGame', seed }).state;
    let steps = 0;
    while (s.phase === 'raids' && steps++ < 2000) {
      const stealable = s.gifts.filter(g => !stealBlock(s, g));
      if (stealable.length && r() < 0.45) {
        s = apply(s, { type: 'steal', giftId: stealable[Math.floor(r() * stealable.length)].id }).state;
      } else {
        const un = s.gifts.filter(g => !g.opened);
        s = apply(s, { type: 'targetRaid', giftId: un[Math.floor(r() * un.length)].id }).state;
        s = apply(s, { type: 'reveal', label: `gift ${steps}` }).state;
      }
    }
    if (s.phase === 'finalSwap') s = apply(s, { type: 'keepGift' }).state;
    assert.equal(s.phase, 'recap', `seed ${seed}`);
    const holders = s.gifts.map(g => g.holderId);
    assert.equal(new Set(holders).size, holders.length, 'no gift held twice');
    for (const p of s.players) assert.equal(s.gifts.filter(g => g.holderId === p.id).length, 1, 'one gift each');
    for (const g of s.gifts) if (g.locked) assert.ok(g.steals >= s.settings.lockAfterSteals);
    const gangs = new Set(s.gifts.map(g => g.gang));
    assert.equal(s.wipedOut.length, gangs.size);
    assert.deepEqual(new Set(s.wipedOut), gangs);
  }
});

test('inherited names are not actions or options', () => {
  const s = initialState();
  for (const type of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
    assert.throws(() => apply(s, { type }), RuleError);
    assert.throws(() => apply(s, { type: 'setOption', key: type, value: { x: 1 } }), RuleError);
  }
  assert.throws(() => apply(s, { type: 'setOption', key: 5, value: 1 }), RuleError);
});
