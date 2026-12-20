// Toast singleton: top-center notices ("Rewinding…", errors on the laptop).
import { h } from './util.js';

export class Toast {
  constructor(parent) {
    this.el = h('<div id="toast"></div>');
    parent.appendChild(this.el);
  }
  show(text, { ms = 1500, error = false } = {}) {
    this.el.textContent = text;
    this.el.classList.toggle('err', error);
    this.el.classList.add('on');
    clearTimeout(this.t);
    if (ms) this.t = setTimeout(() => this.el.classList.remove('on'), ms);
  }
  hide() { this.el.classList.remove('on'); }
}
