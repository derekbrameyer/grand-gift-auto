// The TV director: renders persistent UI from the latest view (commit) and turns server events into moments.
import { GANG_COLOR, GANG_TITLE, esc, GOLD, RED, PINK, shortGift } from '/shared/icons.js';
import { stashCardProps, giftCardProps } from './hud/location-card.js';
import { stealExtra } from './hud/banner.js';
import { appDef } from './hud/phone.js';
import { pips } from '/shared/icons.js';

export class Director {
  constructor(c, moments, { host = null } = {}) {
    this.c = c; // components
    this.m = moments;
    this.host = host;
    this.view = null;
    this.ui = {};
    this.chatIds = null;
    this.camMode = null;
    this.flavors = {};
    moments.onIdle = () => { if (this.pendingCommit) { const p = this.pendingCommit; this.pendingCommit = null; this.commit(p.view, p.ui); } };
  }

  // ---------- inputs ----------
  onState(view, ui) {
    if (this.m.busy) { this.pendingCommit = { view, ui: ui || this.ui }; return; }
    this.commit(view, ui || this.ui);
  }
  onUi(ui) {
    this.ui = ui;
    if (!this.m.busy && this.view) this.commit(this.view, ui);
    else if (this.pendingCommit) this.pendingCommit.ui = ui;
    else if (this.view) this.renderPhone(this.view, ui), this.renderCard(this.view, ui), this.c.qr?.(ui.qr, ui.qrVersion);
  }
  onEvents(events, view, ui) {
    const prev = this.view;
    if (events.some(e => e.type === 'undone' || e.type === 'newGame')) {
      this.m.clear();
      this.c.banner.hide(); this.c.nameCard.hide(); this.c.clip.hide(); this.c.chat.clear();
      this.setDim(0); this.c.worldEl.classList.remove('desat');
      if (events[0].type === 'undone') {
        this.c.toast.show('Rewinding\u2026', { ms: 1500 });
        this.c.worldEl.classList.remove('rewind'); void this.c.worldEl.offsetWidth; this.c.worldEl.classList.add('rewind');
        if (events[0].joke) setTimeout(() => this.c.chat.push(events[0].joke), 800);
      }
      this.pendingCommit = null;
      this.commit(view, ui);
      return;
    }
    this.queueEvents(events, view, ui, prev);
    // the last thing a batch does is commit its view
    this.m.push('commit', async () => this.commit(view, ui), { skippable: false });
  }

  // ---------- persistent render ----------
  commit(view, ui = this.ui) {
    const first = !this.view;
    this.view = view;
    this.ui = ui;
    const { c } = this;
    const s = view.settings || {};
    this.m.speed = s.momentSpeed === 'fast' ? 0.5 : 1;
    const active = view.active;
    c.topbar.render({
      turnLabel: view.phase === 'raids' ? `TURN ${view.turn}` : view.phase === 'finalSwap' ? 'FINAL SWAP' : '',
      picker: ['raids', 'finalSwap'].includes(view.phase) ? active?.name : '',
      gold: view.phase === 'finalSwap', counts: view.counts, wiped: view.wipedOut, unread: !!ui.unread, noAnim: first,
    });
    c.mv.setOpts({ wipedGrey: s.wipedTurfGrey ? view.wipedOut : [] });
    c.pins.render(view.gifts, { targeted: view.pending?.giftId });
    // blip
    if (['raids', 'finalSwap'].includes(view.phase) && !view.pending && view.blip && active && view.blip.playerId === active.id) c.blip.render({ name: active.name, x: view.blip.x, y: view.blip.y });
    else c.blip.hide();
    this.renderPhone(view, ui);
    this.renderCard(view, ui);
    // recap
    if (view.phase === 'recap') {
      c.recap.show({ rows: this.recapRows(view), stats: view.stats || [] }, { animate: !this.recapShown });
      this.recapShown = true;
      this.setDim(0.55);
    } else {
      c.recap.hide(); this.recapShown = false;
      this.setDim(0);
    }
    c.worldEl.classList.remove('desat');
    c.qr?.(ui.qr, ui.qrVersion);
    c.editor?.(ui.editor, view);
    this.host?.render(view, ui);
    this.placeCamera(view);
  }

  recapRows(view) {
    return view.players.map(p => {
      const g = view.gifts.find(x => x.opened && x.holderId === p.id);
      return { name: p.left ? `${p.name}` : p.name, gift: g ? g.label : '\u2014', locked: !!(g && (g.locked || g.holderLeft)) };
    });
  }

  renderPhone(view, ui) {
    const { phone, chat } = this.c;
    let app = ui.phoneApp;
    if (app && appDef(app)?.remoteOnly && !(this.host && this.host.orderUnlocked)) app = 'home';
    if (!app && view.phase === 'lobby') app = 'claus-crew';
    const props = { view, ui, host: this.host?.phoneHost(), prevChatIds: this.chatIds, unread: 0, demoClock: this.demoClock };
    if (app) {
      if (phone.isOpen && phone.appId === app) phone.update(props); else phone.open(app, props);
    } else phone.close();
    this.chatIds = new Set((view.chat || []).map(m => m.id));
    chat.phoneOpen(!!app);
  }

  renderCard(view, ui) {
    const { card } = this.c;
    if (view.pending) {
      const g = view.gifts.find(x => x.id === view.pending.giftId);
      if (g) {
        card.show({ ...stashCardProps(g, { targeted: true, picker: view.active?.name, flavor: this.flavors[g.id] }), side: 'left', progress: 1 });
        this.host?.raidInput(card, g);
        return;
      }
    }
    if (ui.card) {
      const g = view.gifts.find(x => x.id === ui.card);
      if (g) {
        const p = g.opened ? giftCardProps(g, view.settings.lockAfterSteals) : stashCardProps(g);
        card.show({ ...p, side: this.cardSide(g), progress: null });
        return;
      }
    }
    card.hide();
  }

  /** card goes on the side away from the target */
  cardSide(g) {
    const home = this.c.mv.homeCamera('full');
    const x = (g.x - home.cx) * home.zoom + 960;
    return x < 900 ? 'right' : 'left';
  }

  placeCamera(view) {
    const { mv } = this.c;
    if (view.pending) {
      const g = view.gifts.find(x => x.id === view.pending.giftId);
      if (g) { const key = `raid:${g.id}`; if (this.camMode !== key) { this.camMode = key; this.focusRaid(g, 600); } return; }
    }
    const mode = view.phase === 'lobby' && this.c.phone.isOpen ? 'left' : 'full';
    if (this.camMode !== mode) {
      const firstTime = this.camMode === null;
      this.camMode = mode;
      mv.goHome(mode, firstTime ? 0 : 600);
    }
  }
  focusRaid(g, ms = 800) {
    // card on the left, target lower right
    return this.c.mv.focus(g.x, g.y, 1.9, ms, 1240, 760);
  }
  setDim(a) { this.c.dim.style.opacity = String(a); }

  // ---------- events -> moments ----------
  queueEvents(events, view, ui, prev) {
    const { c, m } = this;
    const gift = id => view.gifts.find(g => g.id === id);
    const nameOf = id => view.players.find(p => p.id === id)?.name ?? '?';
    const max = view.settings.lockAfterSteals;
    const jokeLater = j => { if (j) m.push('joke', async () => c.chat.push(j), { skippable: false }); };
    const clipMoment = (clip, gang, title, sub) => {
      if (!clip) return;
      m.push('clip', ctx => c.clip.play({ ...clip, gang, title, sub }, ctx));
    };

    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      switch (e.type) {
        case 'stashSpawned': {
          m.push('stash-drop', async ctx => {
            this.commit(view, ui);
            c.pins.drop(e.giftId);
            await ctx.hold(450);
          });
          jokeLater(e.joke);
          break;
        }
        case 'phase': {
          if (e.to === 'raids') {
            m.push('start', async ctx => {
              c.phone.close();
              c.chat.phoneOpen(false);
              this.camMode = 'full';
              c.pins.clearNew();
              await c.mv.goHome('full', 600);
              await ctx.wait(200);
            });
            jokeLater(e.joke);
          }
          if (e.to === 'recap') {
            clipMoment(e.clip, null, 'MISSION PASSED', 'WHO CONTROLS YULETIDA');
            m.push('recap', async ctx => {
              c.blip.hide();
              this.camMode = null;
              await c.mv.goHome('full', 600);
              this.commit(view, ui);
              await ctx.hold(1500);
            });
            jokeLater(e.joke);
          }
          break;
        }
        case 'turnStart': {
          const gold = !!e.final;
          m.push('name-card', async ctx => {
            c.blip.hide();
            c.card.hide();
            if (!this.c.mv.anim && this.camMode !== 'full' && view.phase !== 'lobby') { this.camMode = 'full'; c.mv.goHome('full', 600); }
            this.setDim(0);
            await c.nameCard.play({ turnLabel: e.final ? 'Final swap' : `Turn ${e.turn}`, name: e.name || nameOf(e.playerId), line: e.cardLine || '', gold }, ctx);
            c.topbar.render({
              turnLabel: e.final ? 'FINAL SWAP' : `TURN ${e.turn}`, picker: e.name || nameOf(e.playerId), gold,
              counts: c.topbar.counts, wiped: view.wipedOut, unread: false,
            });
          });
          if (e.blip) {
            m.push('blip', ctx => c.blip.drop({ name: e.name || nameOf(e.playerId), x: e.blip.x, y: e.blip.y }, ctx, view.settings.blipSpotlight !== false));
          }
          jokeLater(e.joke);
          break;
        }
        case 'raidStart': {
          const g = gift(e.giftId) || prev?.gifts.find(x => x.id === e.giftId);
          if (!g) break;
          this.flavors[g.id] = e.flavor;
          if (e.clip) c.clip.preload(e.clip.src);
          m.push('raid', async ctx => {
            c.phone.close();
            c.chat.phoneOpen(false);
            if (e.random) {
              const stash = (prev || view).gifts.filter(x => !x.opened);
              const hops = 12;
              let t = 60;
              for (let k = 0; k < hops && !ctx.instant(); k++) {
                const pick = k === hops - 1 ? g : stash[Math.floor(Math.random() * stash.length)];
                c.pins.render((prev || view).gifts, { flick: pick.id });
                await ctx.wait(t);
                t *= 1.18;
              }
              c.pins.render(view.gifts, { flick: g.id });
              jokeLater && e.joke && c.chat.push(e.joke);
            }
            this.camMode = `raid:${g.id}`;
            c.pins.render(view.gifts, { targeted: g.id });
            const side = 'left';
            c.blip.hide();
            await this.focusRaid(g, ctx.instant() ? 0 : 800);
            c.card.show({ ...stashCardProps(g, { targeted: true, picker: e.name, flavor: e.flavor }), side, progress: 0 });
            await ctx.wait(300);
            c.card.progress(ctx.instant() ? 0.62 : 1, ctx.instant() ? 0 : 3000 * this.m.speed);
            if (e.clip) {
              await c.clip.play({ ...e.clip, gang: g.gang, title: 'STASH HOUSE RAID', sub: `${e.name} \u00b7 ${g.stash}` }, ctx);
            }
            await ctx.hold(3000);
            c.card.progress(1);
          });
          break;
        }
        case 'secured': {
          const g = gift(e.giftId);
          if (!g) break;
          const gt = GANG_TITLE[g.gang];
          const left = e.gangLeft === 0 ? 'That was their last stash house.' : e.gangLeft === 1 ? 'One stash house left for them.' : `${e.gangLeft} stash houses left for them.`;
          clipMoment(e.clip, g.gang, 'STASH HOUSE SECURED', `${e.name} \u00b7 ${g.stash}`);
          m.push('secured', async ctx => {
            c.card.hide(); c.blip.hide();
            this.camMode = 'secured';
            c.mv.focus(g.x, g.y, 1.6, ctx.instant() ? 0 : 500, 960, 860);
            this.setDim(0.4);
            // pin morphs + count ticks down as the banner lands
            c.pins.render(view.gifts, {});
            c.topbar.render({ turnLabel: `TURN ${e.turn}`, picker: e.name, counts: view.counts, wiped: view.wipedOut.filter(w => w !== events.find(x => x.type === 'wipedOut')?.gang), unread: false });
            await c.banner.play({
              title: 'STASH HOUSE SECURED', color: GOLD, tag: `TURN ${e.turn} \u00b7 ${e.name}`,
              card: { iconColor: GANG_COLOR[g.gang], title: g.label, line: `${esc(e.name)} takes it from the <b style="color:${GANG_COLOR[g.gang]}">${esc(gt)}</b>. ${left}` },
            }, ctx);
            c.banner.hide();
            this.setDim(0);
            this.camMode = 'full';
            await c.mv.goHome('full', ctx.instant() ? 0 : 700);
          });
          jokeLater(e.joke);
          break;
        }
        case 'wipedOut': {
          clipMoment(e.clip, e.gang, 'WIPED OUT', `${GANG_TITLE[e.gang]} \u00b7 last stash house`);
          m.push('wiped', async ctx => {
            c.worldEl.classList.add('desat');
            c.shake.classList.remove('shaking'); void c.shake.offsetWidth; c.shake.classList.add('shaking');
            c.topbar.render({ turnLabel: c.topbar.turnEl.textContent, picker: c.topbar.playerEl.textContent, counts: view.counts, wiped: view.wipedOut, unread: false });
            await c.banner.playWiped({ gang: e.gang, tag: `${e.gang} HAS NO STASH HOUSES LEFT IN YULETIDA` }, ctx);
            c.banner.hide();
            c.worldEl.classList.remove('desat');
          });
          jokeLater(e.joke);
          break;
        }
        case 'stolen': {
          const g = gift(e.giftId);
          if (!g) break;
          const victim = e.victim || nameOf(e.from), thief = e.thief || nameOf(e.to);
          const status = e.locked ? 'locked' : view.settings.freezeJustStolen ? 'safe' : '';
          clipMoment(e.clip, g.gang, e.locked ? 'LOCKED' : 'GIFT STOLEN', `${thief} \u00b7 ${shortGift(g.label)}`);
          m.push('stolen', async ctx => {
            c.phone.close(); c.chat.phoneOpen(false); c.card.hide(); c.blip.hide();
            this.camMode = 'stolen';
            c.pins.render(view.gifts, { highlight: { id: g.id, color: RED } });
            await c.mv.focus(g.x, g.y, 1.8, ctx.instant() ? 0 : 600, 1180, 300);
            this.setDim(0.45);
            c.shake.classList.remove('shaking'); void c.shake.offsetWidth; c.shake.classList.add('shaking');
            await c.banner.play({
              title: 'GIFT STOLEN', color: RED, tag: `TURN ${e.turn} \u00b7 ${thief}`,
              card: {
                iconColor: GANG_COLOR[g.gang], title: g.label,
                line: `<b>${esc(thief)}</b> took it from <b>${esc(victim)}</b>. ${esc(victim)} is back on the clock.`,
                extra: stealExtra(e.steals, max, status, ctx.instant() ? e.steals : Math.max(0, e.steals - 1)),
                pipsAnim: async (el, cx) => {
                  const ps = el.querySelectorAll('.ex .pip');
                  for (let k = 0; k < e.steals && k < ps.length; k++) { ps[k].style.background = GOLD; await cx.wait(160); }
                },
              },
            }, ctx);
            c.banner.hide();
            this.setDim(0);
            c.pins.render(view.gifts, {});
            this.camMode = 'full';
            await c.mv.goHome('full', ctx.instant() ? 0 : 600);
          });
          jokeLater(e.joke);
          break;
        }
        case 'swapped': {
          const ga = gift(e.giftA), gb = gift(e.giftB);
          if (!ga || !gb) break;
          clipMoment(e.clip, null, 'GIFTS SWAPPED', `${e.nameA} \u2194 ${e.nameB}`);
          m.push('swapped', async ctx => {
            c.phone.close(); c.chat.phoneOpen(false); c.card.hide(); c.blip.hide();
            this.camMode = 'swap';
            c.mv.focus(ga.x, ga.y, 1.6, ctx.instant() ? 0 : 600, 960, 700);
            this.setDim(0.45);
            const two = `<span class="names" style="display:flex;gap:14px;align-items:center;font:800 20px/1 var(--f-barlow);letter-spacing:1px"><span style="color:${PINK}">${esc(e.nameA.toUpperCase())}</span><span style="color:#fff">\u2192 ${esc(shortGift(ga.label))}</span><span style="color:#6b7385">|</span><span style="color:${PINK}">${esc(e.nameB.toUpperCase())}</span><span style="color:#fff">\u2192 ${esc(shortGift(gb.label))}</span></span>`;
            c.pins.render(view.gifts, {});
            c.pins.el.querySelectorAll('.gift').forEach(x => x.classList.remove('namefade'));
            [ga.id, gb.id].forEach(id => { const p = c.pins.get(id); p && (void p.el.offsetWidth, p.el.classList.add('namefade')); });
            await c.banner.play({
              title: 'GIFTS SWAPPED', color: GOLD, tag: `FINAL SWAP \u00b7 ${e.nameA}`,
              card: { iconColor: GOLD, title: ga.label, line: `<b>${esc(e.nameA)}</b> takes ${esc(e.nameB)}\u2019s ${esc(shortGift(ga.label).toLowerCase())}. ${esc(e.nameB)} gets ${esc(gb.raw ?? gb.label)}.`, extra: two },
            }, ctx);
            c.banner.hide(); this.setDim(0);
          });
          jokeLater(e.joke);
          break;
        }
        case 'kept': {
          const g = gift(e.giftId);
          m.push('kept', async ctx => {
            c.phone.close(); c.chat.phoneOpen(false); c.card.hide(); c.blip.hide();
            if (g) c.mv.focus(g.x, g.y, 1.6, ctx.instant() ? 0 : 600, 960, 700);
            this.setDim(0.45);
            await c.banner.play({
              title: 'KEPT', color: GOLD, tag: `FINAL SWAP \u00b7 ${e.name}`,
              card: { iconColor: GOLD, title: g?.label || '', line: esc(e.line || `${e.name} keeps it.`) },
            }, ctx);
            c.banner.hide(); this.setDim(0);
          });
          break;
        }
        case 'playerLeft': {
          m.push('left', async ctx => { this.commit(view, ui); await ctx.wait(300); });
          break;
        }
        case 'chatter': {
          if (e.joke) c.chat.push(e.joke);
          break;
        }
      }
    }
  }
}
