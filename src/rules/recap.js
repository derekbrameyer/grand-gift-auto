// The after-party recap, built from the action log: who got what, the superlatives and a play-by-play.
// Pure: the server archives it (text + HTML) and the remote shows the text to copy and send.
import { apply, initialState, nameOf, giftById, giftHeldBy } from './engine.js';
import { computeStats, titleGang } from './stats.js';

const cap = t => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

export function clockOf(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  let h = d.getHours();
  const ap = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return `${h}:${String(d.getMinutes()).padStart(2, '0')} ${ap}`;
}

/** Replay the log and describe the game. Returns { startedAt, endedAt, players, holdings, stats, timeline, totals }. */
export function buildRecap(actions) {
  let s = initialState();
  const timeline = [];
  let startedAt = null, endedAt = null, steals = 0;
  for (const a of actions) {
    let res;
    try { res = apply(s, a); } catch { continue; }
    const prev = s;
    s = res.state;
    for (const e of res.events) {
      const at = a.at || null;
      const nm = id => nameOf(s, id);
      const g = e.giftId ? giftById(s, e.giftId) : null;
      const push = (kind, text) => timeline.push({ at, time: clockOf(at), turn: s.turn, kind, text });
      switch (e.type) {
        case 'phase':
          if (e.to === 'raids') { startedAt = at; push('start', `Game on: ${s.players.length} players, ${s.gifts.length} stash houses`); }
          if (e.to === 'finalSwap') push('phase', 'Every stash house raided. Final swap!');
          if (e.to === 'recap') endedAt = at;
          break;
        case 'secured': {
          const stash = giftById(prev, e.giftId)?.stash || g?.stash;
          push('open', `Turn ${e.turn}: ${nm(e.playerId)} raided ${stash} (${titleGang(e.gang)}) and found ${g?.label}`);
          break;
        }
        case 'wipedOut': push('wiped', `${titleGang(e.gang)} wiped out`); break;
        case 'stolen':
          steals++;
          push('steal', `${nm(e.to)} stole ${g?.label} from ${nm(e.from)}${e.locked ? ' (locked for good)' : ` (steal ${e.steals})`}`);
          break;
        case 'swapped': {
          const ga = giftById(s, e.giftA), gb = giftById(s, e.giftB);
          push('swap', `Final swap: ${nm(e.a)} took ${ga?.label} from ${nm(e.b)}, who got ${gb?.label}`);
          break;
        }
        case 'kept': push('kept', `Final swap: ${nm(e.playerId)} kept ${g?.label ?? 'their gift'}`); break;
        case 'playerLeft': push('left', `${nm(e.playerId)} left the party${e.giftId ? ` with ${g?.label}` : ''}`); break;
      }
    }
  }
  const holdings = s.players.map(p => {
    const g = giftHeldBy(s, p.id);
    return { name: p.name, gift: g ? cap(g.label) : null, steals: g?.steals ?? 0, locked: !!g?.locked, left: !!p.leftAt };
  });
  return {
    phase: s.phase, startedAt, endedAt, players: s.players.length, holdings,
    stats: computeStats(actions), timeline,
    totals: { players: s.players.length, gifts: s.gifts.length, steals },
  };
}

function dateLine(ms) {
  const d = new Date(ms || Date.now());
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

/** Plain text for texting. full=true adds the play-by-play. */
export function recapText(r, { full = false, title = 'GGA6 White Elephant' } = {}) {
  const out = [];
  out.push(`🎁 ${title}, ${dateLine(r.startedAt)}`);
  out.push(`${r.totals.players} players · ${r.totals.gifts} gifts · ${r.totals.steals} steal${r.totals.steals === 1 ? '' : 's'}`);
  out.push('');
  out.push('🏆 MISSION PASSED');
  for (const st of r.stats) out.push(`${titleCase(st.label)}: ${st.value}`);
  out.push('');
  out.push('🎄 WHO GOT WHAT');
  for (const h of r.holdings) out.push(`${h.name}: ${h.gift ?? '(nothing)'}${h.locked ? ' 🔒' : ''}${h.left ? ' (left early)' : ''}`);
  if (full && r.timeline.length) {
    out.push('');
    out.push('📜 PLAY-BY-PLAY');
    for (const t of r.timeline) out.push(`${t.time ? t.time + '  ' : ''}${t.text}`);
  }
  return out.join('\n');
}

function titleCase(s) { return s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase()); }
