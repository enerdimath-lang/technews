/* The one navigation bar for every job-board page. The four everyday tabs live in /os/. */
(function () {
  const TABS = [['Today', '/os/#today'], ['Jobs', '/os/#jobs'], ['Companies & Outreach', '/os/#companies'], ['Daily Learning', '/os/#learning']];
  const MORE = [['LinkedIn queue', '/os/#linkedin'], ['Email scheduler', '/os/#email'], null, ['Full job board', '/jobs.html'], ['Applications', '/applications.html'],
    ['Daily apply queue', '/queue.html'], ['Directory', '/directory.html'], ['Tracked companies', '/companies.html'], ['Target roles', '/roles.html'], ['Hunt', '/hunt.html'],
    ['Referral hunt', '/referral.html'], ['Insights', '/insights.html'], ['Profile & resume', '/profile.html']];
  const a = (text, href, cls) => Object.assign(document.createElement('a'), { textContent: text, href, className: cls || '' });
  const nav = document.querySelector('nav');
  const here = MORE.find(m => m && m[1] === location.pathname);
  const menu = Object.assign(document.createElement('details'), { className: 'more' });
  menu.append(Object.assign(document.createElement('summary'), { textContent: `${here ? here[0] : 'More'} ▾`, className: here ? 'active' : '' }));
  const list = Object.assign(document.createElement('div'), { className: 'more-list' });
  for (const m of MORE) list.append(m ? a(m[0], m[1], m === here ? 'active' : '') : document.createElement('hr'));
  if (here) list.querySelector('.active').setAttribute('aria-current', 'page');
  menu.append(list);
  const toggle = Object.assign(document.createElement('button'), { type: 'button', className: 'theme-toggle' });
  toggle.dataset.themeToggle = '';
  toggle.setAttribute('aria-label', 'Switch between light and dark mode');
  toggle.innerHTML = '<span class="to-dark">Dark</span><span class="to-light">Light</span>';
  nav.replaceChildren(a('Career OS', '/os/', 'logo'), ...TABS.map(t => a(t[0], t[1])), menu, toggle);
  document.addEventListener('click', e => { if (!menu.contains(e.target)) menu.removeAttribute('open'); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') menu.removeAttribute('open'); });
})();
