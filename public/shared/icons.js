// SVG icons.
export const GANGS = ['MALL SANTAS', 'GINGERBREAD MAFIA', 'RAIN-DEER', 'GREEN MEANIES', 'ELVES ANGELS'];
export const GANG_COLOR = { 'MALL SANTAS': '#e0393e', 'GINGERBREAD MAFIA': '#c9732c', 'RAIN-DEER': '#2aa7e0', 'GREEN MEANIES': '#a6cc1f', 'ELVES ANGELS': '#178f4f' };
export const GANG_TITLE = { 'MALL SANTAS': 'Mall Santas', 'GINGERBREAD MAFIA': 'Gingerbread Mafia', 'RAIN-DEER': 'Rain-deer', 'GREEN MEANIES': 'Green Meanies', 'ELVES ANGELS': 'Elves Angels' };
export const GANG_SLUG = g => g.toLowerCase().replace(/[^a-z]+/g, '-');
export const GOLD = '#ffc94a', PINK = '#ff4f9a', ICE = '#9fdcff', RED = '#ff5a5a', GREEN = '#5fd37a';

const GANG_PATHS = {
  'MALL SANTAS': '<path d="M4 18h16v3H4z" fill="C"/><path d="M6 18c0-8 5-13 11-12l2 6c-3-1-5 1-5 6z" fill="C"/><circle cx="19" cy="13" r="2.4" fill="C"/>',
  'GINGERBREAD MAFIA': '<circle cx="12" cy="5.5" r="3.5" fill="C"/><path d="M8 10h8l4 4-2 2-3-2v3l3 5h-3l-3-4-3 4H6l3-5v-3l-3 2-2-2z" fill="C"/>',
  'RAIN-DEER': '<path d="M8 21v-6M16 21v-6M6 15h12M8 15C5 11 4 7 5 3M5 7l-3-1M6 10l-3 1M16 15c3-4 4-8 3-12M19 7l3-1M18 10l3 1" stroke="C" stroke-width="2.2" fill="none" stroke-linecap="round"/>',
  'GREEN MEANIES': '<path d="M12 21C5 16 2 12 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 4-3 8-10 13z" fill="none" stroke="C" stroke-width="2.4"/><path d="M10 9l4 4M14 9l-4 4" stroke="C" stroke-width="2"/>',
  'ELVES ANGELS': '<path d="M12 12C9 6 5 4 1 5c2 1 3 3 3 5-1 0-2 1-2 2 3 0 5 1 6 3M12 12c3-6 7-8 11-7-2 1-3 3-3 5 1 0 2 1 2 2-3 0-5 1-6 3" stroke="C" stroke-width="2" fill="none" stroke-linejoin="round"/><circle cx="12" cy="15" r="3" fill="C"/>',
};

export function gangIcon(g, c = '#fff', s = 22) {
  const p = (GANG_PATHS[g] || '').replaceAll('"C"', `"${c}"`);
  return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
}

/** Gang tile content: the portrait image when present (assets/gangs/<slug>.png), else the glyph. */
const portraits = {};
export function setPortraits(map) { Object.assign(portraits, map); }
export function gangGlyph(g, c = '#fff', s = 22) {
  if (portraits[g]) return `<img src="${portraits[g]}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit">`;
  return gangIcon(g, c, s);
}
/** Probe for portrait images once at boot. */
export async function probePortraits() {
  try {
    const found = await (await fetch('/api/portraits', { cache: 'no-store' })).json();
    for (const g of GANGS) if (found[GANG_SLUG(g)]) portraits[g] = found[GANG_SLUG(g)];
  } catch {}
}

export const lockSvg = (c = '#fff', s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`;
export const shieldSvg = (c = '#fff', s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2.6" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/></svg>`;
export const giftSvg = (c = '#fff', s = 40, w = 2.2) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><rect x="3" y="9" width="18" height="12" rx="1.5"/><rect x="2" y="6" width="20" height="4" rx="1"/><path d="M12 6v15"/><path d="M12 6c-2-3-6-3-6-.5S10 6 12 6zM12 6c2-3 6-3 6-.5S14 6 12 6z"/></svg>`;
export const phoneSvg = (c = '#e8ecf2', s = 30) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4" stroke-linecap="round"/></svg>`;
export const checkSvg = (c = '#1b1f2a', s = 16) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="3.5" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>`;
export const navArrow = (s = 30) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l7 19-7-4-7 4z" fill="#fff"/></svg>`;
export const playSvg = (s = 64) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="rgba(255,255,255,0.8)"/></svg>`;

export function pips(n, { on = GOLD, off = 'rgba(255,255,255,0.22)', size = 16, gap = 6, max = 3 } = {}) {
  let s = '';
  for (let i = 0; i < max; i++) s += `<span class="pip" style="width:${size}px;height:${size}px;border-radius:50%;background:${i < n ? on : off};display:inline-block"></span>`;
  return `<span class="pips" style="display:inline-flex;gap:${gap}px;align-items:center">${s}</span>`;
}

function head(x, y, d, bg) {
  return `<div style="position:absolute;left:${x}px;top:${y}px;width:${d}px;height:${d}px;border-radius:50%;background:${bg};border:2.5px solid #12141c;overflow:hidden;box-sizing:border-box"><svg width="100%" height="100%" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="9.5" r="4.2" fill="rgba(255,255,255,0.92)"/><path d="M3.5 24c0-5 3.8-8.2 8.5-8.2s8.5 3.2 8.5 8.2z" fill="rgba(255,255,255,0.92)"/></svg></div>`;
}
export function groupAvatar() {
  return `<div style="position:relative;width:58px;height:50px;flex:none">${head(0, 0, 32, 'linear-gradient(135deg, #4c7dff, #2aa7e0)')}${head(26, 2, 32, 'linear-gradient(135deg, #a6cc1f, #178f4f)')}${head(12, 18, 34, 'linear-gradient(135deg, #ff4f9a, #f0603f)')}</div>`;
}

// phone app glyphs (gen5.admin_frame)
export const APP_GLYPH = {
  chat: '<path d="M4 5h16v11H9l-5 4z" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/>',
  gift: '<rect x="3" y="9" width="18" height="12" rx="1.5" fill="none" stroke="#fff" stroke-width="2.2"/><rect x="2" y="6" width="20" height="4" fill="#fff"/><path d="M12 6v15" stroke="#fff" stroke-width="2.2"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><circle cx="4" cy="6" r="1.6" fill="#fff"/><circle cx="4" cy="12" r="1.6" fill="#fff"/><circle cx="4" cy="18" r="1.6" fill="#fff"/>',
  undo: '<path d="M9 7L4 12l5 5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 12h10a6 6 0 0 1 0 12" fill="none" stroke="#fff" stroke-width="2.4" transform="translate(0 -4)"/>',
  book: '<path d="M4 4h7a3 3 0 0 1 3 3v13a3 3 0 0 0-3-3H4zM20 4h-3a3 3 0 0 0-3 3" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/>',
  naughty: '<rect x="5" y="3" width="14" height="18" rx="2" fill="#fff"/><path d="M8 8l3 3M11 8l-3 3M8 15l3 3M11 15l-3 3" stroke="#c62828" stroke-width="1.8" stroke-linecap="round"/><path d="M13 9.5h3M13 16.5h3" stroke="#c62828" stroke-width="1.8" stroke-linecap="round"/>',
  coal: '<path d="M4 15l3-6 5-2 5 3 3 6-4 4H8z" fill="#5b6070" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/><path d="M9 12l3 2 3-2" fill="none" stroke="#9aa0b0" stroke-width="1.2"/>',
  note: '<path d="M14 3v11.5a3.5 3.5 0 1 1-2-3.2V3h2c0 2 2 3.5 4 3.5v2.5c-1.5 0-3-.5-4-1.5" fill="#fff"/>',
  cup: '<path d="M6 8h11l-1.5 12h-8z" fill="#fff"/><path d="M5 6h13" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><path d="M13 6l2-3" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>',
  cam: '<rect x="3" y="7" width="18" height="13" rx="2.5" fill="#fff"/><rect x="8" y="4" width="8" height="4" rx="1" fill="#fff"/><circle cx="12" cy="13.5" r="3.6" fill="#6a6f7e"/>',
  flame: '<path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-3 0-6 1-9z" fill="#fff"/>',
  bell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4z" fill="#fff"/><circle cx="12" cy="21" r="2" fill="#fff"/><path d="M8 5L5 2M16 5l3-3" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>',
  nose: '<defs><radialGradient id="rn" cx="38%" cy="32%" r="70%"><stop offset="0" stop-color="#ff9a9a"/><stop offset="0.35" stop-color="#ff2a2a"/><stop offset="1" stop-color="#9e0000"/></radialGradient></defs><circle cx="12" cy="12" r="11" fill="#ff2a2a" opacity="0.25"/><circle cx="12" cy="12" r="8" fill="url(#rn)"/><ellipse cx="9.4" cy="8.8" rx="2.2" ry="1.4" fill="#fff" opacity="0.85"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" fill="#fff"/>',
  chart: '<path d="M3 17l5-5 4 3 7-8" fill="none" stroke="#3ddc84" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 7h4v4" fill="none" stroke="#3ddc84" stroke-width="2.4" stroke-linecap="round"/>',
  cake: '<rect x="4" y="11" width="16" height="9" rx="1.5" fill="#fff"/><path d="M4 14c2 1.5 4 1.5 5.3 0s4-1.5 5.4 0 4 1.5 5.3 0" fill="none" stroke="#8a5cf0" stroke-width="1.6"/><circle cx="9" cy="8" r="1.6" fill="#ff4f4f"/><circle cx="15" cy="8" r="1.6" fill="#3ddc84"/>',
  pin: '<path d="M12 22s7-7.5 7-12.5a7 7 0 0 0-14 0C5 14.5 12 22 12 22z" fill="#fff"/><circle cx="12" cy="9.5" r="2.6" fill="#34a853"/>',
  mail: '<rect x="3" y="6" width="18" height="13" rx="2" fill="#fff"/><path d="M3.5 7l8.5 6 8.5-6" fill="none" stroke="#2aa7e0" stroke-width="1.8"/>',
  gear: '<circle cx="12" cy="12" r="3.2" fill="none" stroke="#fff" stroke-width="2.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>',
  raid: '<circle cx="12" cy="12" r="8" fill="none" stroke="#fff" stroke-width="2.2"/><circle cx="12" cy="12" r="3" fill="#fff"/><path d="M12 1v5M12 18v5M1 12h5M18 12h5" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>',
};
export const appIcon = (g, s = 36) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${APP_GLYPH[g] || ''}</svg>`;

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Short pin label for a gift: "Ninja air fryer, 6 quart" -> "NINJA AIR FRYER" (first clause, max ~16 chars). */
export function shortGift(label) {
  const raw = String(label || '').replace(/[“”"]/g, '').trim();
  let s = raw.split(/[,(+]| with | for | printed | from /i)[0].trim();
  // drop sizes and counts ("30 oz", "6 quart", "$50")
  let words = s.split(/\s+/).filter(w => !/\d/.test(w) && !/^(oz|quart|qt|pack|pc|lb)s?$/i.test(w));
  if (!words.length) words = s.split(/\s+/);
  if (words.length > 2) words = words.slice(-2);
  s = words.join(' ');
  if (s.length > 18) {
    let t = '';
    for (const w of words) { if ((t + ' ' + w).trim().length > 18) break; t = (t + ' ' + w).trim(); }
    s = t || s.slice(0, 16);
  }
  return s.toUpperCase();
}
