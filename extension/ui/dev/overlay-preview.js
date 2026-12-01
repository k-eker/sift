// Drives ui/dev/overlay-preview.html: renders sample jobs into a mock job site and mounts
// every overlay piece where the content script would put it.
// URL params: ?job=<id> selects a job, ?theme=dark, ?page=applied, ?ext=<id> pretends you
// clicked the external Apply button on that job, ?confirm=1 opens the apply dialog.
(async function () {
  const JT = globalThis.JT;
  const K = JT.kit;
  const h = K.h;
  const params = new URLSearchParams(location.search);

  const theme = params.get('theme') === 'dark' ? 'dark' : 'light';
  document.body.classList.toggle('dark', theme === 'dark');
  let selected = params.get('job') || 'li:4100000007';
  let simulatedExt = params.get('ext');
  const page = params.get('page') === 'applied' ? 'applied' : 'search';

  const pageSel = document.getElementById('pv-page');
  const themeSel = document.getElementById('pv-theme');
  pageSel.value = page;
  themeSel.value = theme;
  const go = (patch) => {
    const p = new URLSearchParams(location.search);
    for (const [k, v] of Object.entries(patch)) v == null ? p.delete(k) : p.set(k, v);
    location.search = p.toString();
  };
  pageSel.addEventListener('change', () => go({ page: pageSel.value }));
  themeSel.addEventListener('change', () => go({ theme: themeSel.value }));
  document.getElementById('page-search').hidden = page !== 'search';
  document.getElementById('page-applied').hidden = page !== 'applied';

  const LOGO = ['#55657f', '#7b5a96', '#2f7a6d', '#9a5b3b', '#3d6aa8', '#8a4f6a', '#5d7a3a'];
  const logo = (company) => {
    const name = String(company || '?');
    let n = 0;
    for (const c of name) n = (n * 31 + c.charCodeAt(0)) >>> 0;
    const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
    return h('span', { class: 'logo', 'aria-hidden': 'true', style: { background: LOGO[n % LOGO.length] } }, initials);
  };

  const actionsFor = (job) => ({
    setStatus: async (s) => {
      await JT.store.setStatus(job.id, s);
      if (simulatedExt === job.id) simulatedExt = null;
    },
    saveNote: (text) => JT.store.update(job.id, { notes: text }),
    dismissExternal: async () => {
      if (simulatedExt === job.id) simulatedExt = null;
      await JT.store.update(job.id, { externalClickAt: null });
      render();
    },
    openDashboard: () => window.open(`../dashboard.html#roles?job=${encodeURIComponent(job.id)}`, '_blank'),
    rescan: () => render(),
  });

  async function jobs() {
    const rows = await JT.store.list({ sort: 'recent' });
    rows.sort((a, b) => String(b.postedAt || '').localeCompare(String(a.postedAt || '')));
    if (simulatedExt) {
      const j = rows.find((x) => x.id === simulatedExt);
      if (j && !j.externalClickAt) j.externalClickAt = new Date(Date.now() - 25 * 60000).toISOString();
    }
    return rows;
  }

  function card(job, opts = {}) {
    const sel = job.id === selected && !opts.flat;
    const li = h(
      'li',
      { class: 'card' + (sel ? ' is-sel' : ''), tabindex: opts.flat ? null : '0', dataset: { id: job.id } },
      logo(job.company),
      h(
        'div',
        { class: 'card-body' },
        h('div', { class: 'card-title' }, job.title),
        h('div', { class: 'card-co' }, job.company),
        h('div', { class: 'card-loc' }, `${job.location}${job.workplace ? ` (${K.workplace(job.workplace)})` : ''}`),
        // ↓ where the content script inserts JT.ui.cardBadge
        JT.ui.cardBadge(job, job.score),
        h(
          'div',
          { class: 'card-foot' },
          [job.postedAt ? K.ago(job.postedAt) : null, job.applicants != null ? `${job.applicants} applicants` : null].filter(Boolean).join(' · '),
          job.easyApply ? [' · ', h('span', { class: 'green' }, 'Easy Apply')] : null
        )
      )
    );
    if (!opts.flat) {
      const pick = () => {
        selected = job.id;
        render();
      };
      li.addEventListener('click', pick);
      li.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), pick()));
    }
    return li;
  }

  function detail(job) {
    const el = document.getElementById('pv-detail');
    K.clear(el);
    if (!job) return;
    const actions = actionsFor(job);
    const applyBtn = h('button', { class: 'm-btn solid', type: 'button' }, job.easyApply ? 'Easy Apply' : 'Apply ↗');
    applyBtn.addEventListener('click', async () => {
      const ok = await JT.ui.applyConfirm(job, job.score);
      if (!ok) return;
      if (!job.easyApply) {
        await JT.store.update(job.id, { externalClickAt: new Date().toISOString() });
        render();
      }
    });
    K.append(
      el,
      h('div', { class: 'd-co' }, logo(job.company), job.company),
      h('h1', { class: 'd-title' }, job.title),
      h('div', { class: 'd-meta' }, [job.location, K.ago(job.postedAt), job.applicants != null ? `${job.applicants} applicants` : null].filter(Boolean).join(' · ')),
      h('div', { class: 'd-chips' }, job.workplace ? h('span', { class: 'd-chip' }, K.workplace(job.workplace)) : null, job.employmentType ? h('span', { class: 'd-chip' }, K.employment(job.employmentType)) : null),
      // ↓ JT.ui.applyGuard goes directly above the Apply row
      JT.ui.applyGuard(job, job.score, actions),
      h('div', { class: 'd-apply' }, applyBtn, h('button', { class: 'm-btn', type: 'button' }, 'Save')),
      // ↓ JT.ui.detailPanel goes above "About the job"
      JT.ui.detailPanel(job, job.score, actions),
      h('div', { class: 'd-about' }, h('h3', null, 'About the job'), h('p', null, job.description || ''))
    );
  }

  let importBar = null;
  let timer = null;
  function appliedPage(rows) {
    const applied = rows.filter(K.isApplied);
    const box = K.clear(document.getElementById('pv-import'));
    const state = { found: applied.length + 10, imported: 0, running: false };
    const actions = {
      start() {
        state.running = true;
        state.imported = 0;
        importBar.update(state);
        clearInterval(timer);
        timer = setInterval(() => {
          state.imported++;
          if (state.imported >= state.found) {
            state.running = false;
            clearInterval(timer);
          }
          importBar.update(state);
        }, 160);
      },
      stop() {
        state.running = false;
        clearInterval(timer);
        importBar.update(state);
      },
    };
    importBar = JT.ui.importBar(state, actions);
    box.append(
      h('p', { class: 'state-label' }, 'Live (press Import)'),
      importBar,
      h('p', { class: 'state-label' }, 'Running'),
      JT.ui.importBar({ found: 24, imported: 9, running: true }, {}),
      h('p', { class: 'state-label' }, 'Done'),
      JT.ui.importBar({ found: 24, imported: 24, running: false }, {})
    );
    const list = K.clear(document.getElementById('pv-applied'));
    for (const j of applied) list.append(card(j, { flat: true }));
  }

  let busy = false;
  async function render() {
    if (busy) return;
    busy = true;
    try {
      const rows = await jobs();
      if (page === 'applied') return appliedPage(rows);
      document.getElementById('pv-count').textContent = `${rows.length} results`;
      const list = K.clear(document.getElementById('pv-list'));
      for (const j of rows) list.append(card(j));
      detail(rows.find((j) => j.id === selected) || rows[0]);
    } finally {
      busy = false;
    }
  }

  JT.store.onChange(() => render());
  await render();
  if (params.get('confirm') === '1') {
    const job = (await jobs()).find((j) => j.id === selected);
    if (job) JT.ui.applyConfirm(job, job.score);
  }
})();
