// Renames kept for saves made by older versions, applied to the raw JSON text before parsing.
const RENAMES = [['GRINCH GANG', 'GREEN MEANIES'], ['Grinch Gang', 'Green Meanies']];

/** Read a saved JSON file's text with old gang names brought up to date. */
export function upgradeSaveText(text) {
  for (const [from, to] of RENAMES) text = text.split(from).join(to);
  return text;
}
