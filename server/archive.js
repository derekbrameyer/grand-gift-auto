// Saves a finished game to data/games/<start time>/: the action log (replayable), recap.txt and a
// self-contained recap.html (fonts and logo inlined, so it opens anywhere and screenshots cleanly).
import fs from 'node:fs';
import path from 'node:path';
import { atomicWrite } from './store.js';
import { buildRecap, recapText } from '../src/rules/recap.js';

const GANG_COLOR = { 'MALL SANTAS': '#ff5a5a', 'GINGERBREAD MAFIA': '#e08a45', 'RAIN-DEER': '#2aa7e0', 'GREEN MEANIES': '#a6cc1f', 'ELVES ANGELS': '#3fbf7a' };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Folder name for a game: its start time, local, e.g. 2026-12-18_2012. */
export function gameStamp(actions) {
  const start = actions.find(a => a.type === 'startGame')?.at ?? actions[0]?.at ?? Date.now();
  const d = new Date(start), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
}

let fontCss = null;
function inlineFonts(root) {
  if (fontCss !== null) return fontCss;
  const f = (file, family, weight = 400, fmt = 'truetype') => {
    try { return `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/${fmt === 'opentype' ? 'otf' : 'ttf'};base64,${fs.readFileSync(path.join(root, 'assets/fonts', file)).toString('base64')}) format('${fmt}')}`; } catch { return ''; }
  };
  fontCss = [
    // Pricedown is never inlined: this page gets shared, and the font's license doesn't allow that.
    "@font-face{font-family:'Pricedown';src:local('Pricedown Black'),local('Pricedown-Black'),local('Pricedown Bl'),local('Pricedown')}", f('Anton-Regular.ttf', 'Anton'), f('KaushanScript-Regular.ttf', 'Kaushan Script'),
    f('BarlowSemiCondensed-Medium.ttf', 'Barlow Semi Condensed', 500), f('BarlowSemiCondensed-Bold.ttf', 'Barlow Semi Condensed', 700),
  ].join('\n');
  return fontCss;
}
function logo(root) {
  try { return `data:image/png;base64,${fs.readFileSync(path.join(root, 'assets/img/GGA6_logo_cropped.png')).toString('base64')}`; } catch { return null; }
}

export function recapHtml(r, root) {
  const date = new Date(r.startedAt || Date.now()).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const lg = logo(root);
  const tiles = r.stats.map(s => `<div class="tl" style="--c:${s.gang ? GANG_COLOR[s.gang] : s.color}"><b>${esc(s.label)}</b><span>${esc(s.value)}</span></div>`).join('');
  const rows = r.holdings.map(h => `<div class="rr"><b>${esc(h.name)}</b><span>${esc(h.gift ?? '(nothing)')}</span>${h.locked ? '<i title="locked">🔒</i>' : ''}${h.left ? '<em>left early</em>' : ''}</div>`).join('');
  const KIND = { open: '#ffc94a', steal: '#ff5a5a', swap: '#ff4f9a', kept: '#ffc94a', wiped: '#8b93a7', start: '#3fbf7a', phase: '#9fdcff', left: '#8b93a7' };
  const tl = r.timeline.map(t => `<li style="--k:${KIND[t.kind] || '#8b93a7'}"><time>${esc(t.time)}</time><span>${esc(t.text)}</span></li>`).join('');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>GGA6 recap · ${esc(date)}</title>
<style>
${inlineFonts(root)}
*{box-sizing:border-box}
body{margin:0;background:#0d1018;color:#e8ecf2;font:500 18px/1.4 'Barlow Semi Condensed',system-ui,sans-serif}
.wrap{max-width:1200px;margin:0 auto;padding:48px 40px 64px}
header{display:flex;align-items:center;gap:28px;margin-bottom:8px}
header img{height:96px}
.mp{font:400 44px/1.1 'Kaushan Script',cursive;color:#ffc94a}
.date{color:#8b93a7;letter-spacing:2px;text-transform:uppercase;font-weight:700;font-size:16px}
h1{font:400 76px/1 Anton,Impact,sans-serif;letter-spacing:2px;margin:18px 0 10px}
.tot{color:#8b93a7;font-weight:700;letter-spacing:2px;text-transform:uppercase;margin-bottom:34px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px;margin:0 0 44px}
.tl{background:rgba(255,255,255,.06);border-left:5px solid var(--c);padding:16px 18px;display:flex;flex-direction:column;gap:8px}
.tl b{font-weight:700;font-size:15px;letter-spacing:3px;color:#ffc94a}
.tl span{font-weight:700;font-size:24px;line-height:1.15;color:#fff}
h2{font:400 34px/1 Anton,Impact,sans-serif;letter-spacing:1.5px;margin:0 0 16px;color:#fff}
.rows{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));column-gap:40px;margin-bottom:48px}
.rr{display:flex;align-items:baseline;gap:14px;padding:10px 0;border-bottom:1px solid rgba(255,255,255,.08)}
.rr b{color:#ff4f9a;text-transform:uppercase;font-weight:700;font-size:20px;width:150px;flex:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rr span{flex:1;font-size:19px;color:#fff}
.rr i{font-style:normal}.rr em{color:#8b93a7;font-size:14px}
ol{list-style:none;margin:0;padding:0;border-left:3px solid rgba(255,255,255,.1)}
li{position:relative;display:flex;gap:16px;padding:7px 0 7px 22px}
li::before{content:'';position:absolute;left:-8px;top:14px;width:13px;height:13px;border-radius:50%;background:var(--k)}
li time{color:#8b93a7;width:76px;flex:none;font-variant-numeric:tabular-nums}
footer{margin-top:48px;color:#59607a;font-size:14px}
</style></head><body><div class="wrap">
<header>${lg ? `<img src="${lg}" alt="GGA6">` : ''}<div><div class="mp">Mission passed</div><div class="date">${esc(date)}</div></div></header>
<h1>WHO CONTROLS YULETIDA</h1>
<div class="tot">${r.totals.players} players · ${r.totals.gifts} gifts · ${r.totals.steals} steal${r.totals.steals === 1 ? '' : 's'}</div>
<div class="tiles">${tiles}</div>
<h2>WHO GOT WHAT</h2>
<div class="rows">${rows}</div>
<h2>PLAY-BY-PLAY</h2>
<ol>${tl}</ol>
<footer>Grand Gift Auto 6 · saved by the GGA6 host app</footer>
</div></body></html>`;
}

/** Write the archive for the current game. Returns the folder. Safe to call again (overwrites). */
export function archiveGame({ dataDir, root, actions, meta, log = console }) {
  const dir = path.join(dataDir, 'games', gameStamp(actions));
  try {
    const r = buildRecap(actions);
    atomicWrite(path.join(dir, 'game.json'), { version: 1, savedAt: new Date().toISOString(), actions, meta });
    atomicWrite(path.join(dir, 'recap.json'), JSON.stringify(r, null, 2));
    atomicWrite(path.join(dir, 'recap.txt'), recapText(r, { full: true }) + '\n');
    atomicWrite(path.join(dir, 'recap.html'), recapHtml(r, root));
    log.log(`[archive] game saved to ${dir}`);
  } catch (e) { log.warn('[archive] could not save the game:', e.message); }
  return dir;
}

export function listGames(dataDir) {
  try { return fs.readdirSync(path.join(dataDir, 'games')).filter(d => fs.existsSync(path.join(dataDir, 'games', d, 'game.json'))).sort(); } catch { return []; }
}
