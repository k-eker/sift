// Sift toolbar popup: the job in the active tab, this week's progress, follow-ups and the
// best roles not applied to yet. Preview outside the extension with ?job=<id>.
(async function () {
  const JT = globalThis.JT;
  const K = JT.kit;
  const h = K.h;
  K.applyTheme();

  const app = document.getElementById('app');
  const ext = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id;
  const hasTabs = ext && chrome.tabs && chrome.tabs.query;

  const dashUrl = (hash = '') => (ext ? chrome.runtime.getURL('ui/dashboard.html') : 'dashboard.html') + hash;
  function openTab(url) {
    if (hasTabs) {
      chrome.tabs.create({ url });
      window.close();
    } else window.open(url, '_blank');
  }
  const openDashboard = (hash) => openTab(dashUrl(hash));
  const openJob = (job) => openDashboard(`#roles?job=${encodeURIComponent(job.id)}`);

  // The job in the active tab: ask the content script, fall back to the URL.
  async function activeJob() {
    if (hasTabs) {
      let tab;
      try {
        [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      } catch (e) {
        return null;
      }
      if (!tab) return null;
      const liId = K.linkedInId(tab.url);
      if (/linkedin\.com\/jobs/.test(tab.url || '')) {
        try {
          const res = await chrome.tabs.sendMessage(tab.id, { type: 'jt:current' });
          if (res && 'job' in res) return { job: res.job, tab, liId };
        } catch (e) {
          /* no content script on this tab yet */
        }
      }
      if (liId) return { job: await JT.store.get('li:' + liId), tab, liId };
      return { job: null, tab, liId: null };
    }
    const id = new URLSearchParams(location.search).get('job');
    return id ? { job: await JT.store.get(id), tab: null, liId: id.replace(/^li:/, '') } : null;
  }

  // ---------------------------------------------------------------- pieces
  function header() {
    return h(
      'header',
      { class: 'pop-head' },
      K.mark(24),
      h('div', { class: 'pop-brand' }, h('span', { class: 'pop-name' }, K.NAME), h('span', { class: 'pop-tag' }, K.TAGLINE)),
      h('button', { class: 'icon-btn', type: 'button', title: 'Settings', 'aria-label': 'Settings', onclick: () => openDashboard('#settings') }, K.icon('sliders', 18))
    );
  }

  function currentCard(cur) {
    if (!cur) return null;
    const { job, tab, liId } = cur;
    if (!job) {
      if (liId) {
        return h(
          'section',
          { class: 'pop-card is-empty', 'aria-label': 'This job' },
          h('p', { class: 'pc-empty' }, K.icon('info', 16), 'This job hasn’t been scanned yet. Open its details on LinkedIn and Sift will score it.')
        );
      }
      if (tab && /^https?:/.test(tab.url || '')) {
        const q = new URLSearchParams({ add: '1', url: tab.url, title: tab.title || '' });
        return h(
          'button',
          { class: 'pop-track', type: 'button', onclick: () => openDashboard('?' + q.toString()) },
          K.icon('plus', 16),
          h('span', null, h('strong', null, 'Track this page as a job'), h('span', { class: 'muted' }, 'For roles found off LinkedIn'))
        );
      }
      return null;
    }
    const score = job.score;
    const prior = K.priorApps(job, score);
    const pay = K.pay(job, score);
    const grp = K.status(job.status).group;
    const set = async (s) => {
      await JT.store.setStatus(job.id, s);
      render();
    };

    let warn = null;
    if (prior.level === 'stop') {
      const when = prior.lastApplied ? ` on ${K.date(prior.lastApplied)}` : '';
      warn = h(
        'div',
        { class: 'pc-stop', role: 'alert' },
        K.icon('stop', 18),
        h('span', null, prior.self ? `You applied to this role${when}` : `You applied to a near-identical role${when}`)
      );
    } else if (prior.company.length) {
      warn = h('div', { class: 'pc-caution' }, K.icon('building', 16), h('span', null, `Applied at ${job.company} before: ${prior.company[0].title}`));
    }

    let actions;
    if (grp === 'open') {
      actions = h(
        'div',
        { class: 'pc-actions' },
        prior.level === 'stop'
          ? h('button', { class: 'btn s primary', type: 'button', onclick: () => set('skipped') }, 'Skip, already applied')
          : h('button', { class: 'btn s primary', type: 'button', onclick: () => set('applied') }, K.icon('send', 14), 'Mark as applied'),
        job.status === 'saved'
          ? h('button', { class: 'btn s', type: 'button', onclick: () => set('new') }, K.icon('bookmark', 14), 'Saved')
          : h('button', { class: 'btn s', type: 'button', onclick: () => set('saved') }, K.icon('bookmark', 14), 'Save'),
        prior.level === 'stop' ? null : h('button', { class: 'btn s ghost', type: 'button', onclick: () => set('skipped') }, 'Not for me')
      );
    } else {
      actions = h(
        'div',
        { class: 'pc-actions' },
        K.statusSelect(job.status, set, { cls: 's', label: 'Status' }),
        job.appliedAt ? h('span', { class: 'pc-meta' }, `Applied ${K.date(job.appliedAt)}`) : null
      );
    }

    const v = K.verdict(score);
    return h(
      'section',
      { class: 'pop-card', 'aria-label': 'This job' },
      h('p', { class: 'eyebrow' }, 'This job'),
      h(
        'div',
        { class: 'pc-main' },
        K.scorePill(score, { size: 'l' }),
        h(
          'div',
          { class: 'pc-text' },
          h('button', { class: 'pc-title', type: 'button', onclick: () => openJob(job), title: 'Open in Sift' }, job.title),
          h('p', { class: 'pc-sub' }, [job.company, pay.none ? null : pay.text].filter(Boolean).join(' · ')),
          h('p', { class: 'pc-verdict' }, h('span', { class: `verdict-text v-${v.id}` }, v.long), K.sortFlags(score && score.flags).find((f) => f.level === 'bad') ? h('span', { class: 'pc-flag' }, ' · ', K.sortFlags(score.flags).find((f) => f.level === 'bad').text) : null)
        )
      ),
      warn,
      actions
    );
  }

  function weekCard(stats, profile, jobs) {
    const target = Math.max(1, profile.weeklyTarget || 10);
    const done = stats.thisWeek || 0;
    const segs = Math.min(target, 20);
    const filled = Math.round((Math.min(done, target) / target) * segs);
    const meter = h(
      'div',
      { class: 'week-meter', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(target), 'aria-valuenow': String(done), 'aria-label': 'Applications this week' },
      Array.from({ length: segs }, (_, i) => h('span', { class: i < filled ? 'on' : '' }))
    );
    const left = Math.max(0, target - done);
    const due = jobs.filter((j) => j.followUpAt && K.isDue(j.followUpAt) && K.status(j.status).group === 'active');
    const interviews = jobs.filter((j) => j.status === 'interview' || j.status === 'offer');
    return h(
      'section',
      { class: 'pop-week', 'aria-label': 'This week' },
      h('div', { class: 'week-top' }, h('p', { class: 'eyebrow' }, 'This week'), h('p', { class: 'week-num' }, h('strong', null, String(done)), ` of ${target} applications`)),
      meter,
      h('p', { class: 'week-note' }, left ? `${left} more to hit your weekly target` : 'Weekly target reached'),
      due.length || interviews.length
        ? h(
            'div',
            { class: 'week-items' },
            interviews.slice(0, 2).map((j) => {
              const last = (j.history || []).filter((x) => x.note).slice(-1)[0];
              return h(
                'button',
                { class: 'wi', type: 'button', onclick: () => openJob(j) },
                K.statusChip(j.status),
                h('span', { class: 'wi-text' }, h('strong', null, j.company), last ? ` · ${last.note}` : ` · ${j.title}`)
              );
            }),
            due.slice(0, 3).map((j) =>
              h(
                'button',
                { class: 'wi', type: 'button', onclick: () => openJob(j) },
                h('span', { class: 'wi-due' }, K.icon('clock', 14), 'Follow up'),
                h('span', { class: 'wi-text' }, h('strong', null, j.company), ` · ${K.due(j.followUpAt)}`)
              )
            ),
            due.length > 3 ? h('button', { class: 'wi more', type: 'button', onclick: () => openDashboard('#today') }, `${due.length - 3} more follow-ups`) : null
          )
        : null
    );
  }

  function bestCard(jobs) {
    const best = jobs
      .filter((j) => K.status(j.status).group === 'open' && K.priorApps(j, j.score).level !== 'stop' && K.verdictOf(j.score) !== 'skip')
      .slice(0, 5);
    if (!best.length) return null;
    return h(
      'section',
      { class: 'pop-best', 'aria-label': 'Best roles to apply to' },
      h('div', { class: 'best-head' }, h('p', { class: 'eyebrow' }, 'Best to apply to'), h('button', { class: 'link', type: 'button', onclick: () => openDashboard('#roles') }, 'All roles')),
      h(
        'ul',
        { class: 'best-list' },
        best.map((j) => {
          const pay = K.pay(j, j.score);
          return h(
            'li',
            null,
            h(
              'a',
              { class: 'best-row', href: j.url || '#', target: '_blank', rel: 'noopener noreferrer', onclick: (e) => { if (hasTabs && j.url) { e.preventDefault(); openTab(j.url); } } },
              K.scorePill(j.score),
              h('span', { class: 'best-text' }, h('span', { class: 'best-title' }, j.title), h('span', { class: 'best-sub' }, [j.company, pay.none ? null : pay.text, K.workplace(j.score && j.score.workplace || j.workplace)].filter(Boolean).join(' · '))),
              j.status === 'saved' ? h('span', { class: 'best-saved', title: 'Saved' }, K.icon('bookmark', 14)) : null
            )
          );
        })
      )
    );
  }

  // ---------------------------------------------------------------- render
  let rendering = false;
  async function render() {
    if (rendering) return;
    rendering = true;
    try {
      const [jobs, stats, profile, cur] = await Promise.all([JT.store.list({ sort: 'score' }), JT.store.stats(), JT.store.getProfile(), activeJob()]);
      K.clear(app);
      K.append(
        app,
        header(),
        currentCard(cur),
        weekCard(stats, profile, jobs),
        bestCard(jobs),
        h(
          'footer',
          { class: 'pop-foot' },
          h('button', { class: 'btn primary', type: 'button', onclick: () => openDashboard('') }, K.icon('grid', 16), 'Open dashboard'),
          h('button', { class: 'btn', type: 'button', onclick: () => openDashboard('?add=1') }, K.icon('plus', 16), 'Add a job')
        )
      );
      app.setAttribute('aria-busy', 'false');
    } finally {
      rendering = false;
    }
  }

  JT.store.onChange(() => render());
  render();
})();
