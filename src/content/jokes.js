// Joke picker: a shuffled deck per bucket, no repeats until the bucket is used up.
// Decks are plain JSON so the server can persist them in the game file.
import { rng, shuffle } from '../rules/engine.js';

export const GANG_TITLE = {
  'MALL SANTAS': 'Mall Santas', 'GINGERBREAD MAFIA': 'Gingerbread Mafia', 'RAIN-DEER': 'Rain-deer',
  'GREEN MEANIES': 'Green Meanies', 'ELVES ANGELS': 'Elves Angels',
};
const TITLE_GANG = Object.fromEntries(Object.entries(GANG_TITLE).map(([k, v]) => [v, k]));

export function makePicker(bank, decks = {}, seed = Date.now()) {
  const rand = rng(seed);
  const senders = bank.senders || {};

  function deck(bucket) {
    const lines = bank.lines[bucket] || [];
    let d = decks[bucket];
    if (!Array.isArray(d) || !d.length || d.some(i => i >= lines.length)) {
      d = decks[bucket] = shuffle(lines.map((_, i) => i), rand);
    }
    return d;
  }

  function fill(text, ctx) {
    let ok = true;
    const out = text.replace(/\{(\w+)\}/g, (m, k) => {
      const v = ctx[k];
      if (v === undefined || v === null || v === '') { ok = false; return m; }
      return String(v);
    });
    return ok ? out : null;
  }

  // Announcing who got what is Mrs. Claus's and Nick's job, never a gang's: lines that name the gift,
  // and any random-sender line in the gift-result buckets.
  const NAMES_GIFT = /\{gift[12]?\}/;
  const RESULT_BUCKETS = new Set(['open', 'steal', 'steal.lock', 'swapped', 'kept']);
  const isGang = name => !!TITLE_GANG[name] || !!GANG_TITLE[name];
  function sender(from, ctx, text = '', bucket = '') {
    if (!from) return null;
    const giftLine = NAMES_GIFT.test(text);
    const announce = giftLine || RESULT_BUCKETS.has(bucket);
    if (from === '{gang}') return giftLine ? null : (ctx.gang || null);
    if (from === '{any}') {
      const standing = (ctx.standing || Object.keys(TITLE_GANG).map(t => TITLE_GANG[t])).map(g => GANG_TITLE[g] || g);
      const pool = announce ? ['Mrs. Claus', 'Nick'] : ['Mrs. Claus', 'Nick', ...standing];
      return pool[Math.floor(rand() * pool.length)];
    }
    if (giftLine && isGang(from)) return null;
    return from;
  }

  /** Pick a line from a bucket. ctx: {player, thief, victim, gift, gang (title case), n, stash, count, ...}. */
  function pick(bucket, ctx = {}) {
    const lines = bank.lines[bucket];
    if (!lines?.length) return null;
    const d = deck(bucket);
    // take the first line in the deck whose placeholders can be filled
    for (let k = 0; k < d.length; k++) {
      const line = lines[d[k]];
      const text = fill(line.text, ctx);
      const from = sender(line.from, ctx, line.text, bucket);
      if (text && (from || !line.from)) {
        d.splice(k, 1);
        return { from, color: from ? colorOf(from) : null, text, bucket };
      }
    }
    // nothing fits in what's left: reshuffle once and try the whole bucket
    if (d.length < lines.length) {
      decks[bucket] = [];
      const fresh = deck(bucket);
      for (let k = 0; k < fresh.length; k++) {
        const line = lines[fresh[k]];
        const text = fill(line.text, ctx);
        const from = sender(line.from, ctx, line.text, bucket);
        if (text && (from || !line.from)) { fresh.splice(k, 1); return { from, color: from ? colorOf(from) : null, text, bucket }; }
      }
    }
    return null;
  }

  function colorOf(from) { return senders[from] || '#ff4f9a'; }

  return { pick, decks, colorOf, rand };
}
