// ClipPlayer singleton: drop-in video clips, full-bleed with cutscene bars or picture-in-picture.
import { GANG_COLOR, gangGlyph, playSvg, esc } from '/shared/icons.js';
import { h } from './util.js';

export class ClipPlayer {
  constructor(parent, topbar) {
    this.topbar = topbar;
    this.el = h(`<div id="clip" class="hidden"><div class="bar t"></div><div class="vid"></div><div class="bar b"></div><div class="prog"><div></div></div>
      <div class="cap"><div class="gt"></div><div><div class="tt"></div><div class="ss"></div></div></div><div class="skip"><span>SPACE</span>SKIP</div></div>`);
    parent.appendChild(this.el);
    this.warm = new Map();
  }
  /** Preload a clip so playback starts quickly. */
  preload(src) {
    if (!src || this.warm.has(src)) return;
    const v = document.createElement('video');
    v.preload = 'auto'; v.muted = true; v.playsInline = true; v.src = src;
    this.warm.set(src, v);
    if (this.warm.size > 8) { const k = this.warm.keys().next().value; this.warm.delete(k); }
  }

  /** props: { src, mode, audio, gang, title, sub, placeholder, progress } */
  async play(p, ctx) {
    const el = this.el;
    el.classList.remove('hidden', 'on');
    el.classList.toggle('pip', p.mode === 'pip');
    const vid = el.querySelector('.vid');
    const gt = el.querySelector('.gt');
    gt.style.background = GANG_COLOR[p.gang] || '#555c6b';
    gt.innerHTML = p.gang ? gangGlyph(p.gang, '#fff', 34) : '';
    gt.classList.toggle('hidden', !p.gang);
    el.querySelector('.tt').textContent = p.title || '';
    el.querySelector('.ss').textContent = p.sub || '';
    const fill = el.querySelector('.prog div');
    fill.style.width = '0%';
    let video = null;
    if (p.placeholder) {
      vid.innerHTML = `<div class="ph"><div class="c">${playSvg(64)}</div><span>VIDEO CLIP PLAYS HERE</span><code>${esc(p.src || '')}</code></div>`;
    } else {
      video = this.warm.get(p.src) || document.createElement('video');
      this.warm.delete(p.src);
      video.src !== location.origin + p.src && (video.src = p.src);
      video.playsInline = true;
      video.muted = !p.audio;
      video.currentTime = 0;
      vid.innerHTML = '';
      vid.appendChild(video);
    }
    if (p.mode !== 'pip') this.topbar.hide(true);
    void el.offsetWidth;
    el.classList.add('on');
    await ctx.wait(300);
    if (p.placeholder) {
      fill.style.width = `${Math.round((p.progress ?? 0.4) * 100)}%`;
      await ctx.hold(p.ms ?? 4000);
    } else {
      const done = new Promise(resolve => {
        video.onended = resolve;
        video.onerror = () => { console.warn('[clip] failed to load', p.src); resolve(); };
        video.ontimeupdate = () => { if (video.duration) fill.style.width = `${(video.currentTime / video.duration) * 100}%`; };
        setTimeout(resolve, 12000); // safety: clips are <= 8 s
      });
      video.play().catch(() => { video.muted = true; return video.play().catch(() => {}); });
      await ctx.race(done);
      video.pause();
    }
    el.classList.remove('on');
    this.topbar.hide(false);
    await ctx.wait(300);
    el.classList.add('hidden');
    vid.innerHTML = '';
  }
  hide() { this.el.classList.add('hidden'); this.el.classList.remove('on'); this.topbar.hide(false); }
}
