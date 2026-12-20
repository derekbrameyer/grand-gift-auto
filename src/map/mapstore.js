// Load / save data/map.json. Everything the editor changes; it loads over the base world.
import fs from 'node:fs';
import { DEFAULT_TIERS, DEFAULT_LABELS, DEFAULT_SPAWNS, DEFAULT_FOOTPRINT, W, H } from './world.js';
import { atomicWrite } from '../../server/store.js';
import { upgradeSaveText } from '../rules/legacy.js';

export function defaultMap() {
  return {
    version: 1,
    world: { w: W, h: H, seed: 1218, cell: 8 },
    terrain: '',
    turf: '',
    tiers: structuredClone(DEFAULT_TIERS),
    labels: structuredClone(DEFAULT_LABELS),
    footprint: { ...DEFAULT_FOOTPRINT },
    spawns: structuredClone(DEFAULT_SPAWNS),
  };
}

/** Make any loaded object a valid map (missing fields from the defaults). */
export function normalizeMap(m) {
  const d = defaultMap();
  if (!m || typeof m !== 'object') return d;
  // only known keys survive, so a bad editor message can't add junk to map.json
  const out = { ...d };
  for (const k of Object.keys(d)) if (Object.hasOwn(m, k)) out[k] = m[k];
  const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  out.world = { ...d.world, ...obj(m.world) };
  out.footprint = { ...d.footprint, ...obj(m.footprint) };
  out.footprint.zoom = Math.max(0.5, Math.min(3, Number(out.footprint.zoom) || 1));
  for (const k of ['tiers', 'labels', 'spawns']) if (!Array.isArray(out[k])) out[k] = d[k];
  if (typeof out.terrain !== 'string') out.terrain = '';
  if (typeof out.turf !== 'string') out.turf = '';
  return out;
}

export function loadMap(file, log = console) {
  try {
    return normalizeMap(JSON.parse(upgradeSaveText(fs.readFileSync(file, 'utf8'))));
  } catch (e) {
    if (e.code !== 'ENOENT') log.warn('[map] could not read map file, using defaults:', e.message);
    const m = defaultMap();
    try { atomicWrite(file, JSON.stringify(m, null, 1)); } catch {}
    return m;
  }
}

export function saveMap(file, map) {
  atomicWrite(file, JSON.stringify(normalizeMap(map), null, 1));
}
