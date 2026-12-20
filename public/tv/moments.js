// The moment queue: the ONLY thing that plays timed presentation on the TV.
// Moments play one at a time; Space / remote Skip ends the current one; fast=1 jumps each to its end.
// In demo mode with freeze=true, the last moment stops at its hold point and sets window.__ready.

export class Moments {
  constructor({ fast = false, freeze = false } = {}) {
    this.q = [];
    this.fast = fast;
    this.freeze = freeze;
    this.speed = 1; // 0.5 when momentSpeed = 'fast'
    this.current = null;
    this.running = false;
    this.idleWaiters = [];
    this.onIdle = () => {};
  }

  /** push(kind, run(ctx), {skippable}) */
  push(kind, run, opts = {}) {
    this.q.push({ kind, run, skippable: opts.skippable !== false });
    this.pump();
  }
  get busy() { return this.running || this.q.length > 0; }

  skip() {
    if (this.current && this.current.skippable) this.current.skip();
  }
  /** Drop everything queued and end the current moment (undo / new game). */
  clear() {
    this.q.length = 0;
    if (this.current) this.current.skip(true);
  }
  idle() { return this.busy ? new Promise(r => this.idleWaiters.push(r)) : Promise.resolve(); }

  async pump() {
    if (this.running) return;
    this.running = true;
    while (this.q.length) {
      const m = this.q.shift();
      const isLast = this.q.length === 0;
      const ctx = this.makeCtx(m, isLast);
      this.current = ctx;
      try { await m.run(ctx); } catch (e) { console.error('[moment]', m.kind, e); }
      this.current = null;
    }
    this.running = false;
    if (this.freeze) window.__ready = true;
    this.onIdle();
    const w = this.idleWaiters.splice(0);
    w.forEach(r => r());
  }

  makeCtx(m, isLast) {
    const self = this;
    const timers = new Set();
    const ctx = {
      kind: m.kind,
      skippable: m.skippable,
      skipped: false,
      aborted: false,
      instant: () => self.fast || ctx.skipped,
      skip(abort = false) {
        ctx.skipped = true;
        if (abort) ctx.aborted = true;
        for (const t of timers) { clearTimeout(t.id); t.resolve(); }
        timers.clear();
      },
      /** wait ms (scaled by moment speed); resolves at once when fast or skipped */
      wait(ms) {
        if (ctx.instant() || ms <= 0) return Promise.resolve();
        return new Promise(resolve => {
          const t = { resolve };
          t.id = setTimeout(() => { timers.delete(t); resolve(); }, ms * self.speed);
          timers.add(t);
        });
      },
      /** a hold: the moment's settled state. In demo freeze mode the last moment stops here. */
      hold(ms) {
        if (self.freeze && isLast && self.q.length === 0) {
          window.__ready = true;
          return new Promise(() => {});
        }
        return ctx.wait(ms);
      },
      /** wait for a promise, but end early on skip */
      race(p) {
        if (ctx.instant()) return Promise.resolve();
        return new Promise(resolve => {
          const t = { resolve };
          timers.add(t);
          Promise.resolve(p).then(() => { timers.delete(t); resolve(); }, () => { timers.delete(t); resolve(); });
        });
      },
    };
    return ctx;
  }
}
