// Drop-in video clips: manifest + folder scan, per-event shuffled decks, gang matching.
import fs from 'node:fs';
import path from 'node:path';
import { shuffle } from '../src/rules/engine.js';

export const CLIP_EVENTS = ['raid', 'secured', 'stolen', 'locked', 'wipedOut', 'swapped', 'recap'];

function scan(dir, base = dir) {
  let out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out = out.concat(scan(p, base));
    else if (/\.(mp4|webm|mov|m4v)$/i.test(e.name)) out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out;
}

export function loadClips(dir, log = console) {
  let manifest = [];
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'clips.json'), 'utf8'));
    manifest = Array.isArray(raw) ? raw : [];
  } catch (e) {
    if (e.code !== 'ENOENT') log.warn('[clips] clips.json is not valid JSON:', e.message);
  }
  let files = [];
  try { files = scan(dir); } catch {}
  const listed = new Set(manifest.map(c => c.file));
  for (const f of files) if (!listed.has(f)) log.warn(`[clips] ${f} is in the folder but not in clips.json (it won't play)`);
  const clips = [];
  for (const c of manifest) {
    if (!c || typeof c.file !== 'string') continue;
    if (!files.includes(c.file)) { log.warn(`[clips] clips.json lists ${c.file} but the file is missing`); continue; }
    const events = (c.events || []).filter(e => CLIP_EVENTS.includes(e));
    if (!events.length) { log.warn(`[clips] ${c.file} has no known events`); continue; }
    clips.push({
      file: c.file, src: `/assets/clips/${c.file}`, events, gangs: (c.gangs || []).map(g => String(g).toUpperCase()),
      audio: c.audio !== false, weight: Math.max(1, Math.round(c.weight || 1)), mode: c.mode === 'pip' ? 'pip' : null, caption: c.caption || null,
    });
  }
  if (clips.length) log.log(`[clips] ${clips.length} clip(s) ready`);
  return clips;
}

/**
 * Pick a clip for an event. Prefers gang-specific matches. decks: { [event|gang]: [file...] } persisted.
 * Returns the clip or null.
 */
export function pickClip(clips, decks, event, gang, rand) {
  const match = clips.filter(c => c.events.includes(event));
  if (!match.length) return null;
  const specific = gang ? match.filter(c => c.gangs.includes(gang)) : [];
  const pool = specific.length ? specific : match.filter(c => !c.gangs.length || (gang && c.gangs.includes(gang)));
  if (!pool.length) return null;
  const key = `${event}|${specific.length ? gang : '*'}`;
  let deck = decks[key];
  const files = pool.map(c => c.file);
  if (!Array.isArray(deck)) deck = [];
  deck = deck.filter(f => files.includes(f));
  if (!deck.length) {
    const weighted = pool.flatMap(c => Array(c.weight).fill(c.file));
    deck = shuffle(weighted, rand);
  }
  const file = deck.shift();
  decks[key] = deck;
  return pool.find(c => c.file === file) || null;
}
