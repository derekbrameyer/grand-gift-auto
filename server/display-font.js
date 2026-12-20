// The GTA-style display font (Pricedown) isn't ours to ship. Each host adds their own copy:
// either installed on the laptop (fonts.css tries local() first) or uploaded from the setup screen,
// which saves it under data/fonts/ so it survives app updates. A copy dropped in assets/fonts/ works too.
import fs from 'node:fs';
import path from 'node:path';

const NAMES = ['display.otf', 'display.ttf'];
const LEGACY = ['PricedownBlack.otf', 'Pricedown.otf', 'pricedown bl.ttf', 'Pricedown.ttf'];

export function displayFontPath(dataDir, root) {
  for (const n of NAMES) { const p = path.join(dataDir, 'fonts', n); if (fs.existsSync(p)) return p; }
  for (const n of LEGACY) { const p = path.join(root, 'assets', 'fonts', n); if (fs.existsSync(p)) return p; }
  return null;
}

/** 'otf' | 'ttf' | null from the file's first bytes. */
export function sniffFont(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  const tag = buf.subarray(0, 4);
  if (tag.toString('latin1') === 'OTTO') return 'otf';
  if (tag.equals(Buffer.from([0, 1, 0, 0])) || tag.toString('latin1') === 'true') return 'ttf';
  return null;
}

export function saveDisplayFont(dataDir, buf) {
  const kind = sniffFont(buf);
  if (!kind) throw new Error('That isn\u2019t an .otf or .ttf font file.');
  const dir = path.join(dataDir, 'fonts');
  fs.mkdirSync(dir, { recursive: true });
  for (const n of NAMES) fs.rmSync(path.join(dir, n), { force: true });
  fs.writeFileSync(path.join(dir, `display.${kind}`), buf);
  return kind;
}

export function removeDisplayFont(dataDir) {
  for (const n of NAMES) fs.rmSync(path.join(dataDir, 'fonts', n), { force: true });
}
