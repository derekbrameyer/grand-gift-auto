(() => {
  const S = window.SITE;
  const repo = S.repo.replace(/\/$/, '');
  const name = repo.split('/').pop();
  document.querySelectorAll('.js-repo').forEach(a => { a.href = repo; a.target = '_blank'; a.rel = 'noopener'; });
  document.querySelectorAll('a[data-dl]').forEach(a => { a.href = `${repo}/${S.release}/GGA6-${a.dataset.dl}.zip`; });
  document.querySelectorAll('.js-clone').forEach(c => { c.textContent = `git clone ${repo}.git\ncd ${name}\nnpm install\nnpm start`; });

  // OS tabs, preselected from the visitor's platform
  const tabs = [...document.querySelectorAll('.tabs button')];
  const show = os => {
    tabs.forEach(t => t.setAttribute('aria-selected', String(t.dataset.os === os)));
    document.querySelectorAll('.install-steps').forEach(o => { o.hidden = o.dataset.os !== os; });
  };
  tabs.forEach(t => t.addEventListener('click', () => show(t.dataset.os)));
  const p = (navigator.userAgentData?.platform || navigator.platform || '').toLowerCase();
  show(p.includes('mac') ? 'mac' : p.includes('linux') ? 'linux' : 'win');

  // BUCK ME buttons: only the links that are filled in
  const T = S.tips || {};
  const defs = [['venmo', 'Venmo'], ['cashapp', 'Cash App'], ['kofi', 'Ko-fi'], ['github', 'GitHub Sponsors']];
  const box = document.getElementById('tip-buttons');
  defs.filter(([k]) => T[k]).forEach(([k, via], i) => {
    const a = document.createElement('a');
    a.className = i ? 'btn btn-ghost' : 'btn btn-buck';
    a.href = T[k]; a.target = '_blank'; a.rel = 'noopener';
    a.innerHTML = i ? '' : '<span>BUCK ME</span>';
    a.append(i ? `Buck me on ${via}` : '');
    if (!i) a.insertAdjacentHTML('beforeend', `<small>via ${via}</small>`);
    box.appendChild(a);
  });
  box.insertAdjacentHTML('beforeend', `<a class="btn btn-ghost" href="${repo}" target="_blank" rel="noopener">★ Star on GitHub</a>`);

  // suggested amounts are just for fun: tapping one highlights it
  document.querySelectorAll('.buck-amts span').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.buck-amts span').forEach(x => x.classList.toggle('on', x === b));
  }));
})();
