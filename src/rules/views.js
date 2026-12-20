// Projections of the game state for each client. tvView NEVER contains the turn order.
import { GANGS, stealBlock, swapBlock, nameOf, giftHeldBy, playerById } from './engine.js';

/** Gift text is stored as typed ("a new iPod") so it reads right inside sentences; titles show it capitalised. */
export const capFirst = t => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

export function giftView(s, g) {
  const holder = g.holderId ? playerById(s, g.holderId) : null;
  const safe = g.opened && !g.locked && s.settings.freezeJustStolen && s.frozenGiftIds.includes(g.id);
  let block = null;
  if (s.phase === 'raids' && g.opened) block = stealBlock(s, g);
  else if (s.phase === 'finalSwap' && g.opened) block = swapBlock(s, g);
  return {
    id: g.id, gang: g.gang, x: g.x, y: g.y, stash: g.stash, spotId: g.spotId,
    ownerId: g.ownerId ?? null, opened: g.opened, label: capFirst(g.label), raw: g.label, holderId: g.holderId, holder: holder?.name ?? null, holderLeft: !!holder?.leftAt,
    steals: g.steals, locked: g.locked, safe, openedBy: g.openedBy ? nameOf(s, g.openedBy) : null, openedTurn: g.openedTurn,
    block,
  };
}

export function tvView(s, meta = {}) {
  const counts = Object.fromEntries(GANGS.map(g => [g, 0]));
  for (const g of s.gifts) if (!g.opened) counts[g.gang]++;
  const active = s.activePlayerId ? playerById(s, s.activePlayerId) : null;
  return {
    phase: s.phase,
    turn: s.turn,
    players: s.players.map(p => ({ id: p.id, name: p.name, left: !!p.leftAt, hasGift: !!giftHeldBy(s, p.id) })),
    gifts: s.gifts.map(g => giftView(s, g)),
    active: active ? { id: active.id, name: active.name, robbed: s.phase === 'raids' && s.activePlayerId !== s.turnPlayerId } : null,
    firstPickerId: s.phase === 'finalSwap' ? s.firstPickerId : null,
    pending: s.pending ? { giftId: s.pending.giftId } : null,
    wipedOut: s.wipedOut.slice(),
    counts,
    settings: s.settings,
    chat: (meta.chat || []).slice(-60),
    blip: meta.blip ?? null,
  };
}

export function remoteView(s, meta = {}, extra = {}) {
  const v = tvView(s, meta);
  v.order = s.order.map(id => {
    const p = playerById(s, id);
    return { id, name: p?.name ?? '?', played: !!giftHeldBy(s, id), left: !!p?.leftAt, active: id === s.activePlayerId, turn: id === s.turnPlayerId };
  });
  return Object.assign(v, extra);
}
