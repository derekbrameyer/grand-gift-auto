// Event-sourced game store: an action log, replayed through the engine.
// Saves data/game.json atomically after every accepted action; rolling backups every 10 actions.
import fs from 'node:fs';
import path from 'node:path';
import { apply, initialState, replay, describe } from '../src/rules/engine.js';
import { upgradeSaveText } from '../src/rules/legacy.js';

export function atomicWrite(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, typeof data === 'string' ? data : JSON.stringify(data));
  fs.renameSync(tmp, file);
}

export class Store {
  constructor(file, { backupsDir, log = console } = {}) {
    this.file = file;
    this.backupsDir = backupsDir ?? path.join(path.dirname(file), 'backups');
    this.log = log;
    this.actions = [];
    this.meta = {}; // presentation state that survives restarts (joke decks, clip decks, chat, blip)
    this.state = initialState();
    this.load();
  }

  load() {
    try {
      const raw = JSON.parse(upgradeSaveText(fs.readFileSync(this.file, 'utf8')));
      this.actions = Array.isArray(raw.actions) ? raw.actions : [];
      this.meta = raw.meta && typeof raw.meta === 'object' ? raw.meta : {};
      const { state, skipped } = replay(this.actions);
      if (skipped.length) {
        this.log.warn(`[store] ${skipped.length} saved action(s) no longer apply and were dropped:`, skipped.map(x => x.error));
        const bad = new Set(skipped.map(x => x.action));
        this.actions = this.actions.filter(a => !bad.has(a));
      }
      this.state = state;
      this.log.log(`[store] loaded ${this.actions.length} actions from ${this.file} (phase ${state.phase})`);
    } catch (e) {
      if (e.code !== 'ENOENT') this.log.warn('[store] could not read game file, starting fresh:', e.message);
    }
  }

  save() {
    atomicWrite(this.file, { version: 1, savedAt: new Date().toISOString(), actions: this.actions, meta: this.meta });
    if (this.actions.length && this.actions.length % 10 === 0) this.backup();
  }

  backup(tag = '') {
    try {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      atomicWrite(path.join(this.backupsDir, `game-${stamp}${tag}.json`), { actions: this.actions, meta: this.meta });
      const files = fs.readdirSync(this.backupsDir).filter(f => f.startsWith('game-') && !f.includes('archived')).sort();
      for (const f of files.slice(0, Math.max(0, files.length - 30))) fs.unlinkSync(path.join(this.backupsDir, f));
    } catch (e) { this.log.warn('[store] backup failed:', e.message); }
  }

  /** Apply an action. Throws RuleError on an illegal action. Returns events. */
  dispatch(action) {
    const a = { ...action, at: action.at ?? Date.now() };
    const { state, events } = apply(this.state, a);
    this.actions.push(a);
    this.state = state;
    this.save();
    return events;
  }

  lastDescription() {
    if (!this.actions.length) return null;
    const prev = replay(this.actions.slice(0, -1)).state;
    return describe(prev, this.actions.at(-1));
  }

  /** Undo the last action. Returns the undone action or null. */
  undo() {
    if (!this.actions.length) return null;
    const undone = this.actions.pop();
    this.state = replay(this.actions).state;
    this.save();
    return undone;
  }

  /** Archive the current game and start an empty lobby. */
  newGame() {
    if (this.actions.length) this.backup('-archived');
    const keep = { clipDecks: this.meta.clipDecks, jokeDecks: this.meta.jokeDecks };
    // carry the house options over to the new lobby
    this.actions = this.actions.filter(a => a.type === 'setOption');
    this.meta = keep;
    this.state = replay(this.actions).state;
    this.save();
  }
}
