// Small DOM helpers shared by the HUD singletons.
export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
export const $ = (root, sel) => root.querySelector(sel);
/** restart a CSS animation class */
export function replay(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}
/** Type text into el at ~40 chars/s, honoring the moment ctx (skip/fast -> instant). */
export async function typeText(el, text, ctx, cps = 40) {
  if (!ctx || ctx.instant()) { el.textContent = text; return; }
  for (let i = 1; i <= text.length; i++) {
    if (ctx.instant()) { el.textContent = text; return; }
    el.textContent = text.slice(0, i);
    await ctx.wait(1000 / cps);
  }
}
export function clock(d = new Date()) {
  let hr = d.getHours();
  const ap = hr >= 12 ? 'pm' : 'am';
  hr = hr % 12 || 12;
  return `${hr}:${String(d.getMinutes()).padStart(2, '0')} ${ap}`;
}
