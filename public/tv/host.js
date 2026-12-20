// Laptop host control. Only loaded on /tv?host=1 from the laptop running the server.
// Same actions over the same socket as the remote; every control is hover-only and hides when the mouse idles.
import { esc, GANG_TITLE, GANG_COLOR } from '/shared/icons.js';
import { h } from '/tv/hud/util.js';

const IDLE_MS = 3000;

export class HostControls {
  constructor({ components, token, getNet, getView, getUi, demo = false, reloadMap }) {
    Object.assign(this, { c: components, token, getNet, getView, getUi, demo, reloadMap });
    this.orderUnlocked = false;
    this.stage = components.stage;
    document.body.classList.add('host');
    this.injectCss();

    // popover + confirm live on the stage
    this.pop = h('<div id="popover" class="host-only hidden"></div>');
    this.stage.appendChild(this.pop);
    this.stage.addEventListener('mousedown', (e) => { if (!this.pop.contains(e.target) && !e.target.closest('.pin-hit, .tile, .gr')) this.hidePopover(); });

    // pins: stash -> raid, gift -> popover (raids) / swap (final swap)
    components.pins.onPinClick = (g, el) => this.pinClick(g, el);
    // top-bar phone icon toggles the TV phone
    components.topbar.phoneEl.addEventListener('click', (e) => {
      e.stopPropagation();
      const ui = this.getUi() || {};
      this.ui({ phoneApp: ui.phoneApp ? null : 'home' });
    });

    // cursor idle -> hide every host-only control (K-6)
    let t;
    const wake = () => { document.body.classList.remove('idle'); clearTimeout(t); t = setTimeout(() => document.body.classList.add('idle'), IDLE_MS); };
    addEventListener('mousemove', wake);
    addEventListener('mousedown', wake);
    if (!demo) wake();

    // K-4: in the lobby, typing goes straight into the phone's Add field.
    // A lowercase u / q / r / e / s into an empty field is still a shortcut; Shift+U ("Uncle Ray") types.
    addEventListener('keydown', (e) => {
      const v = this.getView();
      if (!v || v.phase !== 'lobby' || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.key === ' ') return;
      if (e.target.matches?.('input, textarea, select')) return;
      if (document.querySelector('#setup:not(.hidden)')) return;
      const ed = document.getElementById('editor');
      if (ed && !ed.classList.contains('hidden')) return;
      const inp = this.stage.querySelector('#phone .add-input');
      if (!inp) return;
      if (!inp.value && 'uqres'.includes(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      inp.focus();
      inp.value += e.key;
    }, true);
  }

  injectCss() {
    if (document.getElementById('host-css')) return;
    const s = document.createElement('style');
    s.id = 'host-css';
    s.textContent = `
      body.host #topbar .tb-phone { cursor: pointer; }
      body.host #topbar .tb-phone:hover { background: rgba(255,255,255,0.22); }
      body:not(.host) .pin-hit { pointer-events: none; cursor: default; }
      .tb-host .hbtn { padding: 10px 14px; font-size: 18px; }
      #popover.hidden { display: none; }
      #loccard .hostin input { flex: 1; min-width: 0; font: 600 22px/1 var(--f-inter); padding: 12px 14px; border-radius: 8px; border: 2px solid var(--gold); background: #10131c; color: #fff; outline: none; }
      #loccard .hostslot { pointer-events: auto; width: 560px; background: rgba(40,45,58,0.95); padding: 0 28px 18px; }
      #loccard .hostslot:empty { display: none; }
      #loccard .hostslot .hint { font: 600 15px/1.2 var(--f-inter); color: var(--muted); margin-top: 8px; }
      .keepbtn { position: absolute; right: 100px; top: 96px; z-index: 6; }
      .hconfirm-warn { color: var(--gold); }
    `;
    document.head.appendChild(s);
  }

  attach(net) { this.net = net; }

  // ---------- transport ----------
  async act(action) {
    if (this.demo) { this.c.toast.show(`Demo: ${action.type}`, { ms: 1200 }); return true; }
    const net = this.getNet();
    if (!net) return false;
    try { await net.act(action); return true; } catch (e) { this.c.toast.show(e.message, { ms: 3200, error: true }); return false; }
  }
  async ui(patch) {
    if (this.demo) return true;
    const net = this.getNet();
    if (!net) return false;
    try { await net.ui(patch); return true; } catch (e) { this.c.toast.show(e.message, { ms: 3200, error: true }); return false; }
  }

  // ---------- render hooks (called by the Director on every commit) ----------
  render(view, ui) {
    const tb = this.c.topbar;
    const btns = [];
    if (view.phase === 'raids' && !view.pending && view.gifts.some(g => !g.opened)) btns.push('<button class="hbtn pink host-only" data-h="random">Random</button>');
    if (view.phase === 'finalSwap') btns.push('<button class="hbtn gold host-only" data-h="keep">Keep</button>');
    if (view.phase === 'lobby' && view.players.filter(p => !p.left).length >= 2) btns.push('<button class="hbtn gold host-only" data-h="start">Start game</button>');
    if (view.phase === 'recap') btns.push('<button class="hbtn host-only" data-h="newgame">New game</button>');
    const sig = btns.join('');
    if (sig !== this._tbSig) {
      this._tbSig = sig;
      tb.setHost(sig);
      tb.hostEl.querySelectorAll('[data-h]').forEach(b => b.addEventListener('click', (e) => { e.stopPropagation(); this.topButton(b.dataset.h, b); }));
    }
    if (this.orderUnlocked && ui.phoneApp !== 'turn-order') { this.orderUnlocked = false; this.getNet()?.send({ t: 'order', on: false }); }
  }

  async topButton(kind, btn) {
    const v = this.getView();
    btn.disabled = true;
    try {
      if (kind === 'random') await this.randomRaid();
      else if (kind === 'keep') { if (await this.confirm(`${esc(v.active?.name || '')} keeps their gift and the game ends?`)) await this.act({ type: 'keepGift' }); }
      else if (kind === 'start') {
        const n = v.players.filter(p => !p.left).length;
        if (await this.confirm(`Start the game with ${n} people? The order is shuffled in secret.`)) await this.act({ type: 'startGame' });
      } else if (kind === 'newgame') { if (await this.confirm('Start a new game? Players and gifts are cleared. Options and the map stay.')) await this.act({ type: 'newGame' }); }
    } finally { btn.disabled = false; }
  }

  /** Hooks for the on-TV phone apps. */
  phoneHost() {
    if (this._ph) return this._ph;
    this._ph = {
      act: a => this.act(a),
      openApp: id => this.openApp(id),
      giftMenu: (id, el) => { const g = this.getView()?.gifts.find(x => x.id === id); if (g) this.popover(g, el); },
      confirm: text => this.confirm(esc(text)),
      openEditor: () => this.openEditor(),
      focusAdd: true,
    };
    return this._ph;
  }

  async openApp(id) {
    if (id === 'turn-order') {
      if (!(await this.confirm('<span class="hconfirm-warn">This shows the secret order on the TV.</span><br>Open anyway?', 'Open it'))) return;
      this.orderUnlocked = true;
      this.getNet()?.send({ t: 'order', on: true });
    }
    if (id === 'map') return this.ui({ phoneApp: 'map' });
    this.ui({ phoneApp: id });
  }

  /** K-1: the location card of a targeted stash gets "What is it?" + Reveal. */
  raidInput(card, g) {
    const slot = card.hostSlot();
    if (slot.dataset.g === g.id && slot.firstChild) return;
    slot.dataset.g = g.id;
    slot.innerHTML = `<div class="hostin host-only"><input class="what" placeholder="What is it?" maxlength="80" autocomplete="off" autocapitalize="none" spellcheck="false"><button class="hbtn gold">Reveal</button><button class="hbtn">Esc</button></div><div class="hint host-only">Type the gift, Enter reveals it. Esc cancels the raid.</div>`;
    const inp = slot.querySelector('.what');
    const [reveal, cancel] = slot.querySelectorAll('button');
    const go = async () => {
      const label = inp.value.trim();
      if (!label) { inp.focus(); return this.c.toast.show('Type what the gift is first.', { error: true }); }
      reveal.disabled = true;
      if (await this.act({ type: 'reveal', label })) { slot.innerHTML = ''; delete slot.dataset.g; } else reveal.disabled = false;
    };
    reveal.onclick = go;
    cancel.onclick = () => this.act({ type: 'cancelRaid' });
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') go();
      if (e.key === 'Escape') this.act({ type: 'cancelRaid' });
    });
    setTimeout(() => inp.focus(), 50);
  }

  // ---------- pins ----------
  async pinClick(g, el) {
    const v = this.getView();
    if (!v) return;
    if (!g.opened) {
      if (v.phase === 'raids') {
        if (v.pending) return this.c.toast.show('Finish revealing the last stash house first.', { error: true });
        return this.act({ type: 'targetRaid', giftId: g.id, random: false });
      }
      return this.popover(g, el);
    }
    this.popover(g, el);
  }

  popover(g, anchor) {
    const v = this.getView();
    const max = v.settings.lockAfterSteals;
    let actions = '';
    let why = '';
    if (g.opened && v.phase === 'raids' && !v.pending) {
      if (g.block) why = g.block; else actions += '<button class="hbtn pink" data-p="steal">Steal</button>';
    }
    if (g.opened && v.phase === 'finalSwap') {
      if (g.block) why = g.block; else actions += '<button class="hbtn gold" data-p="swap">Swap</button>';
    }
    actions += `<button class="hbtn" data-p="card">${(this.getUi() || {}).card === g.id ? 'Hide card' : 'Show card'}</button>`;
    if (g.opened) actions += '<button class="hbtn" data-p="edit">Edit description</button>';
    if (!g.opened && v.phase === 'lobby') actions += '<button class="hbtn" data-p="reroll">Move it</button>';
    const title = g.opened ? g.label : g.stash;
    const sub = g.opened ? `${esc(g.holder || '')}${g.holderLeft ? ' (left)' : ''} \u00b7 stolen ${g.steals} of ${max}${g.locked ? ' \u00b7 locked' : g.safe ? ' \u00b7 can\u2019t be stolen again this turn' : ''}`
      : `<span style="color:${GANG_COLOR[g.gang]}">${esc(GANG_TITLE[g.gang])}</span> stash house`;
    this.pop.innerHTML = `<div class="pt">${esc(title)}</div><div class="ps">${sub}</div>${why ? `<div class="why">${esc(why)}</div>` : ''}<div class="btns">${actions}</div>`;
    this.pop.classList.remove('hidden');
    this.pop.dataset.g = g.id;
    this.place(anchor);
    this.pop.querySelectorAll('[data-p]').forEach(b => (b.onclick = async (e) => {
      e.stopPropagation();
      const k = b.dataset.p;
      if (k === 'steal') {
        this.hidePopover();
        if (await this.confirm(`Steal <b>${esc(g.raw ?? g.label)}</b> from ${esc(g.holder)}?<br><span style="font-size:22px;color:var(--muted)">Steal ${g.steals + 1} of ${max}${g.steals + 1 >= max ? ' \u2014 it locks.' : ''}</span>`, 'Steal')) this.act({ type: 'steal', giftId: g.id });
      } else if (k === 'swap') {
        this.hidePopover();
        if (await this.confirm(`${esc(v.active?.name || '')} swaps for <b>${esc(g.raw ?? g.label)}</b> from ${esc(g.holder)}?`, 'Swap')) this.act({ type: 'finalSwap', giftId: g.id });
      } else if (k === 'card') { this.hidePopover(); this.ui({ card: (this.getUi() || {}).card === g.id ? null : g.id }); }
      else if (k === 'reroll') { this.hidePopover(); this.act({ type: 'respawnStash', giftId: g.id }); }
      else if (k === 'edit') this.editLabel(g);
    }));
  }
  editLabel(g) {
    this.pop.innerHTML = `<div class="pt">Edit description</div><input value="${esc(g.raw ?? g.label)}" maxlength="80" autocomplete="off" autocapitalize="none"><div class="btns"><button class="hbtn gold" data-s>Save</button><button class="hbtn" data-c>Cancel</button></div>`;
    const inp = this.pop.querySelector('input');
    const save = async () => { const label = inp.value.trim(); if (label && (await this.act({ type: 'setLabel', giftId: g.id, label }))) this.hidePopover(); };
    this.pop.querySelector('[data-s]').onclick = save;
    this.pop.querySelector('[data-c]').onclick = () => this.hidePopover();
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') save(); if (e.key === 'Escape') this.hidePopover(); });
    inp.focus(); inp.select();
  }
  place(anchor) {
    const sr = this.stage.getBoundingClientRect(), sc = sr.width / 1920;
    let x = 960, y = 540;
    if (anchor) { const r = anchor.getBoundingClientRect(); x = (r.left + r.width / 2 - sr.left) / sc; y = (r.top + r.height / 2 - sr.top) / sc; }
    const w = 360, hgt = this.pop.offsetHeight || 200;
    let left = x + 40, top = y - 40;
    if (left + w > 1900) left = x - w - 40;
    top = Math.max(100, Math.min(1080 - hgt - 20, top));
    this.pop.style.left = `${left}px`; this.pop.style.top = `${top}px`;
  }
  hidePopover() { this.pop.classList.add('hidden'); delete this.pop.dataset.g; }
  showPopover(giftId) {
    const g = this.getView()?.gifts.find(x => x.id === giftId);
    if (!g) return;
    this.popover(g, this.c.pins.get(giftId)?.el);
  }

  confirm(html, yes = 'Yes') {
    return new Promise((resolve) => {
      const el = h(`<div id="confirm"><div class="box"><p>${html}</p><div class="btns"><button class="hbtn" data-n>Cancel</button><button class="hbtn gold" data-y>${esc(yes)}</button></div></div></div>`);
      this.stage.appendChild(el);
      const done = (v) => { el.remove(); removeEventListener('keydown', key, true); resolve(v); };
      const key = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); done(false); } if (e.key === 'Enter') { e.stopImmediatePropagation(); e.preventDefault(); done(true); } };
      addEventListener('keydown', key, true);
      el.querySelector('[data-n]').onclick = () => done(false);
      el.querySelector('[data-y]').onclick = () => done(true);
      el.addEventListener('mousedown', (e) => { if (e.target === el) done(false); });
      el.querySelector('[data-y]').focus();
    });
  }

  // ---------- keyboard (CLAUDE.md working rule 5) ----------
  async undo() {
    const v = this.getView();
    if (await this.confirm(`Undo \u201c${esc(v?.lastAction || 'the last action')}\u201d?`, 'Undo')) this.act({ type: 'undo' });
  }
  randomRaid() {
    const v = this.getView();
    if (v?.phase !== 'raids') return this.c.toast.show('Random raids only work during raids.', { error: true });
    return this.act({ type: 'randomRaid' });
  }
  toggleQr() { const ui = this.getUi() || {}; this.ui({ qrForced: !ui.qrForced }); }
  openEditor() {
    const v = this.getView();
    if (v && !['lobby', 'recap'].includes(v.phase)) return this.c.toast.show('The map editor opens in the lobby or after the game.', { error: true, ms: 3000 });
    this.ui({ phoneApp: null, editor: true });
  }
  closeEditor() { this.ui({ editor: false }); }
  escape() {
    if (!this.pop.classList.contains('hidden')) return this.hidePopover();
    const v = this.getView(), ui = this.getUi() || {};
    if (v?.pending) return this.act({ type: 'cancelRaid' });
    if (ui.card) return this.ui({ card: null });
    if (ui.phoneApp) return this.ui({ phoneApp: null });
  }
}
