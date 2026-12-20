// Spawn selection and random spots for the player blip. Runs on the server before apply().
import { GANGS } from '../src/rules/engine.js';

/** World rect of the footprint, minus nothing. */
export function footprintRect(fp) {
  const w = 1920 / fp.zoom, h = 1080 / fp.zoom;
  return { x0: fp.cx - w / 2, y0: fp.cy - h / 2, x1: fp.cx + w / 2, y1: fp.cy + h / 2, w, h };
}

/** Is (x,y) inside the footprint and outside the top-bar zone and the bottom-right chat zone? */
export function inPlayArea(fp, x, y, { pad = 30, phone = false } = {}) {
  const r = footprintRect(fp);
  const z = fp.zoom;
  const sx = (x - r.x0) * z, sy = (y - r.y0) * z; // stage px
  if (sx < pad || sy < 88 + pad || sx > 1920 - pad || sy > 1080 - pad) return false;
  if (sx > 1920 - 540 - pad && sy > 1080 - 200 - pad) return false; // chat banner corner
  if (phone && sx > 1440) return false;
  return true;
}

function dist2(a, b) { return (a.x - b.x) ** 2 + (a.y - b.y) ** 2; }

function nearestHood(map, x, y) {
  let best = null, bd = Infinity;
  for (const l of map.labels || []) {
    if (l.tier !== 'hood' && l.tier !== 'dist') continue;
    const d = (l.x - x) ** 2 + (l.y - y) ** 2;
    if (d < bd) { bd = d; best = l; }
  }
  if (!best) return 'Yuletida';
  return best.text.replace(/\w\S*/g, w => w[0].toUpperCase() + w.slice(1).toLowerCase());
}

function balancedGang(state, rand) {
  const counts = Object.fromEntries(GANGS.map(g => [g, 0]));
  for (const g of state.gifts) if (!g.opened) counts[g.gang]++;
  const min = Math.min(...Object.values(counts));
  const pool = GANGS.filter(g => counts[g] === min);
  return pool[Math.floor(rand() * pool.length)];
}

/**
 * Pick a spawn for a new stash house: { x, y, gang, spotId, name }.
 * exclude: gift id being re-rolled (its own spot doesn't count as taken, but it won't be picked again).
 */
export function pickSpawn({ state, map, grid, rand, exclude = null }) {
  const s = state.settings;
  const fp = map.footprint;
  const used = new Set(state.gifts.filter(g => g.id !== exclude && g.spotId).map(g => g.spotId));
  const current = exclude ? state.gifts.find(g => g.id === exclude) : null;
  const unopenedCount = Object.fromEntries(GANGS.map(g => [g, 0]));
  for (const g of state.gifts) if (!g.opened && g.id !== exclude) unopenedCount[g.gang]++;
  const turfGang = (x, y) => { const t = grid.turfAt(x, y); return t ? GANGS[t - 1] : null; };

  if (s.useSpawnSpots) {
    let free = (map.spawns || []).filter(sp => !used.has(sp.id) && sp.id !== current?.spotId && inPlayArea(fp, sp.x, sp.y, { pad: 0 }));
    if (free.length) {
      if (s.spawnInTurf) {
        // prefer spots whose turf gang has the fewest stash houses (unclaimed spots count as the global minimum)
        const score = sp => { const g = turfGang(sp.x, sp.y); return g ? unopenedCount[g] : Math.min(...Object.values(unopenedCount)); };
        const best = Math.min(...free.map(score));
        free = free.filter(sp => score(sp) === best);
      }
      const sp = free[Math.floor(rand() * free.length)];
      const tg = turfGang(sp.x, sp.y);
      return { x: sp.x, y: sp.y, gang: s.spawnInTurf && tg ? tg : balancedGang(state, rand), spotId: sp.id, name: sp.name || `${nearestHood(map, sp.x, sp.y)} Safehouse` };
    }
  }
  // random land point inside the footprint, away from other pins
  const r = footprintRect(fp);
  const pins = state.gifts.filter(g => g.id !== exclude);
  let best = null;
  for (let tries = 0; tries < 600; tries++) {
    const x = r.x0 + rand() * r.w, y = r.y0 + rand() * r.h;
    if (!inPlayArea(fp, x, y, { pad: 40 }) || !grid.isLand(x, y)) continue;
    const p = { x, y };
    const near = pins.length ? Math.min(...pins.map(g => dist2(g, p))) : Infinity;
    if (near >= 60 * 60 / (fp.zoom * fp.zoom) * 1.0 && near >= 3600) { best = p; break; }
    if (!best || near > best.near) best = { ...p, near };
  }
  if (!best) best = { x: fp.cx, y: fp.cy };
  const x = Math.round(best.x), y = Math.round(best.y);
  const tg = turfGang(x, y);
  return { x, y, gang: s.spawnInTurf && tg ? tg : balancedGang(state, rand), spotId: null, name: `${nearestHood(map, x, y)} Safehouse` };
}

/** A random spot for the player blip: land, in the play area, not under the phone, away from pins. */
export function pickBlip({ state, map, grid, rand }) {
  const fp = map.footprint;
  const r = footprintRect(fp);
  let best = null;
  for (let tries = 0; tries < 500; tries++) {
    const x = r.x0 + rand() * r.w, y = r.y0 + rand() * r.h;
    if (!inPlayArea(fp, x, y, { pad: 120, phone: true }) || !grid.isLand(x, y)) continue;
    const near = state.gifts.length ? Math.min(...state.gifts.map(g => dist2(g, { x, y }))) : Infinity;
    if (near > 130 * 130) return { x: Math.round(x), y: Math.round(y) };
    if (!best || near > best.near) best = { x: Math.round(x), y: Math.round(y), near };
  }
  return best ? { x: best.x, y: best.y } : { x: fp.cx, y: fp.cy };
}
