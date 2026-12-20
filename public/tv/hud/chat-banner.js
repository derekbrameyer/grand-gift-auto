// ChatBanner singleton: Claus Crew notifications, bottom-right, ~8 s each.
// At most one on screen; extra ones queue and all but the newest 2 are dropped.
import { groupAvatar, esc } from '/shared/icons.js';
import { h } from './util.js';

export class ChatBanner {
  constructor(parent) {
    this.el = h(`<div id="chatbanner" class="out"><div class="av">${groupAvatar()}</div><div class="bd"><div class="top"><b>Claus Crew</b><span>now</span></div><div class="msg"></div></div></div>`);
    parent.appendChild(this.el);
    this.queue = [];
    this.showing = false;
    this.fast = false;
    this.holdMs = 8000;
  }
  push(line) {
    if (!line || !line.text) return;
    this.queue.push(line);
    if (this.queue.length > 2) this.queue.splice(0, this.queue.length - 2);
    this.pump();
  }
  /** show one line and keep it (fixtures) */
  pin(line) { this.queue.length = 0; this.render(line); this.el.classList.remove('out'); this.showing = true; this.pinned = true; }
  render(l) {
    this.el.querySelector('.msg').innerHTML = `${l.from ? `<b style="color:${l.color || '#ff4f9a'}">${esc(l.from)}:</b> ` : ''}${esc(l.text)}`;
  }
  async pump() {
    if (this.showing || this.pinned) return;
    const l = this.queue.shift();
    if (!l) return;
    this.showing = true;
    this.render(l);
    this.el.classList.remove('out');
    await new Promise(r => setTimeout(r, this.holdMs));
    this.el.classList.add('out');
    await new Promise(r => setTimeout(r, 350));
    this.showing = false;
    this.pump();
  }
  phoneOpen(on) { this.el.classList.toggle('phone-open', on); }
  clear() { this.queue.length = 0; this.pinned = false; this.el.classList.add('out'); }
}
