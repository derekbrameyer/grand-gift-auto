import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makePicker } from './jokes.js';

const bank = JSON.parse(fs.readFileSync(new URL('../../content/jokes.json', import.meta.url), 'utf8'));

test('no repeats until the bucket is used up', () => {
  const p = makePicker(bank, {}, 1);
  const n = bank.lines.steal.length;
  const ctx = { thief: 'Ray', victim: 'Mike', gift: 'air fryer', player: 'Ray', gang: 'Mall Santas', n: 2 };
  const seen = new Set();
  for (let i = 0; i < n; i++) {
    const l = p.pick('steal', ctx);
    assert.ok(l, `line ${i}`);
    assert.ok(!seen.has(l.text), 'repeat before exhausting');
    seen.add(l.text);
    assert.ok(!/\{\w+\}/.test(l.text));
  }
  assert.ok(p.pick('steal', ctx));
});

test('skips lines whose placeholders cannot be filled', () => {
  const b = { senders: {}, lines: { x: [{ from: 'Nick', text: 'hi {gift}' }, { from: 'Nick', text: 'hello {player}' }] } };
  const p = makePicker(b, {}, 3);
  for (let i = 0; i < 4; i++) assert.equal(p.pick('x', { player: 'Jen' }).text, 'hello Jen');
});

test('{gang} and {any} senders; decks persist', () => {
  const b = { senders: { Nick: '#ffc94a' }, lines: { x: [{ from: '{gang}', text: 'a' }, { from: '{any}', text: 'b' }] } };
  const decks = {};
  const p = makePicker(b, decks, 5);
  const l1 = p.pick('x', { gang: 'Green Meanies', standing: ['GREEN MEANIES'] });
  const p2 = makePicker(b, decks, 6); // a restart with the saved decks
  const l2 = p2.pick('x', { gang: 'Green Meanies', standing: ['GREEN MEANIES'] });
  assert.notEqual(l1.text, l2.text);
  for (const l of [l1, l2]) assert.ok(['Green Meanies', 'Mrs. Claus', 'Nick'].includes(l.from));
  assert.equal(makePicker(b, {}, 1).pick('nope'), null);
});

test('every bucket in the bank can produce a line with a full context', () => {
  const p = makePicker(bank, {}, 2);
  const ctx = { player: 'A', thief: 'B', victim: 'C', gift: 'mug', gang: 'Rain-deer', n: 3, stash: 'Bakery', count: 12, player1: 'A', gift1: 'mug', player2: 'C', gift2: 'hat' };
  for (const k of Object.keys(bank.lines)) assert.ok(p.pick(k, ctx), k);
});

test('lines that name the gift are never sent by a gang', () => {
  const p = makePicker(bank, {}, 3);
  const ctx = { player: 'A', thief: 'B', victim: 'C', gift: 'mug', gang: 'Rain-deer', n: 3, stash: 'Bakery', count: 12, player1: 'A', gift1: 'mug', player2: 'C', gift2: 'hat' };
  const gangs = Object.keys(bank.senders).filter(s => s !== 'Mrs. Claus' && s !== 'Nick');
  for (const k of ['open', 'steal', 'steal.lock', 'swapped']) {
    for (let i = 0; i < 200; i++) {
      const l = p.pick(k, ctx);
      const trashTalk = !/mug|hat/.test(l.text) && bank.lines[k].some(x => x.from === '{gang}' && l.text === x.text.replace(/\{(\w+)\}/g, (m, q) => ctx[q]));
      if (!trashTalk) assert.ok(!gangs.includes(l.from), `${k}: ${l.from}: ${l.text}`);
    }
  }
});
