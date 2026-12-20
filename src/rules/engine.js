// The White Elephant rules engine. Pure: apply(state, action) -> { state, events }.
// RULES.md is the source of truth. Never mutate the input state.

export const GANGS = ['MALL SANTAS', 'GINGERBREAD MAFIA', 'RAIN-DEER', 'GREEN MEANIES', 'ELVES ANGELS'];

export const DEFAULT_SETTINGS = Object.freeze({
  lockAfterSteals: 3,
  freezeJustStolen: true,
  finalSwap: true,
  finalSwapCanTakeLocked: false,
  finalSwapCanGiveLocked: true,
  useSpawnSpots: true,
  spawnInTurf: true,
  wipedTurfGrey: true,
  jokes: true,
  momentSpeed: 'normal',
  blipSpotlight: true,
  clips: true,
  clipSound: true,
  clipMode: 'full',
  clipChance: { raid: 1, secured: 1, stolen: 0.5, locked: 1, wipedOut: 1, swapped: 1, recap: 1 },
});

// Presentation-only options: safe to change at any time (the rest lock at Start).
export const LIVE_OPTIONS = new Set(['wipedTurfGrey', 'jokes', 'momentSpeed', 'blipSpotlight', 'clips', 'clipSound', 'clipMode', 'clipChance']);

export class RuleError extends Error {
  constructor(message) { super(message); this.name = 'RuleError'; }
}

export function initialState(settings = {}) {
  return {
    phase: 'lobby',
    players: [],
    gifts: [],
    order: [],
    turn: 0,
    turnPlayerId: null,
    activePlayerId: null,
    firstPickerId: null,
    pending: null,
    frozenGiftIds: [],
    wipedOut: [],
    settings: { ...structuredClone(DEFAULT_SETTINGS), ...settings },
    seq: 0,
  };
}

// ---------- seeded RNG (mulberry32) ----------
export function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle(arr, rand) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- helpers (exported for views / server) ----------
export const playerById = (s, id) => s.players.find(p => p.id === id);
export const giftById = (s, id) => s.gifts.find(g => g.id === id);
export const giftHeldBy = (s, pid) => s.gifts.find(g => g.opened && g.holderId === pid);
export const unopened = s => s.gifts.filter(g => !g.opened);
export const present = s => s.players.filter(p => !p.leftAt);
export const nameOf = (s, id) => playerById(s, id)?.name ?? '?';

/** Why the active player can't steal this gift right now, or null if they can. */
export function stealBlock(s, gift) {
  if (!gift) return 'That gift doesn\u2019t exist.';
  if (!gift.opened) return 'That stash house hasn\u2019t been raided yet.';
  if (gift.holderId === s.activePlayerId) return 'That\u2019s already yours.';
  const holder = playerById(s, gift.holderId);
  if (holder?.leftAt) return `${holder.name} left with that gift.`;
  if (gift.locked) return `That gift is locked. It\u2019s been stolen ${gift.steals} time${gift.steals === 1 ? '' : 's'}.`;
  if (s.settings.freezeJustStolen && s.frozenGiftIds.includes(gift.id)) return 'That gift was just stolen. It\u2019s safe until the next turn.';
  return null;
}

/** Why the final-swap picker can't take this gift, or null. */
export function swapBlock(s, gift) {
  if (!gift || !gift.opened) return 'Pick a recovered gift.';
  if (gift.holderId === s.firstPickerId) return 'That\u2019s already yours.';
  const holder = playerById(s, gift.holderId);
  if (holder?.leftAt) return `${holder.name} left with that gift.`;
  if (gift.locked && !s.settings.finalSwapCanTakeLocked) return `That gift is locked. It\u2019s been stolen ${gift.steals} time${gift.steals === 1 ? '' : 's'}.`;
  const mine = giftHeldBy(s, s.firstPickerId);
  if (mine?.locked && !s.settings.finalSwapCanGiveLocked) return 'Your gift is locked, so it can\u2019t be traded.';
  return null;
}

function cleanName(name) {
  const n = String(name ?? '').replace(/\s+/g, ' ').trim();
  if (!n) throw new RuleError('Type a name first.');
  if (n.length > 24) throw new RuleError('That name is too long (24 letters max).');
  return n;
}

function requirePhase(s, ...phases) {
  if (!phases.includes(s.phase)) {
    const msg = {
      lobby: 'The game has already started.',
      raids: s.phase === 'lobby' ? 'Start the game first.' : 'The raids are over.',
      finalSwap: 'That only works during the final swap.',
    }[phases[0]] || 'You can\u2019t do that right now.';
    throw new RuleError(msg);
  }
}

function requireActiveFree(s) {
  const held = giftHeldBy(s, s.activePlayerId);
  if (held) {
    // Shouldn't happen through the remote, but keep the plain-English guard.
    throw new RuleError(`${nameOf(s, s.activePlayerId)} already has a gift. It\u2019s ${nameOf(s, s.activePlayerId)}\u2019s pick.`);
  }
}

function nextFreePlayer(s, afterId) {
  const order = s.order;
  if (!order.length) return null;
  const start = Math.max(0, order.indexOf(afterId));
  for (let k = 1; k <= order.length; k++) {
    const pid = order[(start + k) % order.length];
    const p = playerById(s, pid);
    if (p && !p.leftAt && !giftHeldBy(s, pid)) return pid;
  }
  return null;
}

/** End of raids: go to final swap or recap. Pushes events. */
function endRaids(s, events) {
  s.pending = null;
  s.frozenGiftIds = [];
  const first = s.order[0] ? playerById(s, s.order[0]) : null;
  if (s.settings.finalSwap && first && !first.leftAt && giftHeldBy(s, first.id)) {
    s.phase = 'finalSwap';
    s.firstPickerId = first.id;
    s.activePlayerId = first.id;
    events.push({ type: 'phase', to: 'finalSwap' });
    events.push({ type: 'turnStart', playerId: first.id, turn: s.turn, final: true });
  } else {
    toRecap(s, events);
  }
}

function toRecap(s, events) {
  s.phase = 'recap';
  s.activePlayerId = null;
  s.pending = null;
  events.push({ type: 'phase', to: 'recap' });
}

/** Start the next turn after the current turn player. */
function nextTurn(s, events) {
  s.frozenGiftIds = [];
  if (unopened(s).length === 0) return endRaids(s, events);
  const next = nextFreePlayer(s, s.turnPlayerId);
  if (!next) return endRaids(s, events);
  s.turnPlayerId = next;
  s.activePlayerId = next;
  events.push({ type: 'turnStart', playerId: next, turn: s.turn });
}

// ---------- apply ----------
export function apply(prev, action) {
  if (!action || typeof action.type !== 'string') throw new RuleError('Unknown action.');
  const s = structuredClone(prev);
  const events = [];
  const handler = Object.hasOwn(HANDLERS, action.type) ? HANDLERS[action.type] : null;
  if (!handler) throw new RuleError(`Unknown action "${action.type}".`);
  handler(s, action, events);
  return { state: s, events };
}

const HANDLERS = {
  addPlayer(s, a, ev) {
    if (s.phase === 'recap') throw new RuleError('The game is over.');
    if (s.phase === 'finalSwap') throw new RuleError('The final swap has started. It\u2019s too late to join.');
    const name = cleanName(a.name);
    if (present(s).some(p => p.name.toLowerCase() === name.toLowerCase())) throw new RuleError(`${name} is already in.`);
    const sp = a.spawn;
    if (!sp || !Number.isFinite(sp.x) || !Number.isFinite(sp.y)) throw new RuleError('No spot for a stash house.');
    if (!GANGS.includes(sp.gang)) throw new RuleError('Unknown gang.');
    s.seq++;
    const pid = `p${s.seq}`;
    const gid = `g${s.seq}`;
    s.players.push({ id: pid, name, joinedAt: a.at ?? s.seq, leftAt: null });
    s.gifts.push({
      id: gid, ownerId: pid, gang: sp.gang, x: sp.x, y: sp.y, spotId: sp.spotId ?? null, stash: sp.name || 'Stash house',
      opened: false, label: '', holderId: null, steals: 0, locked: false, openedBy: null, openedTurn: null,
    });
    if (s.phase === 'raids') s.order.push(pid);
    ev.push({ type: 'stashSpawned', giftId: gid, playerId: pid, gang: sp.gang });
  },

  removePlayer(s, a, ev) {
    if (s.phase === 'recap') throw new RuleError('The game is over.');
    const p = playerById(s, a.id);
    if (!p || p.leftAt) throw new RuleError('That person isn\u2019t in the game.');
    const held = giftHeldBy(s, p.id);
    if (held) {
      // Leaves with their gift: lock it, keep the pin.
      held.locked = true;
      p.leftAt = a.at ?? s.seq;
      s.frozenGiftIds = s.frozenGiftIds.filter(id => id !== held.id);
      ev.push({ type: 'playerLeft', playerId: p.id, giftId: held.id });
      return;
    }
    if (s.phase !== 'lobby' && p.id === s.activePlayerId) {
      if (s.pending) throw new RuleError('Finish revealing the last stash house first.');
      if (s.activePlayerId !== s.turnPlayerId) throw new RuleError('Finish this steal first.');
    }
    const own = s.gifts.find(g => g.ownerId === p.id && !g.opened);
    let stash = own;
    if (!stash) stash = giftById(s, a.stashId) && !giftById(s, a.stashId).opened ? giftById(s, a.stashId) : unopened(s)[0];
    if (!stash) throw new RuleError('There\u2019s no stash house left to take away.');
    if (s.pending?.giftId === stash.id) throw new RuleError('Finish revealing the last stash house first.');
    s.gifts = s.gifts.filter(g => g.id !== stash.id);
    s.players = s.players.filter(x => x.id !== p.id);
    const wasTurn = s.phase === 'raids' && s.turnPlayerId === p.id;
    if (wasTurn) {
      // hand the turn to the next free player after them (same turn number)
      const next = unopened(s).length ? nextFreePlayer(s, p.id) : null; // p is gone from players, so it's skipped
      s.order = s.order.filter(id => id !== p.id);
      ev.push({ type: 'playerLeft', playerId: p.id });
      if (!next) return endRaids(s, ev);
      s.turnPlayerId = next; s.activePlayerId = next;
      ev.push({ type: 'turnStart', playerId: next, turn: s.turn });
      return;
    }
    s.order = s.order.filter(id => id !== p.id);
    ev.push({ type: 'playerLeft', playerId: p.id });
    if (s.phase === 'raids' && unopened(s).length === 0) endRaids(s, ev);
  },

  renamePlayer(s, a) {
    const p = playerById(s, a.id);
    if (!p) throw new RuleError('That person isn\u2019t in the game.');
    const name = cleanName(a.name);
    if (present(s).some(x => x.id !== p.id && x.name.toLowerCase() === name.toLowerCase())) throw new RuleError(`${name} is already in.`);
    p.name = name;
  },

  respawnStash(s, a, ev) {
    requirePhase(s, 'lobby');
    const g = giftById(s, a.giftId);
    if (!g || g.opened) throw new RuleError('That stash house is gone.');
    const sp = a.spawn;
    if (!sp || !GANGS.includes(sp.gang)) throw new RuleError('No spot for a stash house.');
    Object.assign(g, { x: sp.x, y: sp.y, gang: sp.gang, spotId: sp.spotId ?? null, stash: sp.name || g.stash });
    ev.push({ type: 'stashSpawned', giftId: g.id, playerId: g.ownerId, gang: g.gang, respawn: true });
  },

  startGame(s, a, ev) {
    requirePhase(s, 'lobby');
    if (present(s).length < 2) throw new RuleError('Add at least 2 people first.');
    if (unopened(s).length < present(s).length) throw new RuleError('Every player needs a stash house first.');
    s.order = shuffle(present(s).map(p => p.id), rng(a.seed ?? 1));
    s.phase = 'raids';
    s.turn = 1;
    s.turnPlayerId = s.activePlayerId = s.order[0];
    ev.push({ type: 'phase', to: 'raids' });
    ev.push({ type: 'turnStart', playerId: s.activePlayerId, turn: 1, first: true });
  },

  targetRaid(s, a, ev) {
    requirePhase(s, 'raids');
    if (s.pending) throw new RuleError('Finish revealing the last stash house first.');
    requireActiveFree(s);
    const g = giftById(s, a.giftId);
    if (!g) throw new RuleError('That stash house doesn\u2019t exist.');
    if (g.opened) throw new RuleError('That stash house was already raided.');
    s.pending = { kind: 'raid', giftId: g.id };
    ev.push({ type: 'raidStart', giftId: g.id, random: !!a.random, playerId: s.activePlayerId });
  },

  cancelRaid(s) {
    if (!s.pending) throw new RuleError('There\u2019s no raid to cancel.');
    s.pending = null;
  },

  reveal(s, a, ev) {
    if (!s.pending) throw new RuleError('Pick a stash house first.');
    const label = String(a.label ?? '').trim();
    if (!label) throw new RuleError('Type what the gift is first.');
    const g = giftById(s, s.pending.giftId);
    const pid = s.activePlayerId;
    Object.assign(g, { opened: true, label: label.slice(0, 80), holderId: pid, openedBy: pid, openedTurn: s.turn });
    s.pending = null;
    const left = s.gifts.filter(x => !x.opened && x.gang === g.gang).length;
    ev.push({ type: 'secured', giftId: g.id, playerId: pid, gang: g.gang, gangLeft: left, turn: s.turn });
    if (left === 0 && !s.wipedOut.includes(g.gang)) {
      s.wipedOut.push(g.gang);
      ev.push({ type: 'wipedOut', gang: g.gang, giftId: g.id });
    }
    s.turn += 1;
    nextTurn(s, ev);
  },

  steal(s, a, ev) {
    requirePhase(s, 'raids');
    if (s.pending) throw new RuleError('Finish revealing the last stash house first.');
    requireActiveFree(s);
    const g = giftById(s, a.giftId);
    const why = stealBlock(s, g);
    if (why) throw new RuleError(why);
    const victim = g.holderId;
    const thief = s.activePlayerId;
    g.steals += 1;
    if (g.steals >= s.settings.lockAfterSteals) g.locked = true;
    g.holderId = thief;
    if (!s.frozenGiftIds.includes(g.id)) s.frozenGiftIds.push(g.id);
    s.activePlayerId = victim;
    ev.push({ type: 'stolen', giftId: g.id, from: victim, to: thief, steals: g.steals, locked: g.locked, turn: s.turn });
    ev.push({ type: 'turnStart', playerId: victim, turn: s.turn, robbed: true });
  },

  setLabel(s, a) {
    const g = giftById(s, a.giftId);
    if (!g || !g.opened) throw new RuleError('Only recovered gifts have a description.');
    const label = String(a.label ?? '').trim();
    if (!label) throw new RuleError('Type what the gift is first.');
    g.label = label.slice(0, 80);
  },

  finalSwap(s, a, ev) {
    requirePhase(s, 'finalSwap');
    const g = giftById(s, a.giftId);
    const why = swapBlock(s, g);
    if (why) throw new RuleError(why);
    const pa = s.firstPickerId;
    const pb = g.holderId;
    const mine = giftHeldBy(s, pa);
    mine.holderId = pb;
    g.holderId = pa;
    ev.push({ type: 'swapped', a: pa, b: pb, giftA: g.id, giftB: mine.id });
    toRecap(s, ev);
  },

  keepGift(s, a, ev) {
    requirePhase(s, 'finalSwap');
    ev.push({ type: 'kept', playerId: s.firstPickerId, giftId: giftHeldBy(s, s.firstPickerId)?.id });
    toRecap(s, ev);
  },

  reorder(s, a) {
    const ids = s.players.map(p => p.id);
    const o = a.order;
    if (!Array.isArray(o) || o.length !== ids.length || new Set(o).size !== o.length || !o.every(id => ids.includes(id))) {
      throw new RuleError('That order doesn\u2019t match the players.');
    }
    s.order = o.slice();
  },

  setOption(s, a) {
    if (typeof a.key !== 'string' || !Object.hasOwn(DEFAULT_SETTINGS, a.key)) throw new RuleError('Unknown option.');
    if (s.phase !== 'lobby' && !LIVE_OPTIONS.has(a.key)) throw new RuleError('That option locks once the game starts.');
    const def = DEFAULT_SETTINGS[a.key];
    let v = a.value;
    if (typeof def === 'boolean') v = !!v;
    else if (typeof def === 'number') {
      v = Math.round(Number(v));
      if (!(v >= 1 && v <= 10)) throw new RuleError('Pick a number from 1 to 10.');
    } else if (a.key === 'momentSpeed') { if (!['normal', 'fast'].includes(v)) throw new RuleError('Pick normal or fast.'); }
    else if (a.key === 'clipMode') { if (!['full', 'pip'].includes(v)) throw new RuleError('Pick full or PiP.'); }
    else if (a.key === 'clipChance') {
      if (!v || typeof v !== 'object') throw new RuleError('Bad clip chances.');
      v = { ...s.settings.clipChance, ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Math.max(0, Math.min(1, Number(x) || 0))])) };
    }
    s.settings[a.key] = v;
  },
};

export const ACTION_TYPES = Object.keys(HANDLERS);

/** Replay a list of actions from an empty lobby. Bad actions are skipped (and reported). */
export function replay(actions, base = initialState()) {
  let state = base;
  const skipped = [];
  for (const a of actions) {
    try { state = apply(state, a).state; } catch (e) { skipped.push({ action: a, error: e.message }); }
  }
  return { state, skipped };
}

/** A short plain-English description of an action, for the Undo confirm. */
export function describe(s, a) {
  const n = id => nameOf(s, id);
  const g = id => giftById(s, id);
  switch (a.type) {
    case 'addPlayer': return `Add ${a.name}`;
    case 'removePlayer': return `Remove ${n(a.id)}`;
    case 'renamePlayer': return `Rename to ${a.name}`;
    case 'respawnStash': return `Move ${g(a.giftId)?.stash ?? 'a stash house'}`;
    case 'startGame': return 'Start game';
    case 'targetRaid': return `Raid ${g(a.giftId)?.stash ?? 'a stash house'}`;
    case 'cancelRaid': return 'Cancel the raid';
    case 'reveal': return `Reveal \u201c${a.label}\u201d`;
    case 'steal': return `Steal ${g(a.giftId)?.label || 'a gift'}`;
    case 'setLabel': return `Rename a gift to \u201c${a.label}\u201d`;
    case 'finalSwap': return `Final swap for ${g(a.giftId)?.label || 'a gift'}`;
    case 'keepGift': return 'Keep the gift (final swap)';
    case 'reorder': return 'Change the turn order';
    case 'setOption': return `Change option ${a.key}`;
    default: return a.type;
  }
}
