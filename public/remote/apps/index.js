// Remote app registry. TV_APP says which on-TV phone app mirrors each remote app
// (null closes the TV phone; undefined leaves it alone). Turn Order and Options never mirror.
import { play, steal } from './play.js';
import { crew } from './crew.js';
import { gifts } from './gifts.js';
import { order } from './order.js';
import { undo, more, rules, mapApp, options } from './misc.js';

export const APPS = { play, steal, 'claus-crew': crew, gifts, 'turn-order': order, undo, more, rules, map: mapApp, options };

export const TV_APP = {
  play: null,
  steal: null,
  'claus-crew': 'claus-crew',
  gifts: 'gifts',
  'turn-order': 'home',
  undo: 'undo',
  more: 'home',
  rules: 'rules',
  map: 'map',
  options: 'home',
};
