// First-run setup, shown on the laptop (/tv?host=1) until a phone has paired: how to take the remote
// (QR + PIN) and the optional display font. This is the one place the TV shows the PIN, so it closes for
// good as soon as a phone pairs. S reopens it (laptop only).
import { h } from '/tv/hud/util.js';

const FONT_URL = 'https://www.dafont.com/pricedown.font';

export class Setup {
  constructor(stage, { demo = null } = {}) {
    this.demo = demo;
    this.el = h(`<div id="setup" class="hidden">
      <div class="setup-card">
        <div class="setup-head"><img src="/assets/img/GGA6_logo_cropped.png" alt=""><div><i>Welcome to Yuletida</i><h1>Set up your remote</h1>
          <p>Do this before guests arrive. This screen shows your PIN, and it closes for good once your phone is paired.</p></div></div>
        <div class="setup-cols">
          <section class="setup-step"><b>1</b><h2>Scan with your phone</h2><img class="setup-qr" alt="QR code for the remote"><p>Your phone has to be on the same Wi-Fi as this laptop. If it warns about a secure connection, tap Continue to site.</p><code class="setup-url"></code></section>
          <section class="setup-step"><b>2</b><h2>Enter the host PIN</h2><div class="setup-pin"></div><p>Anyone with the PIN can run the game, so keep it to yourself. The TV won\u2019t show it again.</p><p class="muted">Tip: add the remote to your home screen and you won\u2019t need the PIN next time.</p></section>
          <section class="setup-step"><b>3</b><h2>Optional: the GTA-style font</h2>
            <p>The big banners look best in <b>Pricedown</b>. We can\u2019t include it, but it\u2019s free from its maker for desktop use. Without it, the app uses Anton.</p>
            <ol><li>Download it: <a class="link" href="${FONT_URL}" target="_blank" rel="noopener">dafont.com/pricedown.font</a></li><li>Either install it on this laptop, or add the .otf file here:</li></ol>
            <label class="setup-btn">Choose font file\u2026<input type="file" accept=".otf,.ttf,font/otf,font/ttf" hidden></label>
            <div class="setup-font"></div></section>
        </div>
        <div class="setup-foot"><span class="muted">Press <kbd>S</kbd> to open this again. <kbd>Q</kbd> shows just the QR.</span><button class="setup-btn ghost" data-close>Skip for now</button></div>
      </div></div>`);
    stage.appendChild(this.el);
    this.el.querySelector('[data-close]').addEventListener('click', () => this.hide());
    this.el.querySelector('input[type=file]').addEventListener('change', e => this.upload(e.target.files?.[0]));
  }

  async refresh() {
    if (this.demo) return { pin: '4821', remote: 'http://192.168.1.20:3000/remote', paired: false, font: false };
    const r = await fetch('/api/setup', { cache: 'no-store' });
    if (!r.ok) return null;
    return r.json();
  }

  async show(force = false) {
    const s = await this.refresh().catch(() => null);
    if (!s || s.replay || (s.paired && !force)) return false;
    this.el.querySelector('.setup-pin').textContent = s.pin;
    this.el.querySelector('.setup-url').textContent = s.remote;
    this.el.querySelector('.setup-qr').src = this.demo ? '/api/qr.svg' : `/api/qr.svg?${Date.now()}`;
    this.fontStatus(s.font);
    this.el.classList.remove('hidden');
    this.open = true;
    return true;
  }

  hide() { this.el.classList.add('hidden'); this.open = false; }

  fontStatus(on, err) {
    const el = this.el.querySelector('.setup-font');
    el.classList.toggle('err', !!err);
    el.innerHTML = err ? '' : on ? '<span class="ok">\u2713</span> Font added. <span class="pd">Stash house secured</span>' : 'Not added yet. That\u2019s fine.';
    if (err) el.textContent = err;
  }

  async upload(file) {
    if (!file) return;
    if (this.demo) return this.fontStatus(true);
    try {
      const r = await fetch('/api/display-font', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: file });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return this.fontStatus(false, j.error || 'Couldn\u2019t add that file.');
      // the server tells every screen to reload so the new font is picked up
    } catch { this.fontStatus(false, 'Couldn\u2019t reach the app.'); }
  }
}
