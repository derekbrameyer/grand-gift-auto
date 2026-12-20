// Phone singleton: one phone, always docked right, one open/close behavior, apps from a registry.
import { h } from './util.js';

const registry = new Map();
export function registerApp(id, def) { registry.set(id, { id, ...def }); }
export function appDef(id) { return registry.get(id); }

export class Phone {
  constructor(parent) {
    this.el = h('<div id="phone" class="closed"><div class="screen"><div class="notch"><div></div></div><div class="app"></div></div></div>');
    parent.appendChild(this.el);
    this.appEl = this.el.querySelector('.app');
    this.appId = null;
    this.props = {};
    this.listeners = [];
  }
  get isOpen() { return !this.el.classList.contains('closed'); }
  onChange(fn) { this.listeners.push(fn); }

  open(appId, props = {}) {
    const def = registry.get(appId);
    if (!def) return;
    const changed = this.appId !== appId;
    this.appId = appId;
    this.props = props;
    this.renderApp(changed);
    if (!this.isOpen) { this.el.classList.remove('closed'); this.listeners.forEach(f => f(true)); }
  }
  update(props) {
    if (!this.appId) return;
    this.props = props;
    this.renderApp(false);
  }
  renderApp(changed) {
    const def = registry.get(this.appId);
    const out = def.render(this.props, this.appEl, { changed });
    if (typeof out === 'string') this.appEl.innerHTML = out;
    else if (out instanceof Node) { this.appEl.innerHTML = ''; this.appEl.appendChild(out); }
    def.mounted?.(this.appEl, this.props);
  }
  close() {
    if (!this.isOpen) return;
    this.el.classList.add('closed');
    this.listeners.forEach(f => f(false));
  }
}
