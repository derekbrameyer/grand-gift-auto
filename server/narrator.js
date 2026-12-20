// Turns engine events into presentation: joke lines, name-card lines, chat entries, clips and the blip.
// Server-side, so joke and clip decks persist in the game file and every TV shows the same thing.
import fs from 'node:fs';
import { makePicker, GANG_TITLE } from '../src/content/jokes.js';
import { GANGS, giftById, playerById, giftHeldBy, rng } from '../src/rules/engine.js';
import { pickClip } from './clips.js';
import { pickBlip } from './spawn.js';

export const HOST_NAME = process.env.HOST_NAME || 'Santa';

export class Narrator {
  constructor({ jokesFile, meta, clips, log = console }) {
    this.log = log;
    this.meta = meta;
    this.clips = clips;
    this.rand = rng(Date.now() & 0xffffffff);
    this.loadBank(jokesFile);
    this.lastAddAt = 0;
    this.turnStartAt = Date.now();
    this.slowSent = false;
  }

  loadBank(file) {
    try { this.bank = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {
      this.log.warn('[jokes] could not load jokes.json:', e.message);
      this.bank = { senders: {}, lines: {} };
    }
    this.attach(this.meta);
  }

  /** Point at a (new) meta object, e.g. after New game. */
  attach(meta) {
    this.meta = meta;
    meta.jokeDecks ??= {};
    meta.clipDecks ??= {};
    meta.chat ??= [];
    this.picker = makePicker(this.bank, meta.jokeDecks, Date.now() & 0xffffffff);
    if (!meta.chat.length) this.seedChat();
  }

  seedChat() {
    this.meta.chat.push({ id: 1, kind: 'sys', text: `${HOST_NAME} started Claus Crew` });
    this.meta.chat.push({ id: 2, kind: 'msg', from: 'Mrs. Claus', color: '#ff4f9a', text: 'This is a free call from Mrs. Claus. The gangs took every gift in Yuletida. I need a crew.' });
  }

  chat(entry) {
    const c = this.meta.chat;
    entry.id = (c.at(-1)?.id || 0) + 1;
    entry.at = Date.now();
    c.push(entry);
    if (c.length > 80) c.splice(0, c.length - 80);
    return entry;
  }

  standing(state) { return GANGS.filter(g => !state.wipedOut.includes(g)); }

  joke(state, bucket, ctx) {
    if (!state.settings.jokes) return null;
    return this.picker.pick(bucket, { standing: this.standing(state), count: state.players.length, ...ctx });
  }
  line(bucket, ctx) {
    const l = this.picker.pick(bucket, ctx);
    return l ? l.text : null;
  }

  clip(state, event, gang) {
    const st = state.settings;
    if (!st.clips || !this.clips.length) return null;
    const chance = st.clipChance?.[event] ?? 1;
    if (this.rand() >= chance) return null;
    const c = pickClip(this.clips, this.meta.clipDecks, event, gang, this.rand);
    if (!c) return null;
    return { src: c.src, mode: c.mode || st.clipMode, audio: c.audio && st.clipSound, caption: c.caption };
  }

  /** Decorate events in place. prev = state before the action, state = after. */
  decorate(events, prev, state, ctx) {
    const nm = id => playerById(state, id)?.name ?? playerById(prev, id)?.name ?? '?';
    const gt = g => GANG_TITLE[g] || g;
    for (const e of events) {
      try { this.decorateOne(e, prev, state, ctx, nm, gt); } catch (err) { this.log.warn('[narrator]', err.message); }
    }
    return events;
  }

  decorateOne(e, prev, state, ctx, nm, gt) {
    switch (e.type) {
      case 'stashSpawned': {
        if (e.respawn) break;
        const name = nm(e.playerId);
        e.name = name;
        const g = giftById(state, e.giftId);
        e.stash = g?.stash;
        this.lastAddAt = Date.now();
        // merge consecutive adds into one system line ("Santa added Jen, Mike and Tyler")
        const last = this.meta.chat.at(-1);
        if (last?.kind === 'sys' && last.adds && Date.now() - last.at < 15000 && last.adds.length < 4) {
          last.adds.push(name);
          last.text = `${HOST_NAME} added ${joinNames(last.adds)}`;
          last.at = Date.now();
        } else {
          this.chat({ kind: 'sys', text: `${HOST_NAME} added ${name}`, adds: [name] });
        }
        if (state.phase === 'lobby') {
          if (this.rand() < 0.5) {
            const j = this.joke(state, 'lobby.join', { player: name, gang: gt(e.gang) });
            if (j) e.chatLine = this.chat({ kind: 'msg', from: j.from, color: j.color, text: j.text, delay: 900 });
          }
        } else {
          e.joke = this.joke(state, 'lobby.join', { player: name, gang: gt(e.gang) });
        }
        break;
      }
      case 'playerLeft': {
        e.name = nm(e.playerId);
        this.chat({ kind: 'sys', text: `${e.name} left${e.giftId ? ' with their gift' : ''}` });
        break;
      }
      case 'phase': {
        if (e.to === 'raids') e.joke = this.joke(state, 'game.start', {});
        if (e.to === 'recap') { e.joke = this.joke(state, 'recap', {}); e.clip = this.clip(state, 'recap', null); }
        break;
      }
      case 'turnStart': {
        e.name = nm(e.playerId);
        const bucket = e.final ? 'card.final' : e.robbed ? 'card.robbed' : e.first ? 'card.first' : 'card.turn';
        e.cardLine = this.line(bucket, { player: e.name }) || '';
        if (e.final) e.joke = this.joke(state, 'final.start', { player: e.name });
        else if (!e.robbed && !e.first && this.rand() < 0.4) e.joke = this.joke(state, 'turn', { player: e.name, n: e.turn });
        const b = pickBlip({ state, map: ctx.map, grid: ctx.grid, rand: this.rand });
        this.meta.blip = { playerId: e.playerId, x: b.x, y: b.y };
        e.blip = { ...this.meta.blip };
        this.turnStartAt = Date.now();
        this.slowSent = false;
        break;
      }
      case 'raidStart': {
        const g = giftById(state, e.giftId);
        e.name = nm(e.playerId); e.stash = g.stash; e.gang = g.gang;
        if (e.random) e.joke = this.joke(state, 'raid.random', { player: e.name, stash: g.stash, gang: gt(g.gang) });
        e.clip = this.clip(state, 'raid', g.gang);
        e.flavor = flavor(g.gang, g.stash, this.rand);
        break;
      }
      case 'secured': {
        const g = giftById(state, e.giftId);
        e.name = nm(e.playerId); e.label = g.label; e.stash = g.stash;
        e.joke = this.joke(state, 'open', { player: e.name, gift: g.label, gang: gt(g.gang), stash: g.stash });
        e.clip = this.clip(state, 'secured', g.gang);
        break;
      }
      case 'stolen': {
        const g = giftById(state, e.giftId);
        e.thief = nm(e.to); e.victim = nm(e.from); e.label = g.label; e.gang = g.gang;
        e.joke = this.joke(state, e.locked ? 'steal.lock' : 'steal', { thief: e.thief, victim: e.victim, gift: g.label, n: e.steals, gang: gt(g.gang), player: e.thief });
        e.clip = this.clip(state, e.locked ? 'locked' : 'stolen', g.gang) || (e.locked ? this.clip(state, 'stolen', g.gang) : null);
        break;
      }
      case 'wipedOut': {
        const j = this.joke(state, 'wiped', { gang: gt(e.gang) });
        e.joke = j;
        e.clip = this.clip(state, 'wipedOut', e.gang);
        break;
      }
      case 'swapped': {
        const ga = giftById(state, e.giftA), gb = giftById(state, e.giftB);
        e.nameA = nm(e.a); e.nameB = nm(e.b); e.labelA = ga.label; e.labelB = gb.label;
        e.joke = this.joke(state, 'swapped', { thief: e.nameA, victim: e.nameB, player1: e.nameA, gift1: ga.label, player2: e.nameB, gift2: gb.label, player: e.nameA, gift: ga.label });
        e.clip = this.clip(state, 'swapped', null);
        break;
      }
      case 'kept': {
        const g = giftHeldBy(state, e.playerId);
        e.name = nm(e.playerId); e.label = g?.label ?? '';
        e.line = this.line('kept', { player: e.name, gift: e.label }) || `${e.name} keeps ${e.label}`;
        break;
      }
    }
  }

  undone(state, desc) {
    const e = { type: 'undone', desc };
    if (this.rand() < 0.3) e.joke = this.joke(state, 'undo', {});
    return e;
  }

  /** Called every few seconds. Returns a chat entry (lobby) or a banner event (deciding.slow), or null. */
  tick(state) {
    const now = Date.now();
    if (state.phase === 'lobby' && state.settings.jokes) {
      this.nextIdle ??= now + 20000 + this.rand() * 20000;
      if (now >= this.nextIdle) {
        this.nextIdle = now + 20000 + this.rand() * 20000;
        if (now - this.lastAddAt < 20000) return null;
        const j = this.joke(state, 'lobby.idle', {});
        if (j) return { chat: this.chat({ kind: 'msg', from: j.from, color: j.color, text: j.text }) };
      }
    }
    if (state.phase === 'raids' && !state.pending && !this.slowSent && now - this.turnStartAt > 45000) {
      this.slowSent = true;
      const name = playerById(state, state.activePlayerId)?.name;
      const j = this.joke(state, 'deciding.slow', { player: name });
      if (j) return { event: { type: 'chatter', joke: j } };
    }
    return null;
  }
}

function joinNames(a) { return a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1); }

const FLAVOR = {
  'MALL SANTAS': ['keeps this one behind the food court', 'stashed it in a photo-booth sleigh', 'guards it with forty identical beards'],
  'GINGERBREAD MAFIA': ['keeps this one behind the bakery ovens', 'hid it under a pallet of gumdrops', 'runs this one out of a frosting warehouse'],
  'RAIN-DEER': ['keeps this one in a hayloft full of lasers', 'hid it on the roof, obviously', 'parks this one behind the stables'],
  'GREEN MEANIES': ['keeps this one up the mountain', 'stuffed it in a bag marked NOT STOLEN', 'guards it with a very small dog'],
  'ELVES ANGELS': ['keeps this one in the clubhouse garage', 'chained it to a candy-cane chopper', 'runs this one out of the workshop basement'],
};
export function flavor(gang, stash, rand = Math.random) {
  const list = FLAVOR[gang] || ['keeps this one hidden'];
  return list[Math.floor(rand() * list.length)];
}
