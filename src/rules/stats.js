// Recap stats, computed from the action log (RULES.md "Recap stats").
import { apply, initialState, nameOf, giftById } from './engine.js';

const join = names => names.length <= 2 ? names.join(' & ') : names.slice(0, -1).join(', ') + ' & ' + names.at(-1);

function leaders(counts) {
  let best = 0;
  for (const v of counts.values()) best = Math.max(best, v);
  if (!best) return { ids: [], n: 0 };
  return { ids: [...counts].filter(([, v]) => v === best).map(([k]) => k), n: best };
}

/** Short gift title for a tile: "Ninja air fryer, 6 quart" -> "Ninja air fryer". */
export function shortLabel(label) {
  let s = String(label || '').split(/[,(]/)[0].trim();
  s = s.charAt(0).toUpperCase() + s.slice(1);
  return s.length > 28 ? s.slice(0, 27).trimEnd() + '\u2026' : s;
}

export function computeStats(actions, base = initialState()) {
  let s = base;
  const stealsBy = new Map();
  const robbed = new Map();
  const lastStolenAt = new Map();
  let run = 0, runStart = null, best = { n: 0, from: null, to: null };
  let i = 0;
  for (const a of actions) {
    let res;
    try { res = apply(s, a); } catch { continue; }
    const turnBefore = s.turn;
    s = res.state;
    for (const e of res.events) {
      if (e.type === 'stolen') {
        i++;
        stealsBy.set(e.to, (stealsBy.get(e.to) || 0) + 1);
        robbed.set(e.from, (robbed.get(e.from) || 0) + 1);
        lastStolenAt.set(e.giftId, i);
        if (run === 0) runStart = turnBefore;
        run++;
        if (run > best.n) best = { n: run, from: runStart, to: turnBefore };
      } else if (e.type === 'secured') {
        run = 0;
      }
    }
  }
  const nm = id => nameOf(s, id);
  const out = [];

  const naughty = leaders(stealsBy);
  out.push({ key: 'naughtiest', label: 'NAUGHTIEST PLAYER', color: '#ff5a5a', n: naughty.n,
    value: naughty.n ? `${join(naughty.ids.map(nm))}, ${naughty.n} steal${naughty.n === 1 ? '' : 's'}` : 'Nobody. Suspiciously polite.' });

  const rob = leaders(robbed);
  out.push({ key: 'robbed', label: 'MOST ROBBED', color: '#ff4f9a', n: rob.n,
    value: rob.n ? `${join(rob.ids.map(nm))}, ${rob.n} time${rob.n === 1 ? '' : 's'}` : 'Nobody' });

  const opened = s.gifts.filter(g => g.opened && g.steals > 0);
  let hot = 'Nobody stole anything';
  let hotN = 0;
  if (opened.length) {
    hotN = Math.max(...opened.map(g => g.steals));
    const top = opened.filter(g => g.steals === hotN).sort((a, b) => (lastStolenAt.get(b.id) || 0) - (lastStolenAt.get(a.id) || 0));
    hot = `${shortLabel(top[0].label)}, stolen ${hotN} time${hotN === 1 ? '' : 's'}`;
  }
  out.push({ key: 'hottest', label: 'HOTTEST GIFT', color: '#ffc94a', n: hotN, value: hot });

  out.push({ key: 'chain', label: 'LONGEST STEAL CHAIN', color: '#4fc3f7', n: best.n,
    value: best.n ? `${best.n} in a row, turn${best.from === best.to ? ` ${best.from}` : `s ${best.from}-${best.to}`}` : 'No steals' });

  const last = s.wipedOut.at(-1);
  out.push({ key: 'lastGang', label: 'LAST GANG STANDING', color: '#2aa7e0', gang: last ?? null, n: 0,
    value: last ? titleGang(last) : 'Nobody fell' });

  return out;
}

export function titleGang(g) {
  return { 'MALL SANTAS': 'Mall Santas', 'GINGERBREAD MAFIA': 'Gingerbread Mafia', 'RAIN-DEER': 'Rain-deer', 'GREEN MEANIES': 'Green Meanies', 'ELVES ANGELS': 'Elves Angels' }[g] || g;
}

export { giftById };
