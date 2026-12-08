// Sift dashboard: Today, Roles, Pipeline, Settings, a job drawer and the add-a-job form.
// Plain DOM, no framework. All posting text goes in through textContent (K.h).
// Routes: #today  #roles  #pipeline  #settings, plus ?job=<id> on any of them for the drawer.
// Prefill the add form with ?add=1&url=...&title=...&company=...
(async function () {
  'use strict';
  const JT = globalThis.JT;
  const K = JT.kit;
  const h = K.h;
  const ST = JT.store;
  K.applyTheme();

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  for (const el of $$('[data-icon]')) el.replaceWith(K.icon(el.dataset.icon, 16));
  $('#brand-mark').replaceWith(K.mark(26));

  const viewEl = $('#view');
  const drawer = $('#drawer');
  const dlg = $('#add-dialog');
  const toastEl = $('#toast');
  const qInput = $('#q');

  const VIEWS = { today: 'Today', roles: 'Roles', pipeline: 'Pipeline', settings: 'Settings' };
  const PAGE = 150;
  const DAY = 86400000;

  let booted = false;
  const S = {
    view: null,
    jobs: [],
    byId: new Map(),
    stats: null,
    profile: null,
    selected: null,
    limit: PAGE,
    filter: loadFilter(),
    draft: null,
    dirty: false,
  };

  function loadFilter() {
    const base = { group: 'open', workplace: 'any', minPay: 0, sort: 'score', q: '' };
    try {
      return { ...base, ...JSON.parse(localStorage.getItem('sift.filter') || '{}'), q: '' };
    } catch (e) {
      return base;
    }
  }
  function saveFilter() {
    try {
      const { q, ...rest } = S.filter;
      localStorage.setItem('sift.filter', JSON.stringify(rest));
    } catch (e) {
      /* storage blocked */
    }
  }

  const groupOf = (j) => K.status(j.status).group;
  const wpOf = (j) => (j.score && j.score.workplace) || j.workplace || null;
  const isTyping = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;

  // ---------------------------------------------------------------- data
  async function load() {
    const [jobs, stats, profile] = await Promise.all([ST.list({ sort: 'score' }), ST.stats(), ST.getProfile()]);
    S.jobs = jobs;
    S.byId = new Map(jobs.map((j) => [j.id, j]));
    S.stats = stats;
    S.profile = profile;
  }

  // ---------------------------------------------------------------- toast
  let toastTimer;
  function toast(msg, action) {
    clearTimeout(toastTimer);
    K.clear(toastEl);
    toastEl.append(h('span', null, msg));
    if (action) {
      toastEl.append(
        h('button', { class: 'toast-btn', type: 'button', onclick: () => { action.run(); toastEl.classList.remove('is-on'); } }, action.label)
      );
    }
    toastEl.classList.add('is-on');
    toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), action ? 6000 : 2800);
  }

  // ---------------------------------------------------------------- routing
  function parseHash() {
    const raw = decodeURIComponent(location.hash.slice(1));
    const [v, qs] = raw.split('?');
    const params = new URLSearchParams(qs || '');
    return { view: VIEWS[v] ? v : 'today', job: params.get('job') };
  }
  function writeHash() {
    const hash = '#' + S.view + (S.selected ? '?job=' + encodeURIComponent(S.selected) : '');
    if (location.hash !== hash) history.replaceState(null, '', location.pathname + location.search + hash);
  }
  function route() {
    const r = parseHash();
    const changed = r.view !== S.view;
    S.view = r.view;
    for (const a of $$('.nav a')) {
      if (a.dataset.view === S.view) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    document.title = `${VIEWS[S.view]} · ${K.NAME}`;
    renderView({ restore: !changed });
    if (changed) {
      window.scrollTo(0, 0);
      if (booted) viewEl.focus({ preventScroll: true });
    }
    if (r.job && S.byId.has(r.job)) openDrawer(r.job, { focus: false });
    else if (!r.job && S.selected) closeDrawer();
  }
  window.addEventListener('hashchange', route);

  // Re-renders keep scroll and, where possible, keyboard focus (same id, or same job row).
  function focusKey(root) {
    const a = document.activeElement;
    if (!a || !root.contains(a) || a === root) return null;
    if (a.id) return { id: a.id };
    const row = a.closest('[data-id]');
    return row ? { job: row.dataset.id } : null;
  }
  function restoreFocus(root, key) {
    if (!key) return;
    let el = key.id ? document.getElementById(key.id) : null;
    if (!el && key.job) {
      const row = root.querySelector(`[data-id="${CSS.escape(key.job)}"]`);
      el = row && (row.matches('button, a') ? row : row.querySelector('.r-title, .pcard-title, button'));
    }
    if (el && root.contains(el)) el.focus({ preventScroll: true });
  }

  function renderView({ restore = true } = {}) {
    const y = window.scrollY;
    const key = restore ? focusKey(viewEl) : null;
    K.clear(viewEl);
    if (S.view === 'today') viewEl.append(renderToday());
    else if (S.view === 'roles') viewEl.append(renderRoles());
    else if (S.view === 'pipeline') viewEl.append(renderPipeline());
    else viewEl.append(renderSettings());
    window.scrollTo(0, y);
    restoreFocus(viewEl, key);
  }

  // ---------------------------------------------------------------- shared bits
  function pageHead(title, sub, right) {
    return h('div', { class: 'page-head' }, h('div', null, h('h1', null, title), sub ? h('p', { class: 'page-sub' }, sub) : null), right || null);
  }

  function emptyState(icon, title, text, action) {
    return h('div', { class: 'empty' }, h('span', { class: 'empty-icon' }, K.icon(icon, 22)), h('p', { class: 'empty-title' }, title), text ? h('p', { class: 'empty-text' }, text) : null, action || null);
  }

  // Compact job row used on Today (and inside the drawer's company list).
  function miniRow(j, opts = {}) {
    const pay = K.pay(j, j.score);
    const btn = h(
      'button',
      { class: 'mini' + (j.id === S.selected ? ' is-sel' : ''), type: 'button', dataset: { id: j.id }, onclick: () => openDrawer(j.id, { focus: true }) },
      opts.lead || K.scorePill(j.score),
      h(
        'span',
        { class: 'mini-text' },
        h('span', { class: 'mini-title' }, j.title, j.status === 'saved' ? h('span', { class: 'mini-saved', title: 'Saved', 'aria-label': 'Saved' }, K.icon('bookmark', 13)) : null),
        h('span', { class: 'mini-sub' }, opts.sub || [j.company, K.place(j.location), K.workplace(wpOf(j))].filter(Boolean).join(' · '))
      ),
      opts.right !== undefined ? opts.right : h('span', { class: 'mini-pay' + (pay.estimated ? ' is-est' : '') + (pay.none ? ' is-none' : '') }, pay.none ? '–' : pay.text)
    );
    return btn;
  }

  function segmented(label, options, value, onChange, cls = '') {
    const wrap = h('div', { class: 'seg ' + cls, role: 'group', 'aria-label': label });
    for (const o of options) {
      wrap.append(
        h(
          'button',
          { type: 'button', 'aria-pressed': String(o.value === value), onclick: () => onChange(o.value) },
          o.label,
          o.count != null ? h('span', { class: 'seg-count' }, String(o.count)) : null
        )
      );
    }
    return wrap;
  }

  // ---------------------------------------------------------------- Today
  function renderToday() {
    const p = S.profile;
    const st = S.stats;
    const target = Math.max(1, p.weeklyTarget || 10);
    const done = st.thisWeek || 0;
    const active = S.jobs.filter((j) => groupOf(j) === 'active');
    const due = active.filter((j) => j.followUpAt && Date.parse(j.followUpAt) <= Date.now()).sort((a, b) => a.followUpAt.localeCompare(b.followUpAt));
    const talks = S.jobs.filter((j) => ['screening', 'interview', 'offer'].includes(j.status)).sort((a, b) => ['offer', 'interview', 'screening'].indexOf(a.status) - ['offer', 'interview', 'screening'].indexOf(b.status));
    const best = S.jobs.filter((j) => groupOf(j) === 'open' && K.priorApps(j, j.score).level !== 'stop' && K.verdictOf(j.score) !== 'skip').slice(0, 6);

    const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    const summary = [`${done} of ${target} applications this week`, due.length ? plural(due.length, 'follow-up') + ' due' : null, talks.filter((j) => j.status === 'interview').length ? plural(talks.filter((j) => j.status === 'interview').length, 'interview') + ' in progress' : null]
      .filter(Boolean)
      .join(' · ');

    // Tiles
    const segs = Math.min(target, 20);
    const filled = Math.round((Math.min(done, target) / target) * segs);
    const byS = st.byStatus || {};
    const progressBits = ['screening', 'interview', 'offer'].filter((s) => byS[s]).map((s) => `${byS[s]} ${K.status(s).label.toLowerCase()}`);
    const tiles = h(
      'div',
      { class: 'tiles' },
      h(
        'section',
        { class: 'tile tile-week' },
        h('p', { class: 'tile-label' }, 'Applied this week'),
        h('p', { class: 'tile-value' }, String(done), h('span', { class: 'tile-of' }, ` of ${target}`)),
        h(
          'div',
          { class: 'seg-meter', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(target), 'aria-valuenow': String(done), 'aria-label': 'Applications this week' },
          Array.from({ length: segs }, (_, i) => h('span', { class: i < filled ? 'on' : '' }))
        ),
        h('p', { class: 'tile-note' }, done >= target ? 'Weekly target reached' : `${target - done} more to hit your target`)
      ),
      h(
        'section',
        { class: 'tile' + (due.length ? ' is-warn' : '') },
        h('p', { class: 'tile-label' }, 'Follow-ups due'),
        h('p', { class: 'tile-value' }, String(due.length)),
        h('p', { class: 'tile-note' }, due.length ? `Oldest ${K.due(due[0].followUpAt)}` : 'All caught up')
      ),
      h(
        'section',
        { class: 'tile' },
        h('p', { class: 'tile-label' }, 'In progress'),
        h('p', { class: 'tile-value' }, String(active.length)),
        h('p', { class: 'tile-note' }, progressBits.length ? progressBits.join(' · ') : 'Waiting to hear back')
      ),
      h(
        'section',
        { class: 'tile' },
        h('p', { class: 'tile-label' }, 'Response rate'),
        h('p', { class: 'tile-value' }, `${Math.round((st.responseRate || 0) * 100)}%`),
        h('p', { class: 'tile-note' }, st.recentApplied ? `From ${plural(st.recentApplied, 'application')} in 90 days` : 'No applications yet')
      )
    );

    // Best roles
    const bestSec = h(
      'section',
      { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, 'Best roles to apply to'), h('a', { class: 'link', href: '#roles' }, 'All roles')),
      best.length
        ? h('div', { class: 'mini-list' }, best.map((j) => miniRow(j)))
        : emptyState('search', 'Nothing new to apply to', 'Open jobs on LinkedIn and Sift scores each one. Strong matches land here.')
    );

    // Follow-ups
    const followSec = h(
      'section',
      { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, 'Follow-ups due'), due.length ? h('span', { class: 'count' }, String(due.length)) : null),
      due.length
        ? h(
            'ul',
            { class: 'follow-list' },
            due.slice(0, 6).map((j) =>
              h(
                'li',
                { class: 'follow' },
                h(
                  'button',
                  { class: 'follow-main', type: 'button', onclick: () => openDrawer(j.id, { focus: true }) },
                  h('span', { class: 'follow-title' }, j.company),
                  h('span', { class: 'follow-sub' }, `${j.title} · applied ${K.date(j.appliedAt)}`),
                  h('span', { class: 'due-chip' }, K.icon('clock', 13), K.due(j.followUpAt))
                ),
                h(
                  'div',
                  { class: 'follow-actions' },
                  h('button', { class: 'btn xs', type: 'button', onclick: () => followedUp(j) }, K.icon('check', 13), 'Followed up'),
                  h('button', { class: 'btn xs ghost', type: 'button', onclick: () => setStatus(j, 'ghosted') }, 'No reply')
                )
              )
            )
          )
        : h('p', { class: 'card-empty' }, 'Nothing to chase today.')
    );

    // Interviews
    const talkSec = h(
      'section',
      { class: 'card' },
      h('div', { class: 'card-head' }, h('h2', null, 'Conversations'), talks.length ? h('span', { class: 'count' }, String(talks.length)) : null),
      talks.length
        ? h(
            'div',
            { class: 'mini-list' },
            talks.map((j) => {
              const last = (j.history || []).filter((x) => x.note).slice(-1)[0];
              return miniRow(j, { lead: K.statusChip(j.status), sub: [j.company, last ? last.note : null].filter(Boolean).join(' · '), right: h('span', { class: 'mini-date' }, K.date((j.history || []).slice(-1)[0]?.at || j.updatedAt)) });
            })
          )
        : h('p', { class: 'card-empty' }, 'No screenings or interviews yet.')
    );

    const chartSec = h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', null, 'Applications per week')), weekChart(st.perWeek || [], target));

    return h(
      'div',
      { class: 'page' },
      pageHead('Today', `${today} · ${summary}`),
      setupCard(p),
      tiles,
      h('div', { class: 'today-grid' }, h('div', { class: 'col' }, bestSec, chartSec), h('div', { class: 'col' }, followSec, talkSec))
    );
  }

  // Shown on Today until the profile has a home town and some skills: scores mean little without them.
  function setupCard(p) {
    const home = p.locations && p.locations.home;
    const nSkills = (p.skills || []).length;
    if (home && nSkills) return null;
    const dp = JT.defaultProfile.salary;
    const payDone = p.salary.floor !== dp.floor || p.salary.target !== dp.target;
    const step = (done, title, text) =>
      h('li', { class: 'setup-step' + (done ? ' is-done' : '') }, h('span', { class: 'setup-tick' }, done ? K.icon('check', 13) : null), h('span', null, h('strong', null, title), h('span', { class: 'setup-text' }, text)));
    return h(
      'section',
      { class: 'card setup' },
      h('div', { class: 'card-head' }, h('div', null, h('h2', null, 'Set up your profile'), h('p', { class: 'card-sub' }, 'Sift scores every job against these. It takes a couple of minutes.'))),
      h(
        'ol',
        { class: 'setup-steps' },
        step(!!home, 'Home town', home ? `${home}: hybrid and on-site roles score by distance from here.` : 'Hybrid and on-site roles score by how far the office is.'),
        step(nSkills > 0, 'Skills', nSkills ? `${plural(nSkills, 'skill')} listed.` : 'Pick yours from the list. Fit is a neutral 50 until you do.'),
        step(payDone, 'Pay', `Floor ${K.money(p.salary.floor)}, target ${K.money(p.salary.target)}.${payDone ? '' : ' These are placeholders: set your own.'}`)
      ),
      h('div', { class: 'card-actions' }, h('a', { class: 'btn primary', href: '#settings' }, 'Open Settings'))
    );
  }

  // Single-series column chart with a target line. Value on each cap, tooltip on hover/focus.
  function weekChart(perWeek, target) {
    const vals = perWeek.map((w) => w.applied);
    const top = Math.max(target, ...vals, 1);
    const step = top <= 5 ? 1 : top <= 10 ? 2 : top <= 25 ? 5 : 10;
    const max = Math.ceil(top / step) * step;
    const ticks = [];
    for (let v = 0; v <= max; v += step * (max / step > 5 ? 2 : 1)) ticks.push(v);
    const plot = h('div', { class: 'chart-plot' });
    for (const t of ticks) plot.append(h('div', { class: 'chart-grid', style: { bottom: (100 * t) / max + '%' } }, h('span', { class: 'chart-tick' }, String(t))));
    plot.append(h('div', { class: 'chart-target', style: { bottom: (100 * target) / max + '%' } }, h('span', null, `Target ${target}`)));
    const cols = h('div', { class: 'chart-cols' });
    perWeek.forEach((w, i) => {
      const current = i === perWeek.length - 1;
      const label = current ? 'This week' : K.date(w.weekStart);
      cols.append(
        h(
          'div',
          { class: 'chart-col' + (current ? ' is-current' : ''), tabindex: '0', 'aria-label': `Week of ${K.date(w.weekStart)}: ${plural(w.applied, 'application')}` },
          h('div', { class: 'chart-bar-wrap' }, w.applied ? h('span', { class: 'chart-val' }, String(w.applied)) : null, h('div', { class: 'chart-bar', style: { height: (100 * w.applied) / max + '%' } })),
          h('span', { class: 'chart-x' }, label),
          h('span', { class: 'chart-tip', role: 'tooltip' }, `Week of ${K.date(w.weekStart)}`, h('strong', null, plural(w.applied, 'application')))
        )
      );
    });
    plot.append(cols);
    return h('div', { class: 'chart' }, plot);
  }

  async function followedUp(j) {
    const days = S.profile.followUpDays || 7;
    const history = [...(j.history || []), { at: new Date().toISOString(), status: j.status, note: 'Followed up' }];
    await ST.update(j.id, { followUpAt: new Date(Date.now() + days * DAY).toISOString(), history });
    toast(`Next nudge for ${j.company} in ${days} days`);
  }

  async function setStatus(j, status) {
    const prev = j.status;
    await ST.setStatus(j.id, status);
    if (status === 'applied' && !j.appliedVia) await ST.update(j.id, { appliedVia: 'manual' });
    if (prev !== status) toast(`${j.company}: ${K.status(status).label}`);
  }

  // ---------------------------------------------------------------- Roles
  function filteredJobs() {
    const f = S.filter;
    const ql = f.q.trim().toLowerCase();
    const rows = S.jobs.filter((j) => {
      if (f.group !== 'all' && groupOf(j) !== f.group) return false;
      if (f.workplace !== 'any' && wpOf(j) !== f.workplace) return false;
      if (f.minPay) {
        const pay = K.pay(j, j.score);
        if (!pay.max || pay.max < f.minPay) return false;
      }
      if (ql) {
        if (!j._hay) j._hay = [j.title, j.company, j.location, j.notes, ((j.score && j.score.matched) || []).join(' ')].join(' ').toLowerCase();
        if (!j._hay.includes(ql)) return false;
      }
      return true;
    });
    const total = (j) => (j.score ? j.score.total : 0);
    const by = {
      score: (a, b) => total(b) - total(a),
      pay: (a, b) => (K.pay(b, b.score).max || 0) - (K.pay(a, a.score).max || 0) || total(b) - total(a),
      recent: (a, b) => String(b.postedAt || b.firstSeenAt || '').localeCompare(String(a.postedAt || a.firstSeenAt || '')),
      applied: (a, b) => String(b.appliedAt || '').localeCompare(String(a.appliedAt || '')) || total(b) - total(a),
    }[f.sort];
    return rows.sort(by || by.score);
  }

  function setFilter(patch) {
    Object.assign(S.filter, patch);
    S.limit = PAGE;
    saveFilter();
    renderView();
  }

  function renderRoles() {
    const f = S.filter;
    const counts = { open: 0, active: 0, closed: 0 };
    for (const j of S.jobs) counts[groupOf(j)]++;
    const rows = filteredJobs();

    const floor = S.profile.salary.floor;
    const target = S.profile.salary.target;
    const payOpts = [
      { value: 0, label: 'Any pay' },
      { value: 70000, label: '£70k+' },
      { value: floor, label: `${K.money(floor)}+ floor` },
      { value: 100000, label: '£100k+' },
      { value: target, label: `${K.money(target)}+ target` },
      { value: 130000, label: '£130k+' },
    ]
      .filter((o, i, a) => a.findIndex((x) => x.value === o.value) === i)
      .sort((a, b) => a.value - b.value);

    const toolbar = h(
      'div',
      { class: 'toolbar' },
      segmented(
        'Status',
        [
          { value: 'open', label: 'To apply', count: counts.open },
          { value: 'active', label: 'In progress', count: counts.active },
          { value: 'closed', label: 'Closed', count: counts.closed },
          { value: 'all', label: 'All', count: S.jobs.length },
        ],
        f.group,
        (v) => setFilter({ group: v })
      ),
      segmented(
        'Workplace',
        [
          { value: 'any', label: 'Anywhere' },
          { value: 'remote', label: 'Remote' },
          { value: 'hybrid', label: 'Hybrid' },
          { value: 'onsite', label: 'On-site' },
        ],
        f.workplace,
        (v) => setFilter({ workplace: v })
      ),
      K.select(payOpts, f.minPay, (v) => setFilter({ minPay: +v }), { label: 'Minimum pay' }),
      h(
        'div',
        { class: 'toolbar-end' },
        h('span', { class: 'toolbar-count', 'aria-live': 'polite' }, plural(rows.length, 'role')),
        K.select(
          [
            { value: 'score', label: 'Best score' },
            { value: 'pay', label: 'Highest pay' },
            { value: 'recent', label: 'Newest' },
            { value: 'applied', label: 'Recently applied' },
          ],
          f.sort,
          (v) => setFilter({ sort: v }),
          { label: 'Sort by' }
        )
      )
    );

    let body;
    if (!S.jobs.length) {
      body = emptyState('search', 'No jobs yet', 'Browse jobs on LinkedIn and Sift scores every one you open. You can also add a job by hand.', h('button', { class: 'btn primary', type: 'button', onclick: () => openAdd() }, K.icon('plus', 16), 'Add a job'));
    } else if (!rows.length) {
      body = emptyState('search', 'No roles match', f.q ? `Nothing matches “${f.q}” with these filters.` : 'Try a wider filter.', h('button', { class: 'btn', type: 'button', onclick: () => { qInput.value = ''; setFilter({ group: 'all', workplace: 'any', minPay: 0, q: '' }); } }, 'Clear filters'));
    } else {
      const sortHead = (label, key, cls) => {
        const on = f.sort === key;
        return h(
          'th',
          { class: cls, scope: 'col', 'aria-sort': on ? 'descending' : null },
          h('button', { class: 'th-sort' + (on ? ' is-on' : ''), type: 'button', onclick: () => setFilter({ sort: key }) }, label, on ? K.icon('arrowDown', 12) : null)
        );
      };
      const tbody = h('tbody');
      const shown = rows.slice(0, S.limit);
      for (const j of shown) tbody.append(roleRow(j));
      body = h(
        'div',
        { class: 'table-wrap' },
        h(
          'table',
          { class: 'roles' },
          h(
            'thead',
            null,
            h(
              'tr',
              null,
              sortHead('Score', 'score', 'c-score'),
              h('th', { class: 'c-role', scope: 'col' }, 'Role'),
              sortHead('Pay', 'pay', 'c-pay'),
              h('th', { class: 'c-parts', scope: 'col' }, h('span', { class: 'parts-head' }, K.PARTS.map(([k]) => h('span', null, K.PART_SHORT[k])))),
              sortHead('Status', 'applied', 'c-status'),
              sortHead('Posted', 'recent', 'c-posted')
            )
          ),
          tbody
        ),
        rows.length > shown.length
          ? h('div', { class: 'more' }, h('button', { class: 'btn', type: 'button', onclick: () => { S.limit += PAGE; renderView(); } }, `Show ${Math.min(PAGE, rows.length - shown.length)} more`), h('span', { class: 'muted' }, `${shown.length} of ${rows.length}`))
          : null
      );
    }

    return h('div', { class: 'page is-wide' }, pageHead('Roles', 'Ranked by pay, skills fit, location, level and your odds.'), toolbar, body);
  }

  function roleRow(j) {
    const s = j.score;
    const v = K.verdict(s);
    const pay = K.pay(j, s);
    const prior = K.priorApps(j, s);
    const grp = groupOf(j);
    const flags = K.sortFlags(s && s.flags).filter((x) => x.level !== 'good');
    const shownFlags = flags.slice(0, 2);

    let statusSub = null;
    if (j.followUpAt && grp === 'active') {
      const late = Date.parse(j.followUpAt) <= Date.now();
      statusSub = h('span', { class: 'st-sub' + (late ? ' is-due' : '') }, late ? `Follow up ${K.due(j.followUpAt)}` : `Applied ${K.date(j.appliedAt)}`);
    } else if (j.appliedAt) statusSub = h('span', { class: 'st-sub' }, `Applied ${K.date(j.appliedAt)}`);

    const parts = h('div', { class: 'parts' });
    for (const [k, name] of K.PARTS) {
      const p = s && s.parts && s.parts[k];
      parts.append(p ? K.meter(p.score, { label: name, title: `${name} ${p.score}: ${p.label}` }) : h('span', { class: 'meter is-empty' }));
    }

    const tr = h(
      'tr',
      {
        class: 'row' + (j.id === S.selected ? ' is-sel' : '') + (grp === 'closed' ? ' is-closed' : '') + (prior.level === 'stop' && !prior.self ? ' is-dup' : ''),
        dataset: { id: j.id },
      },
      h('td', { class: 'c-score' }, K.scorePill(s, { size: 'm' }), h('span', { class: `verdict-text v-${v.id} small` }, v.label)),
      h(
        'td',
        { class: 'c-role' },
        h('button', { class: 'r-title', type: 'button' }, j.title),
        h('span', { class: 'r-sub' }, [j.company, K.place(j.location), K.workplace(wpOf(j))].filter(Boolean).join(' · ')),
        prior.level === 'stop' && !prior.self
          ? h('span', { class: 'r-flags' }, h('span', { class: 'dup-chip' }, K.icon('stop', 12), `Applied before${prior.lastApplied ? ' · ' + K.date(prior.lastApplied) : ''}`))
          : shownFlags.length
            ? h('span', { class: 'r-flags' }, shownFlags.map(K.flagChip), flags.length > 2 ? h('span', { class: 'more-flags' }, `+${flags.length - 2}`) : null)
            : null
      ),
      h('td', { class: 'c-pay' }, h('span', { class: 'pay' + (pay.estimated ? ' is-est' : '') + (pay.none ? ' is-none' : '') }, pay.text), pay.sub ? h('span', { class: 'pay-sub' }, pay.sub) : null),
      h('td', { class: 'c-parts' }, parts),
      h('td', { class: 'c-status' }, j.status === 'new' ? h('span', { class: 'st-new' }, 'New') : K.statusChip(j.status), statusSub),
      h('td', { class: 'c-posted' }, h('span', null, j.postedAt ? K.ago(j.postedAt) : '–'), j.applicants != null ? h('span', { class: 'st-sub' }, plural(j.applicants, 'applicant')) : null)
    );
    return tr;
  }

  // Row clicks (delegated)
  viewEl.addEventListener('click', (e) => {
    const tr = e.target.closest('tr.row');
    if (tr && !e.target.closest('a')) openDrawer(tr.dataset.id, { focus: e.target.closest('.r-title') ? true : false });
  });

  // ---------------------------------------------------------------- Pipeline
  function renderPipeline() {
    const cols = ['applied', 'screening', 'interview', 'offer'];
    const ghostDays = S.profile.ghostAfterDays || 30;
    const board = h('div', { class: 'board' });
    for (const status of cols) {
      const jobs = S.jobs
        .filter((j) => j.status === status)
        .sort((a, b) => String(a.followUpAt || '9').localeCompare(String(b.followUpAt || '9')) || String(b.appliedAt || '').localeCompare(String(a.appliedAt || '')));
      const st = K.status(status);
      const list = h('div', { class: 'lane-list' });
      for (const j of jobs) list.append(pipeCard(j, ghostDays));
      if (!jobs.length) list.append(h('p', { class: 'lane-empty' }, status === 'offer' ? 'Offers land here' : 'Drag a card here'));
      const lane = h(
        'section',
        { class: 'lane', dataset: { status }, 'aria-label': `${st.label}, ${jobs.length}` },
        h('header', { class: 'lane-head' }, K.statusChip(status), h('span', { class: 'count' }, String(jobs.length))),
        list
      );
      lane.addEventListener('dragover', (e) => {
        e.preventDefault();
        lane.classList.add('is-over');
      });
      lane.addEventListener('dragleave', (e) => {
        if (!lane.contains(e.relatedTarget)) lane.classList.remove('is-over');
      });
      lane.addEventListener('drop', (e) => {
        e.preventDefault();
        lane.classList.remove('is-over');
        const id = e.dataTransfer.getData('text/x-sift-id');
        const j = S.byId.get(id);
        if (j && j.status !== status) setStatus(j, status);
      });
      board.append(lane);
    }

    const closed = ['rejected', 'ghosted', 'withdrawn'];
    const closedJobs = S.jobs.filter((j) => closed.includes(j.status));
    const closedSummary = closed.map((s) => `${S.jobs.filter((j) => j.status === s).length} ${K.status(s).label.toLowerCase()}`).join(' · ');
    const closedSec = h(
      'details',
      { class: 'closed' },
      h('summary', null, K.icon('chevronRight', 14, 'closed-chev'), h('strong', null, 'Closed'), h('span', { class: 'muted' }, ` · ${closedSummary}`)),
      closedJobs.length
        ? h('div', { class: 'mini-list' }, closedJobs.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).map((j) => miniRow(j, { lead: K.statusChip(j.status), right: h('span', { class: 'mini-date' }, K.date(j.appliedAt)) })))
        : h('p', { class: 'card-empty' }, 'Nothing closed yet.')
    );

    const activeCount = S.jobs.filter((j) => groupOf(j) === 'active').length;
    return h('div', { class: 'page is-wide' }, pageHead('Pipeline', `${plural(activeCount, 'application')} in progress. Drag a card to move it, or change the status in its details.`), board, closedSec);
  }

  function pipeCard(j, ghostDays) {
    const pay = K.pay(j, j.score);
    const days = j.appliedAt ? Math.floor((Date.now() - Date.parse(j.appliedAt)) / DAY) : null;
    const due = j.followUpAt && Date.parse(j.followUpAt) <= Date.now();
    const last = (j.history || []).filter((x) => x.note).slice(-1)[0];
    const card = h(
      'article',
      { class: 'pcard' + (j.id === S.selected ? ' is-sel' : ''), draggable: 'true', dataset: { id: j.id } },
      h('div', { class: 'pcard-top' }, K.scorePill(j.score), h('span', { class: 'pcard-co' }, j.company)),
      h('button', { class: 'pcard-title', type: 'button', onclick: () => openDrawer(j.id, { focus: true }) }, j.title),
      h('p', { class: 'pcard-meta' }, [pay.none ? null : pay.text, K.workplace(wpOf(j))].filter(Boolean).join(' · ')),
      last ? h('p', { class: 'pcard-note' }, K.icon('note', 12), last.note) : null,
      h(
        'div',
        { class: 'pcard-foot' },
        h('span', null, j.appliedAt ? `Applied ${K.date(j.appliedAt)}${days != null ? ` · ${days}d` : ''}` : ''),
        due ? h('span', { class: 'due-chip' }, K.icon('clock', 12), 'Follow up') : null
      ),
      j.status === 'applied' && days != null && days >= ghostDays
        ? h('button', { class: 'pcard-ghost', type: 'button', onclick: () => setStatus(j, 'ghosted') }, `No reply in ${days} days · mark as no reply`)
        : null
    );
    card.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/x-sift-id', j.id);
      e.dataTransfer.effectAllowed = 'move';
      card.classList.add('is-drag');
    });
    card.addEventListener('dragend', () => card.classList.remove('is-drag'));
    return card;
  }

  // ---------------------------------------------------------------- Drawer
  function openDrawer(id, { focus } = {}) {
    if (!S.byId.has(id)) return;
    S.selected = id;
    drawer.hidden = false;
    document.body.classList.add('has-drawer');
    renderDrawer();
    for (const el of $$('[data-id].is-sel', viewEl)) el.classList.remove('is-sel');
    for (const el of $$(`[data-id="${CSS.escape(id)}"]`, viewEl)) el.classList.add('is-sel');
    writeHash();
    if (focus) {
      const t = $('.d-title', drawer);
      if (t) t.focus({ preventScroll: true });
    }
  }

  function closeDrawer() {
    const was = S.selected;
    S.selected = null;
    drawer.hidden = true;
    document.body.classList.remove('has-drawer');
    for (const el of $$('[data-id].is-sel', viewEl)) el.classList.remove('is-sel');
    writeHash();
    if (was) {
      const row = $(`[data-id="${CSS.escape(was)}"] .r-title, [data-id="${CSS.escape(was)}"]`, viewEl);
      if (row && row.focus) row.focus({ preventScroll: true });
    }
  }

  function section(title, ...kids) {
    return h('section', { class: 'd-sec' }, title ? h('h3', { class: 'd-h' }, title) : null, ...kids);
  }

  function renderDrawer() {
    const j = S.byId.get(S.selected);
    if (!j) return closeDrawer();
    // Don't rebuild under the cursor while a note is being typed.
    const active = document.activeElement;
    if (active && drawer.contains(active) && active.tagName === 'TEXTAREA' && drawer.dataset.id === j.id) return;
    const scrollEl = $('.d-scroll', drawer);
    const keepScroll = drawer.dataset.id === j.id && scrollEl ? scrollEl.scrollTop : 0;
    const key = drawer.dataset.id === j.id ? focusKey(drawer) : null;
    drawer.dataset.id = j.id;
    K.clear(drawer);

    const s = j.score || {};
    const v = K.verdict(s);
    const prior = K.priorApps(j, s);
    const grp = groupOf(j);

    // Head
    const head = h(
      'header',
      { class: 'd-head' },
      h(
        'div',
        { class: 'd-bar' },
        K.statusSelect(j.status, (st) => setStatus(j, st), { label: 'Status', id: 'd-status' }),
        h('span', { class: 'toolbar-spacer' }),
        j.url ? h('a', { class: 'btn s', href: j.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open posting', K.icon('external', 14)) : null,
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close details', title: 'Close (Esc)', onclick: closeDrawer }, K.icon('x', 18))
      ),
      h('h2', { class: 'd-title', tabindex: '-1' }, j.title),
      h('p', { class: 'd-sub' }, [j.company, j.location, K.workplace(wpOf(j)), K.employment(j.employmentType)].filter(Boolean).join(' · '))
    );

    const scroll = h('div', { class: 'd-scroll' });

    // Alerts
    if (prior.level === 'stop' && !prior.self) {
      const list = [...(prior.same ? [prior.same] : []), ...prior.similar];
      scroll.append(
        h(
          'div',
          { class: 'd-alert is-stop', role: 'alert' },
          K.icon('stop', 22),
          h(
            'div',
            null,
            h('p', { class: 'd-alert-title' }, `You applied to ${prior.same ? 'this role' : 'a near-identical role'}${prior.lastApplied ? ' on ' + K.date(prior.lastApplied) : ''}`),
            h('ul', { class: 'd-alert-list' }, list.map((x) => h('li', null, h('button', { class: 'linkish', type: 'button', onclick: () => openDrawer(x.id, { focus: true }) }, x.title), ` · ${K.status(x.status).label}${x.appliedAt ? ' · ' + K.date(x.appliedAt) : ''}`)))
          )
        )
      );
    }
    if (j.externalClickAt && grp === 'open') {
      scroll.append(
        h(
          'div',
          { class: 'd-alert is-info' },
          K.icon('external', 18),
          h('div', null, h('p', { class: 'd-alert-title' }, 'Did you finish applying on their site?'), h('p', { class: 'd-alert-sub' }, `You opened the company's application page on ${K.date(j.externalClickAt)}.`)),
          h('div', { class: 'd-alert-actions' }, h('button', { class: 'btn s primary', type: 'button', onclick: () => setStatus(j, 'applied') }, 'Yes, applied'), h('button', { class: 'btn s', type: 'button', onclick: () => ST.update(j.id, { externalClickAt: null }) }, 'Not yet'))
        )
      );
    }

    // Score
    const partsTable = h('div', { class: 'd-parts', role: 'list' });
    for (const [k, name] of K.PARTS) {
      const p = s.parts && s.parts[k];
      if (!p) continue;
      partsTable.append(
        h(
          'div',
          { class: 'd-part', role: 'listitem' },
          h('span', { class: 'd-part-name' }, name, h('span', { class: 'd-part-w', title: 'Weight in the total' }, `${p.weight}%`)),
          K.meter(p.score, { label: name }),
          h('span', { class: 'd-part-num' }, String(p.score)),
          h('span', { class: 'd-part-label' }, p.label)
        )
      );
    }
    scroll.append(
      section(
        null,
        h(
          'div',
          { class: 'd-score' },
          K.scorePill(s, { size: 'l' }),
          h('div', null, h('p', { class: `d-verdict verdict-text v-${v.id}` }, v.long), h('p', { class: 'd-of' }, s.total != null ? `${s.total} of 100, weighted as shown` : 'Not scored yet'))
        ),
        partsTable
      )
    );

    // Flags + skills
    const flags = K.sortFlags(s.flags);
    if (flags.length) scroll.append(section('Flags', h('div', { class: 'chips' }, flags.map(K.flagChip))));
    const matched = s.matched || [];
    const missing = s.missing || [];
    if (matched.length || missing.length) {
      scroll.append(
        section(
          'Skills',
          matched.length ? h('div', { class: 'chips' }, matched.map((x) => h('span', { class: 'skill has' }, K.icon('check', 12), x))) : null,
          missing.length ? h('div', { class: 'chips d-gaps' }, h('span', { class: 'd-gap-label' }, 'Asked for, not on your profile'), missing.map((x) => h('span', { class: 'skill gap' }, x))) : null
        )
      );
    }

    // At this company
    const same = S.jobs.filter((o) => o.id !== j.id && o.companyKey && o.companyKey === j.companyKey);
    if (same.length) {
      scroll.append(
        section(
          `Also at ${j.company}`,
          h('div', { class: 'mini-list' }, same.map((o) => miniRow(o, { lead: K.statusChip(o.status), sub: o.appliedAt ? `Applied ${K.date(o.appliedAt)}` : `Seen ${K.date(o.firstSeenAt)}`, right: K.scorePill(o.score) })))
        )
      );
    }

    // Follow-up + salary
    const fu = h('input', { type: 'date', class: 'input', id: 'd-follow', value: K.isoDate(j.followUpAt) });
    fu.addEventListener('change', () => ST.update(j.id, { followUpAt: K.fromIsoDate(fu.value) }));
    const quick = (days, label) =>
      h('button', { class: 'btn xs', type: 'button', onclick: () => ST.update(j.id, { followUpAt: new Date(Date.now() + days * DAY).toISOString() }) }, label);
    const salIn = h('input', { type: 'text', class: 'input', id: 'd-salary', placeholder: 'e.g. £95–110k or £600/day', value: (j.salary && j.salary.text) || '' });
    const salMsg = h('span', { class: 'field-msg', 'aria-live': 'polite' });
    salIn.addEventListener('change', async () => {
      const t = salIn.value.trim();
      if (!t) {
        await ST.update(j.id, { salary: null });
        return;
      }
      const parsed = JT.salary.parse(t) || JT.salary.parse('£' + t);
      if (!parsed) {
        salMsg.textContent = 'Couldn’t read that. Try “£95–110k” or “£600/day”.';
        return;
      }
      await ST.update(j.id, { salary: { ...parsed, text: t } });
    });
    scroll.append(
      section(
        'Follow-up and pay',
        h(
          'div',
          { class: 'd-fields' },
          h('div', { class: 'field' }, h('label', { class: 'field-label', for: 'd-follow' }, 'Next follow-up'), h('span', { class: 'field-row' }, fu, quick(3, '+3 days'), quick(7, '+1 week'), j.followUpAt ? h('button', { class: 'btn xs ghost', type: 'button', onclick: () => ST.update(j.id, { followUpAt: null }) }, 'Clear') : null)),
          h('div', { class: 'field' }, h('label', { class: 'field-label', for: 'd-salary' }, 'Salary'), salIn, salMsg)
        )
      )
    );

    // Notes (autosave)
    const ta = h('textarea', { class: 'input d-notes', rows: '5', id: 'd-notes', placeholder: 'Recruiter name, salary talk, interview prep, next steps…' });
    ta.value = j.notes || '';
    const savedMsg = h('span', { class: 'field-msg', 'aria-live': 'polite' });
    let noteTimer;
    const saveNote = async () => {
      clearTimeout(noteTimer);
      if (ta.value === (S.byId.get(j.id)?.notes || '')) return;
      await ST.update(j.id, { notes: ta.value });
      savedMsg.textContent = 'Saved';
    };
    ta.addEventListener('input', () => {
      savedMsg.textContent = '';
      clearTimeout(noteTimer);
      noteTimer = setTimeout(saveNote, 700);
    });
    ta.addEventListener('blur', saveNote);
    scroll.append(section('Notes', h('label', { class: 'sr-only', for: 'd-notes' }, 'Notes'), ta, savedMsg));

    // History
    const events = [...(j.history || [])].sort((a, b) => String(b.at).localeCompare(String(a.at)));
    scroll.append(
      section(
        'History',
        h(
          'ol',
          { class: 'timeline' },
          events.map((e) => h('li', null, h('span', { class: 'tl-dot t-' + K.status(e.status).tone }), h('span', { class: 'tl-text' }, h('strong', null, e.note === 'Followed up' ? 'Followed up' : K.status(e.status).label), e.note && e.note !== 'Followed up' ? ` · ${e.note}` : ''), h('span', { class: 'tl-date' }, K.date(e.at)))),
          h('li', null, h('span', { class: 'tl-dot t-neutral' }), h('span', { class: 'tl-text' }, h('strong', null, 'First seen'), j.source && j.source !== 'manual' ? ` on ${j.source === 'linkedin' ? 'LinkedIn' : j.source}` : ' (added by hand)'), h('span', { class: 'tl-date' }, K.date(j.firstSeenAt)))
        )
      )
    );

    // Description
    if (j.description) {
      scroll.append(section(null, h('details', { class: 'd-desc' }, h('summary', null, K.icon('chevronRight', 14, 'closed-chev'), 'Job description'), h('div', { class: 'd-desc-text' }, j.description))));
    }

    scroll.append(
      h(
        'footer',
        { class: 'd-foot' },
        h('span', { class: 'muted' }, [j.postedAt ? `Posted ${K.date(j.postedAt)}` : null, j.applicants != null ? plural(j.applicants, 'applicant') : null, j.reposted ? 'reposted' : null].filter(Boolean).join(' · ')),
        h('button', { class: 'btn s danger', type: 'button', onclick: () => removeJob(j) }, K.icon('trash', 14), 'Remove')
      )
    );

    drawer.append(head, scroll);
    if (keepScroll) scroll.scrollTop = keepScroll;
    restoreFocus(drawer, key);
  }

  async function removeJob(j) {
    const copy = { ...j };
    delete copy.score;
    delete copy._hay;
    closeDrawer();
    await ST.remove(j.id);
    toast(`Removed ${j.title}`, {
      label: 'Undo',
      run: async () => {
        await ST.upsert(copy);
        toast('Restored');
      },
    });
  }

  // ---------------------------------------------------------------- Add a job
  function openAdd(prefill = {}) {
    K.clear(dlg);
    const f = { url: prefill.url || '', title: prefill.title || '', company: prefill.company || '', salary: '', workplace: '', location: '', status: 'new', description: '' };
    const field = (id, label, input, hint) => h('div', { class: 'field' }, h('label', { class: 'field-label', for: id }, label), input, hint || null);
    const inp = (id, key, attrs = {}) => {
      const el = h('input', { class: 'input', id, name: key, type: 'text', autocomplete: 'off', ...attrs });
      el.value = f[key];
      el.addEventListener('input', () => {
        f[key] = el.value;
        check();
      });
      return el;
    };
    const urlIn = inp('add-url', 'url', { type: 'url', placeholder: 'https://' });
    const titleIn = inp('add-title', 'title', { required: true, placeholder: 'Lead Software Engineer' });
    const coIn = inp('add-company', 'company', { required: true, placeholder: 'Company name' });
    const salIn = inp('add-salary', 'salary', { placeholder: '£95–110k, £600/day…' });
    const locIn = inp('add-location', 'location', { placeholder: 'London, Manchester, UK…' });
    const desc = h('textarea', { class: 'input', id: 'add-desc', rows: '4', placeholder: 'Paste it in and Sift scores the skills fit' });
    desc.addEventListener('input', () => (f.description = desc.value));
    const salMsg = h('span', { class: 'field-msg' });
    const dupBox = h('div', { class: 'add-dup', 'aria-live': 'polite' });
    const wpSeg = h('div');
    const stSeg = h('div');
    const drawSegs = () => {
      K.clear(wpSeg).append(segmented('Workplace', [{ value: 'remote', label: 'Remote' }, { value: 'hybrid', label: 'Hybrid' }, { value: 'onsite', label: 'On-site' }, { value: '', label: 'Not sure' }], f.workplace, (v) => { f.workplace = v; drawSegs(); }));
      K.clear(stSeg).append(segmented('Status', [{ value: 'new', label: 'New' }, { value: 'saved', label: 'Saved' }, { value: 'applied', label: 'Applied' }], f.status, (v) => { f.status = v; drawSegs(); }));
    };
    drawSegs();

    function check() {
      // Salary read-back
      const t = f.salary.trim();
      const parsed = t ? JT.salary.parse(t) || JT.salary.parse('£' + t) : null;
      salMsg.textContent = t ? (parsed ? `Reads as ${K.moneyRange(parsed.min, parsed.max, parsed.currency, parsed.period)}${parsed.period === 'year' ? ' a year' : ''}` : 'Couldn’t read that yet') : '';
      // Duplicates while typing
      K.clear(dupBox);
      const liId = K.linkedInId(f.url);
      const key = JT.text.companyKey(f.company);
      if (liId && S.byId.has('li:' + liId)) {
        const ex = S.byId.get('li:' + liId);
        dupBox.append(h('p', { class: 'add-warn is-stop' }, K.icon('stop', 16), `Already tracked: ${ex.title} at ${ex.company} (${K.status(ex.status).label})`));
        return;
      }
      if (!key) return;
      const at = S.jobs.filter((o) => o.companyKey === key);
      if (!at.length) return;
      const sim = f.title ? at.filter((o) => JT.text.titleSimilarity(o.title, f.title) >= 0.75) : [];
      const appliedSim = sim.filter(K.isApplied);
      if (appliedSim.length) dupBox.append(h('p', { class: 'add-warn is-stop' }, K.icon('stop', 16), `You applied to ${appliedSim[0].title} here on ${K.date(appliedSim[0].appliedAt)}`));
      else if (sim.length) dupBox.append(h('p', { class: 'add-warn' }, K.icon('info', 16), `Already tracked: ${sim[0].title} (${K.status(sim[0].status).label})`));
      else {
        const applied = at.filter(K.isApplied);
        if (applied.length) dupBox.append(h('p', { class: 'add-warn' }, K.icon('building', 16), `You've applied at ${at[0].company} before: ${applied.map((o) => o.title).slice(0, 2).join(', ')}`));
      }
    }

    const form = h(
      'form',
      { class: 'modal-body', method: 'dialog', novalidate: true },
      h('header', { class: 'modal-head' }, h('h2', { id: 'add-title' }, 'Add a job'), h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: () => dlg.close() }, K.icon('x', 18))),
      h('p', { class: 'modal-sub' }, 'For roles found off LinkedIn. Sift scores it like any other.'),
      field('add-url', 'Link to the posting', urlIn),
      h('div', { class: 'field-2' }, field('add-title', 'Job title', titleIn), field('add-company', 'Company', coIn)),
      dupBox,
      h('div', { class: 'field-2' }, field('add-salary', 'Salary', salIn, salMsg), field('add-location', 'Location', locIn)),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Workplace'), wpSeg),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Status'), stSeg),
      field('add-desc', 'Job description (optional)', desc),
      h('p', { class: 'form-err', 'aria-live': 'assertive' }),
      h('footer', { class: 'modal-foot' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => dlg.close() }, 'Cancel'), h('button', { class: 'btn primary', type: 'submit' }, K.icon('plus', 16), 'Add job'))
    );
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = $('.form-err', form);
      if (!f.title.trim() || !f.company.trim()) {
        err.textContent = 'Add a job title and a company.';
        (f.title.trim() ? coIn : titleIn).focus();
        return;
      }
      const liId = K.linkedInId(f.url);
      const t = f.salary.trim();
      const salary = t ? (() => { const p = JT.salary.parse(t) || JT.salary.parse('£' + t); return p ? { ...p, text: t } : null; })() : null;
      const partial = {
        ...(liId ? { id: 'li:' + liId, source: 'linkedin', sourceId: liId } : { source: 'manual', sourceId: Date.now().toString(36) }),
        url: f.url.trim() || null,
        title: f.title.trim(),
        company: f.company.trim(),
        location: f.location.trim(),
        workplace: f.workplace || null,
        salary,
        description: f.description.trim(),
      };
      const job = await ST.upsert(partial);
      if (f.status !== 'new') await ST.setStatus(job.id, f.status);
      if (f.status === 'applied') await ST.update(job.id, { appliedVia: 'manual' });
      dlg.close();
      await reload();
      toast(`Added ${job.title}`);
      openDrawer(job.id, { focus: true });
    });
    dlg.append(form);
    check();
    dlg.showModal();
    (f.url ? (f.title ? coIn : titleIn) : urlIn).focus();
  }
  $('#add-btn').addEventListener('click', () => openAdd());
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) dlg.close();
  });

  // ---------------------------------------------------------------- Settings
  function renderSettings() {
    if (!S.draft) S.draft = structuredClone(S.profile);
    const d = S.draft;
    const bar = h(
      'div',
      { class: 'save-bar', hidden: !S.dirty },
      h('span', null, 'Unsaved changes. Saving rescores every job.'),
      h('button', { class: 'btn ghost', type: 'button', onclick: () => { S.draft = null; S.dirty = false; renderView(); } }, 'Discard'),
      h('button', { class: 'btn primary', type: 'button', onclick: saveProfile }, 'Save and rescore')
    );
    const dirty = () => {
      S.dirty = true;
      bar.hidden = false;
    };

    const num = (id, value, onSet, attrs = {}) => {
      const el = h('input', { class: 'input num', id, type: 'number', inputmode: 'numeric', ...attrs });
      el.value = value;
      el.addEventListener('input', () => {
        if (el.value === '') return;
        onSet(+el.value);
        dirty();
      });
      return el;
    };
    const affix = (pre, input, post) => h('span', { class: 'affix' }, pre ? h('span', { class: 'affix-pre' }, pre) : null, input, post ? h('span', { class: 'affix-post' }, post) : null);
    const row = (id, label, control, hint) => h('div', { class: 'set-row' }, h('div', { class: 'set-label' }, h('label', { for: id }, label), hint ? h('p', { class: 'set-hint' }, hint) : null), h('div', { class: 'set-control' }, control));
    const toggle = (id, checked, onSet) => {
      const el = h('input', { type: 'checkbox', class: 'switch', id, role: 'switch', checked });
      el.addEventListener('change', () => {
        onSet(el.checked);
        dirty();
      });
      return el;
    };
    const card = (title, sub, ...kids) => h('section', { class: 'card set-card' }, h('div', { class: 'card-head' }, h('div', null, h('h2', null, title), sub ? h('p', { class: 'card-sub' }, sub) : null)), ...kids);

    // Pay
    const pay = card(
      'Pay',
      'These set how the pay score is drawn.',
      row('s-floor', 'Salary floor', affix('£', num('s-floor', Math.round(d.salary.floor / 1000), (v) => (d.salary.floor = v * 1000), { min: 0, max: 500 }), 'k'), 'Below this, a role scores low on pay and gets flagged.'),
      row('s-target', 'Target salary', affix('£', num('s-target', Math.round(d.salary.target / 1000), (v) => (d.salary.target = v * 1000), { min: 0, max: 500 }), 'k'), 'At or above this, pay scores near full marks.'),
      row('s-day', 'Day-rate floor', affix('£', num('s-day', d.salary.dayRateFloor, (v) => (d.salary.dayRateFloor = v), { min: 0, max: 3000 }), '/day'), 'For contract roles.')
    );

    // Rhythm
    const rhythm = card(
      'Weekly rhythm',
      null,
      row('s-week', 'Weekly target', affix('', num('s-week', d.weeklyTarget, (v) => (d.weeklyTarget = v), { min: 1, max: 100 }), 'applications')),
      row('s-fu', 'Follow up after', affix('', num('s-fu', d.followUpDays, (v) => (d.followUpDays = v), { min: 1, max: 60 }), 'days'), 'Set when you mark a job as applied.'),
      row('s-ghost', 'Suggest “No reply” after', affix('', num('s-ghost', d.ghostAfterDays, (v) => (d.ghostAfterDays = v), { min: 7, max: 180 }), 'days'))
    );

    // Where
    const homeList = h('datalist', { id: 's-home-list' }, ...JT.places.names.map((n) => h('option', { value: n })));
    const homeIn = h('input', { class: 'input', id: 's-home', type: 'text', list: 's-home-list', autocomplete: 'off', placeholder: 'Your nearest town' });
    homeIn.value = d.locations.home || '';
    const homeMsg = h('p', { class: 'set-hint', id: 's-home-msg' });
    const drawHome = () => {
      const p = JT.places.lookup(homeIn.value);
      homeMsg.textContent = !homeIn.value.trim() ? 'Empty: distance isn’t scored.' : p ? '' : 'Sift doesn’t know this town. Pick the nearest one from the list.';
      homeIn.setAttribute('aria-invalid', String(!!homeIn.value.trim() && !p));
    };
    homeIn.addEventListener('input', () => {
      const p = JT.places.lookup(homeIn.value);
      if (p || !homeIn.value.trim()) d.locations.home = p ? p.name : '';
      drawHome();
      dirty();
    });
    drawHome();
    const where = card(
      'Where',
      'Hybrid and on-site roles score by how far the office is from home. The closer, the higher.',
      row('s-remote', 'Remote from the UK', toggle('s-remote', d.locations.remote, (v) => (d.locations.remote = v))),
      row('s-home', 'Home town', h('div', null, homeIn, homeList, homeMsg), 'Stays on this computer. Distances are straight-line miles.'),
      row('s-near', 'Full marks within', affix('', num('s-near', d.locations.nearMiles, (v) => (d.locations.nearMiles = v), { min: 0, max: 200 }), 'miles'), 'Further than this, the location score drops the further away the office is.'),
      row('s-days', 'Most office days a week', affix('', num('s-days', d.locations.maxOfficeDays, (v) => (d.locations.maxOfficeDays = v), { min: 0, max: 5 }), 'days'), 'Fewer office days make a far office count less.'),
      row('s-onsite', 'Consider on-site roles', toggle('s-onsite', d.locations.onsite, (v) => (d.locations.onsite = v)), 'Off: on-site roles are flagged and score low.'),
      row('s-onsite-max', 'Furthest on-site office', affix('', num('s-onsite-max', d.locations.onsiteMaxMiles, (v) => (d.locations.onsiteMaxMiles = v), { min: 0, max: 500 }), 'miles'), 'Further than this, an on-site role is a deal-breaker.')
    );

    // Weights
    const total = h('span', { class: 'weights-total' });
    const drawTotal = () => {
      const t = Object.values(d.weights).reduce((a, b) => a + (+b || 0), 0);
      total.textContent = `Total ${t}`;
      total.classList.toggle('is-off', t !== 100);
      total.title = t !== 100 ? 'Scaled to 100 when you save' : '';
    };
    const weights = h('div', { class: 'weights' });
    for (const [k, name] of K.PARTS) {
      const out = h('output', { class: 'w-out', for: 'w-' + k }, String(d.weights[k]));
      const range = h('input', { type: 'range', id: 'w-' + k, min: 0, max: 60, step: 1, class: 'range' });
      range.value = d.weights[k];
      range.addEventListener('input', () => {
        d.weights[k] = +range.value;
        out.textContent = range.value;
        drawTotal();
        dirty();
      });
      weights.append(h('label', { class: 'w-row', for: 'w-' + k }, h('span', { class: 'w-name' }, name), range, out));
    }
    drawTotal();
    const wCard = card('Score weights', 'How much each part counts towards the total. Scaled to 100 on save.', weights, h('div', { class: 'weights-foot' }, total));

    // Skills
    const skillsBox = h('div', { class: 'skills-table' });
    const WEIGHT_OPTS = [
      { value: 3, label: 'Core' },
      { value: 2, label: 'Strong' },
      { value: 1, label: 'Supporting' },
    ];
    const drawSkills = () => {
      K.clear(skillsBox);
      if (d.skills.length) skillsBox.append(h('div', { class: 'sk-head' }, h('span', null, 'Skill'), h('span', null, 'Weight'), h('span', null, 'Words that count as a match'), h('span', null)));
      d.skills.forEach((sk, i) => {
        const name = h('input', { class: 'input', type: 'text', 'aria-label': 'Skill name' });
        name.value = sk.name;
        name.addEventListener('input', () => { sk.name = name.value; dirty(); });
        const terms = h('input', { class: 'input', type: 'text', 'aria-label': `Match words for ${sk.name}` });
        terms.value = (sk.terms || []).join(', ');
        terms.addEventListener('input', () => { sk.terms = terms.value.split(',').map((x) => x.trim()).filter(Boolean); dirty(); });
        skillsBox.append(
          h(
            'div',
            { class: 'sk-row' },
            name,
            K.select(WEIGHT_OPTS, sk.weight, (v) => { sk.weight = +v; dirty(); }, { label: `Weight for ${sk.name}` }),
            terms,
            h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Remove ${sk.name}`, title: 'Remove', onclick: () => { d.skills.splice(i, 1); dirty(); drawSkills(); redrawPicks(); } }, K.icon('trash', 16))
          )
        );
      });
    };
    // One-click picks from the skill library, for anything not already listed as a skill or a gap.
    const used = () => new Set([...d.skills, ...d.gaps].map((x) => String(x.name).trim().toLowerCase()));
    const picker = (label, onPick) => {
      const box = h('div', { class: 'picks' });
      const draw = () => {
        const u = used();
        const left = (JT.skillLibrary || []).filter((x) => !u.has(x.name.toLowerCase()));
        K.clear(box);
        if (!left.length) return;
        box.append(
          h('p', { class: 'set-hint' }, label),
          h('div', { class: 'chips' }, left.map((x) => h('button', { class: 'pick', type: 'button', title: x.terms.join(', '), onclick: () => { onPick(x); dirty(); redrawPicks(); } }, K.icon('plus', 12), x.name)))
        );
      };
      draw();
      box.redraw = draw;
      return box;
    };
    const skillPicks = picker('Add common skills (you can set the weight after):', (x) => { d.skills.push({ name: x.name, weight: 2, terms: [...x.terms] }); drawSkills(); });
    const gapPicks = picker('Add tech you don’t do:', (x) => { d.gaps.push({ name: x.name, terms: [...x.terms] }); drawGaps(); });
    const redrawPicks = () => { skillPicks.redraw(); gapPicks.redraw(); };
    drawSkills();
    const skills = card(
      'Skills',
      'Core skills count three times as much as supporting ones. Words match whole words; start one with = to make it case-sensitive.',
      skillsBox,
      skillPicks,
      h('div', { class: 'card-actions' }, h('button', { class: 'btn s', type: 'button', onclick: () => { d.skills.push({ name: '', weight: 2, terms: [] }); dirty(); drawSkills(); const ins = $$('.sk-row input[type=text]', skillsBox); ins[ins.length - 2].focus(); } }, K.icon('plus', 14), 'Add skill'))
    );

    // Advanced
    const gapsBox = h('div', { class: 'gaps-table' });
    const drawGaps = () => {
      K.clear(gapsBox);
      d.gaps.forEach((gp, i) => {
        const name = h('input', { class: 'input', type: 'text', 'aria-label': 'Technology' });
        name.value = gp.name;
        name.addEventListener('input', () => { gp.name = name.value; dirty(); });
        const terms = h('input', { class: 'input', type: 'text', 'aria-label': `Match words for ${gp.name}` });
        terms.value = (gp.terms || []).join(', ');
        terms.addEventListener('input', () => { gp.terms = terms.value.split(',').map((x) => x.trim()).filter(Boolean); dirty(); });
        gapsBox.append(h('div', { class: 'gp-row' }, name, terms, h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Remove ${gp.name}`, onclick: () => { d.gaps.splice(i, 1); dirty(); drawGaps(); redrawPicks(); } }, K.icon('trash', 16))));
      });
    };
    drawGaps();
    const levels = h('div', { class: 'levels' });
    for (const [lv, val] of Object.entries(d.levels)) {
      const id = 'lv-' + lv;
      levels.append(h('label', { class: 'lv', for: id }, h('span', null, lv[0].toUpperCase() + lv.slice(1)), num(id, val, (v) => (d.levels[lv] = v), { min: 0, max: 100 })));
    }
    const flagsBox = h('div', { class: 'flags-table' });
    const drawFlags = () => {
      K.clear(flagsBox);
      d.flags.forEach((fl, i) => {
        const text = h('input', { class: 'input', type: 'text', 'aria-label': 'Flag label' });
        text.value = fl.text;
        text.addEventListener('input', () => { fl.text = text.value; dirty(); });
        const terms = h('input', { class: 'input', type: 'text', 'aria-label': `Phrases for ${fl.text}` });
        terms.value = (fl.terms || []).join(', ');
        terms.addEventListener('input', () => { fl.terms = terms.value.split(',').map((x) => x.trim()).filter(Boolean); dirty(); });
        const block = h('input', { type: 'checkbox', checked: !!fl.block, 'aria-label': `Deal-breaker: ${fl.text}` });
        block.addEventListener('change', () => { fl.block = block.checked; dirty(); });
        flagsBox.append(
          h(
            'div',
            { class: 'fl-row' },
            K.select([{ value: 'bad', label: 'Bad' }, { value: 'warn', label: 'Warning' }, { value: 'good', label: 'Good' }], fl.level, (v) => { fl.level = v; dirty(); }, { label: 'Flag type' }),
            text,
            terms,
            h('label', { class: 'fl-block', title: 'Caps the score at 30' }, block, 'Deal-breaker'),
            h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Remove ${fl.text}`, onclick: () => { d.flags.splice(i, 1); dirty(); drawFlags(); } }, K.icon('trash', 16))
          )
        );
      });
    };
    drawFlags();
    const boost = h('textarea', { class: 'input', id: 's-boost', rows: '2' });
    boost.value = (d.titleBoost || []).join(', ');
    boost.addEventListener('input', () => { d.titleBoost = boost.value.split(',').map((x) => x.trim()).filter(Boolean); dirty(); });

    const advanced = h(
      'section',
      { class: 'card set-card' },
      h(
        'details',
        { class: 'adv' },
        h('summary', null, K.icon('chevronRight', 14, 'closed-chev'), h('span', null, h('strong', null, 'Advanced scoring'), h('span', { class: 'card-sub' }, 'Gaps, level scores, phrases to flag and title words'))),
        h('h3', { class: 'adv-h' }, 'Tech you don’t list'),
        h('p', { class: 'set-hint' }, 'When a posting asks for these, they show as gaps and pull the fit score down.'),
        gapsBox,
        gapPicks,
        h('div', { class: 'card-actions' }, h('button', { class: 'btn s', type: 'button', onclick: () => { d.gaps.push({ name: '', terms: [] }); dirty(); drawGaps(); } }, K.icon('plus', 14), 'Add gap')),
        h('h3', { class: 'adv-h' }, 'Level scores'),
        h('p', { class: 'set-hint' }, 'How well each seniority suits you, out of 100. A level set to 0 is a deal-breaker.'),
        levels,
        h('h3', { class: 'adv-h' }, 'Phrases to flag'),
        flagsBox,
        h('div', { class: 'card-actions' }, h('button', { class: 'btn s', type: 'button', onclick: () => { d.flags.push({ level: 'warn', block: false, text: '', terms: [] }); dirty(); drawFlags(); } }, K.icon('plus', 14), 'Add phrase')),
        h('h3', { class: 'adv-h' }, h('label', { for: 's-boost' }, 'Title words that suit you')),
        h('p', { class: 'set-hint' }, 'A small fit bonus when the job title has one of these.'),
        boost,
        h('div', { class: 'card-actions' }, h('button', { class: 'btn s ghost', type: 'button', onclick: () => { S.draft = structuredClone(JT.defaultProfile); S.dirty = true; renderView(); } }, 'Reset all scoring to defaults'))
      )
    );

    // Appearance
    let themeNow = 'auto';
    try {
      themeNow = localStorage.getItem('sift.theme') || 'auto';
    } catch (e) {
      /* ignore */
    }
    const themeBox = h('div');
    const drawTheme = () =>
      K.clear(themeBox).append(
        segmented('Theme', [{ value: 'auto', label: 'Match system' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }], themeNow, (v) => {
          themeNow = v;
          try {
            if (v === 'auto') localStorage.removeItem('sift.theme');
            else localStorage.setItem('sift.theme', v);
          } catch (e) {
            /* ignore */
          }
          K.applyTheme();
          drawTheme();
        })
      );
    drawTheme();
    const look = card('Appearance', null, row('s-theme', 'Theme', themeBox));

    // Data
    const file = h('input', { type: 'file', accept: 'application/json,.json', class: 'sr-only', id: 's-import' });
    file.addEventListener('change', async () => {
      const fl = file.files && file.files[0];
      if (!fl) return;
      let data;
      try {
        data = JSON.parse(await fl.text());
      } catch (e) {
        toast('That file isn’t valid JSON');
        return;
      }
      const n = await ST.importData(data, { merge: true });
      file.value = '';
      S.draft = null;
      const exp = data && data.experience && Array.isArray(data.experience.entries) ? data.experience.entries.length : 0;
      toast(exp && !n ? `Imported your Easy Apply preset (${plural(exp, 'job')})` : `Imported ${plural(n, 'job')}${exp ? ' and your Easy Apply preset' : ''}`);
    });
    const data = card(
      'Your data',
      `${plural(S.jobs.length, 'job')} stored in this browser only. Export a backup now and then.`,
      h(
        'div',
        { class: 'data-actions' },
        h('button', { class: 'btn', type: 'button', onclick: exportJSON }, K.icon('download', 16), 'Export backup (JSON)'),
        h('button', { class: 'btn', type: 'button', onclick: () => file.click() }, K.icon('upload', 16), 'Import backup'),
        h('button', { class: 'btn', type: 'button', onclick: exportCSV }, K.icon('download', 16), 'Export spreadsheet (CSV)'),
        file
      ),
      h('p', { class: 'set-hint' }, 'Import merges with what is here; the most recently updated copy of each job wins.')
    );

    return h(
      'div',
      { class: 'page is-narrow' },
      pageHead('Settings', 'Your search profile. Every score comes from these.'),
      h('div', { class: 'settings' }, pay, rhythm, where, wCard, skills, advanced, look, data),
      bar
    );
  }

  async function saveProfile() {
    const d = structuredClone(S.draft);
    // Weights to 100
    const keys = K.PARTS.map(([k]) => k);
    const sum = keys.reduce((a, k) => a + (+d.weights[k] || 0), 0) || 1;
    let acc = 0;
    keys.forEach((k, i) => {
      if (i === keys.length - 1) d.weights[k] = 100 - acc;
      else {
        d.weights[k] = Math.round((100 * (+d.weights[k] || 0)) / sum);
        acc += d.weights[k];
      }
    });
    d.skills = d.skills.filter((s) => s.name.trim()).map((s) => ({ ...s, name: s.name.trim(), terms: s.terms.length ? s.terms : [s.name.trim().toLowerCase()] }));
    d.gaps = d.gaps.filter((g) => g.name.trim()).map((g) => ({ ...g, name: g.name.trim(), terms: g.terms.length ? g.terms : [g.name.trim().toLowerCase()] }));
    d.flags = d.flags.filter((f) => f.text.trim() && f.terms.length);
    if (d.salary.target < d.salary.floor) d.salary.target = d.salary.floor;
    await ST.saveProfile(d);
    S.draft = null;
    S.dirty = false;
    await reload();
    toast('Saved. Every job has been rescored.');
  }

  async function exportJSON() {
    const data = await ST.exportData();
    K.download(`sift-backup-${K.isoDate(new Date().toISOString())}.json`, JSON.stringify(data, null, 2));
  }

  function exportCSV() {
    const rows = [['Title', 'Company', 'Status', 'Score', 'Verdict', 'Salary posted', 'Pay min (£/yr)', 'Pay max (£/yr)', 'Pay estimated', 'Workplace', 'Location', 'Posted', 'Applied', 'Applied via', 'Follow up', 'Flags', 'URL', 'Notes']];
    for (const j of [...S.jobs].sort((a, b) => (b.score?.total || 0) - (a.score?.total || 0))) {
      const s = j.score || {};
      const p = s.pay || {};
      rows.push([
        j.title, j.company, K.status(j.status).label, s.total, K.verdict(s).label, j.salary ? j.salary.text || '' : '',
        p.annualMin ? Math.round(p.annualMin) : '', p.annualMax ? Math.round(p.annualMax) : '', p.estimated ? 'yes' : '',
        K.workplace(wpOf(j)), j.location, K.isoDate(j.postedAt), K.isoDate(j.appliedAt), K.via(j.appliedVia), K.isoDate(j.followUpAt),
        (s.flags || []).map((f) => f.text).join('; '), j.url, j.notes,
      ]);
    }
    K.download(`sift-jobs-${K.isoDate(new Date().toISOString())}.csv`, '﻿' + K.csv(rows), 'text/csv;charset=utf-8');
  }

  // ---------------------------------------------------------------- search + keys
  let qTimer;
  qInput.addEventListener('input', () => {
    clearTimeout(qTimer);
    qTimer = setTimeout(() => {
      S.filter.q = qInput.value;
      S.limit = PAGE;
      if (S.view !== 'roles') {
        if (qInput.value.trim()) {
          if (S.filter.group !== 'all') S.filter.group = 'all';
          location.hash = '#roles';
          return;
        }
      }
      renderView();
    }, 120);
  });

  function moveSelection(step) {
    const rows = $$('[data-id]', viewEl).filter((el) => el.matches('tr.row, .pcard, .mini'));
    if (!rows.length) return;
    let i = rows.findIndex((r) => r.dataset.id === S.selected);
    i = i < 0 ? (step > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, i + step));
    const el = rows[i];
    openDrawer(el.dataset.id, { focus: false });
    el.scrollIntoView({ block: 'nearest' });
    const focusable = el.matches('tr') ? $('.r-title', el) : el.matches('.pcard') ? $('.pcard-title', el) : el;
    if (focusable) focusable.focus({ preventScroll: true });
  }

  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (dlg.open) return;
    if (e.key === 'Escape') {
      if (document.activeElement === qInput && qInput.value) {
        qInput.value = '';
        qInput.dispatchEvent(new Event('input'));
      } else if (S.selected) closeDrawer();
      return;
    }
    if (isTyping(document.activeElement)) return;
    if (e.key === '/') {
      e.preventDefault();
      qInput.focus();
      qInput.select();
    } else if (e.key === 'j') moveSelection(1);
    else if (e.key === 'k') moveSelection(-1);
    else if (e.key === 'n') {
      e.preventDefault();
      openAdd();
    }
  });

  // ---------------------------------------------------------------- live updates
  let reloadTimer;
  async function reload() {
    await load();
    if (!(S.view === 'settings' && S.dirty)) {
      if (S.view === 'settings') S.draft = null;
      renderView();
    }
    if (S.selected) {
      if (S.byId.has(S.selected)) renderDrawer();
      else closeDrawer();
    }
  }
  ST.onChange(() => {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(reload, 120);
  });

  // ---------------------------------------------------------------- start
  const t0 = performance.now();
  await load();
  route();
  booted = true;
  document.documentElement.dataset.firstRenderMs = String(Math.round(performance.now() - t0));
  const sp = new URLSearchParams(location.search);
  if (sp.get('add') === '1') {
    openAdd({ url: sp.get('url') || '', title: sp.get('title') || '', company: sp.get('company') || '' });
    sp.delete('add');
    sp.delete('url');
    sp.delete('title');
    sp.delete('company');
    const rest = sp.toString();
    history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
  }
})();
