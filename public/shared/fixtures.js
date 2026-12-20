// Fixtures: fixed states that reproduce the sample screens (sample game: 25 players, turn 16,
// picker Uncle Ray, 15 recovered / 10 stash houses left, Elves Angels wiped out).
// States are built directly in the engine's model, and moments come from REAL engine actions on them.
import { apply, initialState, DEFAULT_SETTINGS } from '/src/rules/engine.js';
import { tvView, remoteView } from '/src/rules/views.js';
import { DEFAULT_SPAWNS, OX, OY } from '/src/map/world.js';

const NAMES = ['Jen', 'Mike', 'Tyler', 'Grandma Bev', 'Marcus', 'Nina', 'Dana', 'Chris', 'Sam', 'Aunt Carol', 'Kevin', 'Priya', 'Ben', 'Lauren',
  'Jordan', 'Uncle Ray', 'Hannah', 'Luis', 'Megan', 'Owen', 'Rosa', 'Pete', 'Zoe', 'Gary', 'Tess'];
const MS = 'MALL SANTAS', GM = 'GINGERBREAD MAFIA', RD = 'RAIN-DEER', GG = 'GREEN MEANIES', EA = 'ELVES ANGELS';
const UNOPENED = { 4: MS, 20: MS, 9: MS, 13: GM, 0: GM, 17: RD, 19: RD, 11: RD, 23: RD, 2: GG };
const OPENED_SPOTS = [1, 3, 5, 6, 7, 8, 10, 12, 14, 15, 16, 18, 21, 22, 24];
const GIFTS = [
  ['Ninja air fryer, 6 quart', 'Jen', 2, ''], ['Heated throw blanket', 'Mike', 1, ''], ['Bluetooth karaoke mic', 'Tyler', 3, 'locked'],
  ['$50 Costco gift card', 'Grandma Bev', 0, ''], ['Electric wine opener + a bottle of red', 'Marcus', 1, 'safe'], ['\u201cLive Laugh Lasagna\u201d throw pillow', 'Nina', 0, ''],
  ['Insulated 30 oz tumbler', 'Dana', 0, ''], ['10 lottery scratchers', 'Chris', 2, ''], ['Mini movie projector', 'Sam', 1, ''],
  ['Socks printed with your dog\u2019s face', 'Aunt Carol', 0, ''], ['Knockoff giant tumbler with handle', 'Kevin', 0, ''], ['Build-it-yourself flower bouquet', 'Priya', 1, ''],
  ['Massage gun', 'Ben', 2, ''], ['Party card game for 2\u20138', 'Lauren', 0, ''], ['Hot sauce sampler, 12 bottles', 'Jordan', 0, ''],
];
const OPENED_GANGS = [RD, EA, MS, GM, RD, EA, GG, MS, RD, EA, GM, MS, RD, GG, MS];
const FINAL = {
  1: ['Ninja air fryer, 6 quart', 'Mike', 3, 'locked'], 3: ['Heated throw blanket', 'Uncle Ray', 2, ''], 5: ['Bluetooth karaoke mic', 'Tyler', 3, 'locked'],
  6: ['$50 Costco gift card', 'Grandma Bev', 1, ''], 7: ['Electric wine opener + a bottle of red', 'Marcus', 1, ''], 8: ['\u201cLive Laugh Lasagna\u201d throw pillow', 'Nina', 0, ''],
  10: ['Insulated 30 oz tumbler', 'Dana', 0, ''], 12: ['10 lottery scratchers', 'Chris', 2, ''], 14: ['Mini movie projector', 'Sam', 1, ''],
  15: ['Socks printed with your dog\u2019s face', 'Aunt Carol', 0, ''], 16: ['Knockoff giant tumbler with handle', 'Kevin', 0, ''], 18: ['Build-it-yourself flower bouquet', 'Priya', 1, ''],
  21: ['Massage gun', 'Ben', 2, ''], 22: ['Party card game for 2\u20138', 'Lauren', 0, ''], 24: ['Hot sauce sampler, 12 bottles', 'Jordan', 0, ''],
  13: ['Snowman-shaped waffle maker', 'Hannah', 1, ''], 2: ['Bacon-scented candle', 'Jen', 0, ''], 4: ['Bath bomb set', 'Luis', 0, ''],
  20: ['Fuzzy heated slippers', 'Megan', 1, ''], 9: ['Desk zen garden', 'Owen', 0, ''], 0: ['Golf ball grabber', 'Rosa', 0, ''],
  17: ['One-can mini fridge', 'Pete', 2, ''], 19: ['Galaxy star projector', 'Zoe', 1, ''], 11: ['\u201cGrill Sergeant\u201d BBQ apron', 'Gary', 0, ''], 23: ['Instant camera', 'Tess', 2, ''],
};
const SPOT = i => DEFAULT_SPAWNS[i];
const pid = name => `p${NAMES.indexOf(name) + 1}`;
const O = (x, y) => ({ x: x + OX, y: y + OY });

function basePlayers(n = 25) {
  return NAMES.slice(0, n).map((name, i) => ({ id: `p${i + 1}`, name, joinedAt: i + 1, leftAt: null }));
}
function stashGift(spot, gang, ownerId) {
  const sp = SPOT(spot);
  return { id: `g${spot + 1}`, ownerId, gang, x: sp.x, y: sp.y, spotId: sp.id, stash: sp.name, opened: false, label: '', holderId: null, steals: 0, locked: false, openedBy: null, openedTurn: null };
}

/** The turn-16 sample game. */
export function sampleState() {
  const s = initialState();
  s.players = basePlayers();
  s.seq = 25;
  const empty = NAMES.filter(n => !GIFTS.some(g => g[1] === n)); // 10 players holding nothing (Uncle Ray first)
  let k = 0;
  for (const [spot, gang] of Object.entries(UNOPENED)) s.gifts.push(stashGift(Number(spot), gang, pid(empty[k++])));
  OPENED_SPOTS.forEach((spot, i) => {
    const [label, owner, steals, status] = GIFTS[i];
    const g = stashGift(spot, OPENED_GANGS[i], pid(owner));
    Object.assign(g, { opened: true, label, holderId: pid(owner), steals, locked: status === 'locked', openedBy: pid(owner), openedTurn: 1 + (i * 7) % 15 });
    s.gifts.push(g);
  });
  // Frame 03: "Recovered by Jen on turn 4"
  s.gifts.find(g => g.label.startsWith('Ninja')).openedTurn = 4;
  s.phase = 'raids';
  s.order = ['Aunt Carol', 'Jen', 'Mike', 'Tyler', 'Grandma Bev', 'Nina', 'Dana', 'Chris', 'Sam', 'Kevin', 'Priya', 'Ben', 'Lauren', 'Jordan', 'Marcus', 'Uncle Ray',
    'Hannah', 'Luis', 'Megan', 'Owen', 'Rosa', 'Pete', 'Zoe', 'Gary', 'Tess'].map(pid);
  s.turn = 16;
  s.turnPlayerId = pid('Marcus');
  s.activePlayerId = pid('Uncle Ray');
  s.frozenGiftIds = [s.gifts.find(g => g.label.startsWith('Electric wine')).id];
  s.wipedOut = [EA];
  return s;
}

/** End of raids: every stash house opened, final swap for Aunt Carol. */
export function finalState() {
  const s = sampleState();
  s.gifts = Object.entries(FINAL).map(([spot, [label, owner, steals, status]]) => {
    const i = OPENED_SPOTS.indexOf(Number(spot));
    const g = stashGift(Number(spot), i >= 0 ? OPENED_GANGS[i] : UNOPENED[spot], pid(owner));
    return Object.assign(g, { opened: true, label, holderId: pid(owner), steals, locked: status === 'locked', openedBy: pid(owner), openedTurn: 3 });
  });
  s.phase = 'finalSwap';
  s.turn = 26;
  s.firstPickerId = s.activePlayerId = s.turnPlayerId = pid('Aunt Carol');
  s.frozenGiftIds = [];
  s.wipedOut = [EA, GG, GM, MS, RD];
  return s;
}

function lobbyState(n, spots) {
  const s = initialState();
  const gangs = [MS, GM, RD, EA, GM, MS, RD, GM, MS, RD, GG, MS, GM, EA, RD, GG, MS, EA, GM, RD, GG, MS, EA, RD, GM];
  s.players = basePlayers(n);
  s.seq = n;
  s.players.forEach((p, i) => s.gifts.push(Object.assign(stashGift(spots[i], gangs[i], p.id), { id: `g${i + 1}` })));
  return s;
}
const LOBBY_SPOTS = [16, 22, 7, 1, 12, 20, 0, 3, 5, 6, 8, 9, 10, 11, 13, 14, 15, 17, 18, 19, 21, 23, 24, 2, 4];

const BLIP = O(860, 600);
const chat = (from, color, text) => ({ kind: 'msg', from, color, text });
const sys = text => ({ kind: 'sys', text });
const numbered = list => list.map((m, i) => ({ id: i + 1, ...m }));

const CHAT_EARLY = numbered([sys('Santa started Claus Crew'), chat('Mrs. Claus', '#ff4f9a', 'This is a free call from Mrs. Claus. The gangs took every gift in Yuletida. I need a crew.'),
  sys('Santa added Jen, Mike and Tyler'), chat('Green Meanies', '#a6cc1f', 'cute. you will never find them'), chat('Nick', '#9fdcff', 'I got in some trouble with the elves. Long story.'),
  sys('Santa added Grandma Bev'), chat('Mrs. Claus', '#ff4f9a', 'Bev, you\u2019re the getaway driver. Obviously.'), sys('Santa added Marcus and Nina')]);
const CHAT_FULL = numbered([...CHAT_EARLY.map(({ id, ...m }) => m), chat('Mall Santas', '#ff6b6f', 'we hold the food court. come at us'), sys('Santa added Gary'),
  chat('Mrs. Claus', '#ff4f9a', 'Find your name up top. Not there? Go yell at Santa.')]);

const J = (from, color, text) => ({ from, color, text });
const RECAP_STATS = [
  { key: 'naughtiest', label: 'NAUGHTIEST PLAYER', color: '#ff5a5a', value: 'Uncle Ray, 4 steals' },
  { key: 'robbed', label: 'MOST ROBBED', color: '#ff4f9a', value: 'Mike, 3 times' },
  { key: 'hottest', label: 'HOTTEST GIFT', color: '#ffc94a', value: 'Air fryer, stolen 3 times' },
  { key: 'chain', label: 'LONGEST STEAL CHAIN', color: '#4fc3f7', value: '6 in a row, turn 16' },
  { key: 'lastGang', label: 'LAST GANG STANDING', color: '#2aa7e0', gang: RD, value: 'Rain-deer' },
];

function view(s, extra = {}, remote = false) {
  const meta = { chat: extra.chat || [], blip: extra.blip === undefined ? { playerId: s.activePlayerId, ...BLIP } : extra.blip };
  const v = remote ? remoteView(s, meta, { lastAction: extra.lastAction ?? 'Steal the Electric wine opener + a bottle of red', canUndo: true, mapSpawns: 32, host: 'Santa' }) : tvView(s, meta);
  if (extra.stats) v.stats = extra.stats;
  return v;
}
const giftAt = (s, spot) => s.gifts.find(g => g.spotId === `s${spot + 1}`);

/** Build fixture by name -> { view, remoteView, ui, events, chatPin, clock, after } */
export function fixture(name) {
  const ui = { phoneApp: null, card: null, qr: false, editor: false };
  const S = sampleState();
  const deciding = J('Marcus', '#ff4f9a', 'took the wine opener from Uncle Ray. Ray is back on the clock, and he looks hungry.');
  const fx = { ui, events: [], clock: '9:03 pm' };
  const set = (s, extra) => { fx.state = s; fx.view = view(s, extra); fx.remoteView = view(s, extra, true); };
  switch (name) {
    case 'map-only': set(S); fx.mapOnly = true; break;
    case 'deciding': case 'host-popover': set(S); fx.chatPin = deciding; if (name === 'host-popover') fx.popover = giftAt(S, 1).id; break;
    case 'turn-card': {
      set(S, { blip: null });
      fx.events = [{ type: 'turnStart', playerId: pid('Uncle Ray'), turn: 16, robbed: true, name: 'Uncle Ray', cardLine: 'Just got robbed. Back on the clock.' }];
      fx.dim = 0.25;
      break;
    }
    case 'blip': {
      set(S);
      fx.events = [{ type: 'blipOnly', playerId: pid('Uncle Ray'), name: 'Uncle Ray', blip: BLIP }];
      fx.chatPin = J('Nick', '#ffc94a', 'Ray just landed near the airport. Hide your waffle makers.');
      break;
    }
    case 'gift-list': set(S); ui.phoneApp = 'gifts'; break;
    case 'card-stash': set(S); ui.card = giftAt(S, 13).id; fx.dim = 0.25; break;
    case 'card-gift': set(S); ui.card = giftAt(S, 1).id; fx.dim = 0.25; break;
    case 'raid': case 'host-raid-input': {
      const target = giftAt(S, 13);
      const r = apply(S, { type: 'targetRaid', giftId: target.id });
      set(S);
      fx.after = view(r.state);
      fx.remoteView = view(r.state, {}, true); // the remote is already on the reveal step
      fx.events = r.events.map(e => ({ ...e, name: 'Uncle Ray', stash: target.stash, gang: target.gang, flavor: 'keeps this one behind the bakery ovens' }));
      if (name === 'host-raid-input') { set(r.state); fx.events = []; fx.after = null; }
      break;
    }
    case 'secured': {
      const target = giftAt(S, 13);
      const pending = apply(S, { type: 'targetRaid', giftId: target.id }).state;
      const r = apply(pending, { type: 'reveal', label: 'Snowman-shaped waffle maker' });
      set(pending);
      fx.after = view(r.state);
      fx.events = [{ ...r.events[0], name: 'Uncle Ray' }];
      fx.chatPin = J('Gingerbread Mafia', '#e08a45', 'not the waffle maker. anything but the waffle maker.');
      break;
    }
    case 'clip': case 'clip-pip': {
      set(S);
      fx.events = [{ type: 'clipOnly', clip: { src: 'clips/raid/nick-snowballs-gingerbread.mp4', mode: name === 'clip-pip' ? 'pip' : 'full', placeholder: true }, gang: GM, title: 'STASH HOUSE RAID', sub: 'Uncle Ray \u00b7 Tinsel Heights Bakery' }];
      break;
    }
    case 'stolen': {
      const blanket = giftAt(S, 3);
      // Ray is robbed and steals the heated blanket from Mike
      const r = apply(S, { type: 'steal', giftId: blanket.id });
      set(S);
      fx.after = view(r.state);
      fx.events = [{ ...r.events[0], thief: 'Uncle Ray', victim: 'Mike' }];
      break;
    }
    case 'wiped': {
      const candle = giftAt(S, 2);
      const pending = apply(S, { type: 'targetRaid', giftId: candle.id }).state;
      const r = apply(pending, { type: 'reveal', label: 'Bacon-scented candle' });
      set(r.state, { blip: null });
      fx.view.active = { id: pid('Jen'), name: 'Jen' };
      fx.view.wipedOut = [EA];
      fx.after = view(r.state);
      fx.events = [r.events.find(e => e.type === 'wipedOut')];
      fx.chatPin = J('Mrs. Claus', '#ff4f9a', 'Two gangs down. Three to go. Nobody tell Nick, he gets emotional.');
      break;
    }
    case 'swap-card': {
      const F = finalState();
      set(F, { blip: null });
      fx.events = [{ type: 'turnStart', playerId: pid('Aunt Carol'), turn: 26, final: true, name: 'Aunt Carol', cardLine: 'First pick gets one last move.' }];
      fx.dim = 0.25; fx.clock = '10:21 pm';
      break;
    }
    case 'swap-deciding': {
      const F = finalState();
      set(F, { blip: null });
      fx.chatPin = J('Mrs. Claus', '#ff4f9a', 'Carol, you can swap your dog socks for anything that isn\u2019t locked. Or keep them. We all know you won\u2019t.');
      fx.clock = '10:21 pm';
      break;
    }
    case 'swapped': case 'kept': {
      const F = finalState();
      const costco = giftAt(F, 6);
      const r = name === 'swapped' ? apply(F, { type: 'finalSwap', giftId: costco.id }) : apply(F, { type: 'keepGift' });
      set(F, { blip: null });
      fx.after = view(r.state, { blip: null, stats: RECAP_STATS });
      const e = r.events[0];
      fx.events = [name === 'swapped'
        ? { ...e, nameA: 'Aunt Carol', nameB: 'Grandma Bev', labelA: costco.label, labelB: 'Socks printed with your dog\u2019s face' }
        : { ...e, name: 'Aunt Carol', line: 'Aunt Carol keeps her socks. We all knew.' }];
      fx.chatPin = name === 'swapped' ? J('Grandma Bev', '#ff4f9a', 'I raised you.') : null;
      fx.clock = '10:21 pm';
      break;
    }
    case 'recap': {
      const F = finalState();
      const r = apply(F, { type: 'finalSwap', giftId: giftAt(F, 6).id });
      set(r.state, { blip: null, stats: RECAP_STATS });
      fx.clock = '10:24 pm';
      break;
    }
    case 'lobby-joining': {
      const L = lobbyState(6, LOBBY_SPOTS);
      set(L, { chat: CHAT_EARLY, blip: null });
      fx.newest = L.gifts.at(-1).id;
      fx.clock = '8:12 pm';
      break;
    }
    case 'lobby-full': case 'phone-home': {
      const L = lobbyState(24, LOBBY_SPOTS);
      set(L, { chat: CHAT_FULL, blip: null });
      fx.clock = '8:12 pm';
      if (name === 'phone-home') { ui.phoneApp = 'home'; fx.dim = 0.35; fx.demoClock = '8:12'; } else fx.newest = L.gifts.at(-1).id;
      break;
    }
    case 'bars': set(S); fx.bars = true; break;
    default:
      if (name.startsWith('editor-')) { set(lobbyState(0, [])); fx.editor = name.slice(7); ui.editor = true; break; }
      return null;
  }
  return fx;
}

export const FIXTURES = ['map-only', 'lobby-joining', 'lobby-full', 'card-stash', 'card-gift', 'phone-home', 'bars', 'turn-card', 'blip', 'deciding', 'gift-list', 'raid', 'secured',
  'clip', 'clip-pip', 'stolen', 'wiped', 'swap-card', 'swap-deciding', 'swapped', 'kept', 'recap', 'editor-terrain', 'editor-labels', 'editor-footprint', 'editor-turf', 'editor-spawns',
  'host-popover', 'host-raid-input'];
export { NAMES, RECAP_STATS, DEFAULT_SETTINGS };
