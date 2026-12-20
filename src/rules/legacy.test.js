import test from 'node:test';
import assert from 'node:assert/strict';
import { upgradeSaveText } from './legacy.js';

test('old saves with the Grinch Gang load as Green Meanies', () => {
  const old = JSON.stringify({ actions: [{ type: 'addPlayer', spawn: { gang: 'GRINCH GANG' } }], meta: { chat: [{ from: 'Grinch Gang' }] } });
  const s = JSON.parse(upgradeSaveText(old));
  assert.equal(s.actions[0].spawn.gang, 'GREEN MEANIES');
  assert.equal(s.meta.chat[0].from, 'Green Meanies');
});
