// Sift overlay for LinkedIn. Classic script; needs lib/ns.js, lib/text.js and ui/common.js first.
// Each hook returns a host element with its own Shadow DOM, styled by ui/tokens.css,
// ui/components.css and ui/overlay.css (all three must be web-accessible).
//
//   JT.ui.cardBadge(job | null, score)            → search-result card badge
//   JT.ui.detailPanel(job, score, actions)        → panel above the job description
//   JT.ui.applyGuard(job, score, actions?)        → warning next to Apply, or null
//   JT.ui.importBar({ found, imported, running }, actions) → bar on My jobs → Applied
//   JT.ui.applyConfirm(job, score)                → Promise<boolean> (optional Apply-click gate)
(function (g) {
  const JT = g.JT || (g.JT = {});
  const K = JT.kit;
  const h = K.h;
  const UI = (JT.ui = JT.ui || {});

  const scriptSrc = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : null;
  const asset = (file) => {
    try {
      if (g.chrome && chrome.runtime && chrome.runtime.id && chrome.runtime.getURL) return chrome.runtime.getURL('ui/' + file);
    } catch (e) {
      /* extension context gone (reload); fall through */
    }
    return scriptSrc ? new URL(file, scriptSrc).href : file;
  };
  const SHEETS = ['tokens.css', 'components.css', 'overlay.css'];

  // Follow LinkedIn's own light/dark setting by reading the page background.
  function pageTheme() {
    const forced = document.documentElement.getAttribute('data-sift-theme');
    if (forced === 'dark' || forced === 'light') return forced;
    for (const el of [document.body, document.documentElement]) {
      if (!el) continue;
      const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
      if (!m || (m.length === 4 && +m[3] === 0)) continue;
      const lum = (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255;
      return lum < 0.45 ? 'dark' : 'light';
    }
    return g.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  const isTyping = (e) => {
    const t = e.composedPath ? e.composedPath()[0] : e.target;
    return t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.isContentEditable);
  };

  // Host element + shadow root. Hidden until its stylesheets load so it never flashes unstyled.
  function mount(kind, build, tag = 'div') {
    const host = document.createElement(tag);
    host.className = 'sift-' + kind;
    host.setAttribute('data-sift', kind);
    host.setAttribute('data-theme', pageTheme());
    host.style.visibility = 'hidden';
    const root = host.attachShadow({ mode: 'open' });
    let pending = SHEETS.length;
    const loaded = () => {
      if (--pending <= 0) host.style.visibility = '';
    };
    for (const f of SHEETS) {
      const link = h('link', { rel: 'stylesheet', href: asset(f) });
      link.addEventListener('load', loaded);
      link.addEventListener('error', loaded);
      root.appendChild(link);
    }
    // Keep LinkedIn's keyboard shortcuts out of our inputs, and our clicks out of card links.
    for (const t of ['keydown', 'keyup', 'keypress']) host.addEventListener(t, (e) => isTyping(e) && e.stopPropagation());
    const body = build(root, host);
    if (body) root.appendChild(body);
    return host;
  }

  const stopClick = (fn) => (e) => {
    e.preventDefault();
    e.stopPropagation();
    fn(e);
  };

  const tooltipText = (job, score) => {
    if (!score) return 'Sift: not scored yet';
    const v = K.verdict(score);
    const lines = [`Sift ${score.total} · ${v.long}`];
    for (const [k, name] of K.PARTS) {
      const p = score.parts && score.parts[k];
      if (p) lines.push(`${name} ${p.score}: ${p.label}`);
    }
    return lines.join('\n');
  };

  // ---------------------------------------------------------------- card badge
  UI.cardBadge = (job, score) => {
    score = score || (job && job.score) || null;
    const prior = K.priorApps(job, score);
    const status = (job && job.status) || 'new';
    let state = 'new';
    const host = mount('badge', () => {
      if (!score) return h('div', { class: 'badge is-pending', title: 'Sift scores this job when you open it' }, K.scorePill(null), h('span', { class: 'b-pay is-none' }, 'Not scored yet'));
      const pay = K.pay(job, score);
      const row = h('div', { class: 'badge', title: tooltipText(job, score) });
      row.append(K.scorePill(score));
      row.append(h('span', { class: 'b-pay' + (pay.none ? ' is-none' : '') + (pay.estimated ? ' is-est' : '') }, pay.text));

      if (prior.self) {
        state = 'applied';
        const later = prior.self.status !== 'applied' ? K.status(prior.self.status).label : '';
        const sub = [prior.self.appliedAt ? K.date(prior.self.appliedAt) : '', later].filter(Boolean).join(' · ');
        row.append(h('span', { class: 'b-chip is-applied' }, K.icon('check', 12), 'Applied', sub ? h('span', { class: 'b-chip-sub' }, sub) : null));
      } else if (prior.level === 'stop') {
        state = 'duplicate';
        row.append(h('span', { class: 'b-chip is-dup' }, K.icon('stop', 12), 'Applied before', prior.lastApplied ? h('span', { class: 'b-chip-sub' }, K.date(prior.lastApplied)) : null));
      } else if (status === 'saved') {
        state = 'saved';
        row.append(h('span', { class: 'b-chip is-saved' }, K.icon('bookmark', 12), 'Saved'));
      } else if (status === 'skipped') {
        state = 'skipped';
        row.append(h('span', { class: 'b-chip is-muted' }, 'Not for me'));
      } else if (prior.company.length) {
        state = 'company';
        row.append(h('span', { class: 'b-chip is-company' }, K.icon('building', 12), `Applied here ${prior.company.length > 1 ? prior.company.length + '×' : 'before'}`));
      }

      const worst = K.sortFlags(score && score.flags).find((f) => f.level === 'bad');
      if (worst && state !== 'applied') row.append(h('span', { class: 'b-flag' }, K.icon('ban', 12), worst.text));
      return row;
    });
    host.setAttribute('data-state', state);
    host.setAttribute('data-verdict', K.verdictOf(score));
    return host;
  };

  // ---------------------------------------------------------------- shared bits
  function externalPrompt(job, actions, compact) {
    return h(
      'div',
      { class: 'ext' + (compact ? ' is-compact' : ''), role: 'status' },
      h('span', { class: 'ext-icon' }, K.icon('external', 16)),
      h(
        'div',
        { class: 'ext-text' },
        h('strong', null, 'Did you finish applying on their site?'),
        h('span', null, `You opened the company's application page ${K.ago(job.externalClickAt) === 'today' ? 'today' : 'on ' + K.date(job.externalClickAt)}.`)
      ),
      h(
        'div',
        { class: 'ext-actions' },
        h('button', { class: 'btn s primary', type: 'button', onclick: stopClick(() => actions.setStatus && actions.setStatus('applied')) }, K.icon('check', 14), 'Yes, applied'),
        h('button', { class: 'btn s', type: 'button', onclick: stopClick(() => actions.dismissExternal && actions.dismissExternal()) }, 'Not yet')
      )
    );
  }

  const needsExternalAnswer = (job) => job && job.externalClickAt && (job.status === 'new' || job.status === 'saved');

  // The external-apply question can be rendered by both the apply guard and the panel.
  // When the guard's copy is on the page, the panel hides its own.
  const extEls = new Map(); // jobId -> [{ kind, el }]
  function trackExt(jobId, kind, el) {
    const list = (extEls.get(jobId) || []).filter((x) => x.el.isConnected || x.fresh);
    const entry = { kind, el, fresh: true };
    list.push(entry);
    extEls.set(jobId, list);
    const sync = () => {
      entry.fresh = false;
      const items = (extEls.get(jobId) || []).filter((x) => x.el.isConnected || x.fresh);
      extEls.set(jobId, items);
      const guardOn = items.some((x) => x.kind === 'guard' && x.el.isConnected);
      for (const x of items) if (x.kind === 'panel') x.el.hidden = guardOn;
    };
    setTimeout(sync, 0);
    setTimeout(sync, 400);
  }

  function priorLine(x) {
    const s = K.status(x.status);
    return h(
      'li',
      null,
      h('span', { class: 'pl-title' }, x.title || 'Untitled role'),
      h('span', { class: 'pl-meta' }, [s.label, x.appliedAt ? `${K.date(x.appliedAt)} (${K.ago(x.appliedAt)})` : null].filter(Boolean).join(' · '))
    );
  }

  function guardCopy(job, prior) {
    const company = (job && job.company) || 'this company';
    if (prior.self) {
      const s = prior.self;
      const when = s.appliedAt ? ` on ${K.date(s.appliedAt)}` : '';
      const bits = [];
      if (s.appliedVia && K.via(s.appliedVia)) bits.push(`Via ${K.via(s.appliedVia)}`);
      if (s.appliedAt) bits.push(K.ago(s.appliedAt));
      bits.push(`Status: ${K.status(s.status).label}`);
      return { title: `You applied to this role${when}`, sub: bits.join(' · '), list: [...(prior.same ? [prior.same] : []), ...prior.similar] };
    }
    const list = [...(prior.same ? [prior.same] : []), ...prior.similar];
    const when = prior.lastApplied ? ` on ${K.date(prior.lastApplied)}` : '';
    if (prior.same) return { title: `You applied to this role${when}`, sub: `This is a repost. Your application at ${company}:`, list };
    return {
      title: `You applied to ${list.length > 1 ? 'near-identical roles' : 'a near-identical role'}${list.length > 1 ? '' : when}`,
      sub: `Already sent at ${company}:`,
      list,
    };
  }

  // ---------------------------------------------------------------- apply guard
  UI.applyGuard = (job, score, actions) => {
    score = score || (job && job.score) || null;
    const prior = K.priorApps(job, score);
    if (prior.level === 'stop') {
      const c = guardCopy(job, prior);
      return mount('guard', () =>
        h(
          'div',
          { class: 'guard is-stop', role: 'alert' },
          h('span', { class: 'g-icon' }, K.icon('stop', 26)),
          h(
            'div',
            { class: 'g-body' },
            h('p', { class: 'g-title' }, c.title),
            h('p', { class: 'g-sub' }, c.sub),
            c.list.length ? h('ul', { class: 'g-list' }, c.list.slice(0, 3).map(priorLine)) : null,
            prior.company.length ? h('p', { class: 'g-more' }, `Also applied here: ${prior.company.slice(0, 2).map((x) => x.title).join(', ')}${prior.company.length > 2 ? ` and ${prior.company.length - 2} more` : ''}`) : null
          ),
          h('span', { class: 'g-brand', 'aria-hidden': 'true' }, K.mark(14), 'Sift')
        )
      );
    }
    if (needsExternalAnswer(job) && actions) {
      const host = mount('guard', () => externalPrompt(job, actions, true));
      trackExt(job.id, 'guard', host);
      return host;
    }
    if (prior.level === 'caution') {
      return mount('guard', () => {
        const company = (job && job.company) || 'this company';
        const passed = prior.passed;
        return h(
          'div',
          { class: 'guard is-caution', role: 'note' },
          h('span', { class: 'g-icon' }, K.icon(prior.company.length ? 'building' : 'info', 18)),
          h(
            'div',
            { class: 'g-body' },
            prior.company.length
              ? [
                  h('p', { class: 'g-title' }, `You've applied at ${company} before`),
                  h('ul', { class: 'g-list' }, prior.company.slice(0, 3).map(priorLine)),
                ]
              : [
                  h('p', { class: 'g-title' }, 'You passed on this role before'),
                  h('p', { class: 'g-sub' }, `${passed.title || 'Same role'} · marked Not for me`),
                ]
          )
        );
      });
    }
    return null;
  };

  // Optional: call from a capture-phase click listener on LinkedIn's Apply button when
  // applyGuard showed a stop. Resolves true only if you choose "Apply anyway".
  UI.applyConfirm = (job, score) =>
    new Promise((resolve) => {
      score = score || (job && job.score) || null;
      const prior = K.priorApps(job, score);
      if (prior.level !== 'stop') return resolve(true);
      const c = guardCopy(job, prior);
      const before = document.activeElement;
      let host;
      const close = (ok) => {
        document.removeEventListener('keydown', onKey, true);
        host.remove();
        if (before && before.focus) before.focus();
        resolve(ok);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          e.preventDefault();
          close(false);
        } else if (e.key === 'Tab') {
          const btns = host.shadowRoot.querySelectorAll('button');
          const first = btns[0];
          const last = btns[btns.length - 1];
          const active = host.shadowRoot.activeElement;
          if (e.shiftKey && active === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && active === last) {
            e.preventDefault();
            first.focus();
          }
        }
      };
      let cancelBtn;
      host = mount('confirm', () => {
        cancelBtn = h('button', { class: 'btn primary', type: 'button', onclick: () => close(false) }, 'Don’t apply');
        return h(
          'div',
          { class: 'scrim', onclick: (e) => e.target === e.currentTarget && close(false) },
          h(
            'div',
            { class: 'dialog', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'sift-dlg-t', 'aria-describedby': 'sift-dlg-d' },
            h('div', { class: 'dlg-band' }, K.icon('stop', 28), h('span', null, 'Already applied')),
            h(
              'div',
              { class: 'dlg-body' },
              h('p', { class: 'dlg-title', id: 'sift-dlg-t' }, c.title),
              h('p', { class: 'dlg-sub', id: 'sift-dlg-d' }, c.sub),
              c.list.length ? h('ul', { class: 'g-list' }, c.list.slice(0, 3).map(priorLine)) : null
            ),
            h('div', { class: 'dlg-actions' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => close(true) }, 'Apply anyway'), cancelBtn)
          )
        );
      });
      document.body.appendChild(host);
      document.addEventListener('keydown', onKey, true);
      requestAnimationFrame(() => cancelBtn.focus());
    });

  // ---------------------------------------------------------------- detail panel
  let collapsed = false; // remembered for the rest of the LinkedIn session

  UI.detailPanel = (job, score, actions = {}) => {
    score = score || (job && job.score) || null;
    const v = K.verdict(score);
    const prior = K.priorApps(job, score);
    const status = (job && job.status) || 'new';
    const call = (name, ...args) => actions[name] && actions[name](...args);

    return mount('panel', (root, host) => {
      const pay = K.pay(job, score);
      const wp = K.workplace((score && score.workplace) || (job && job.workplace));
      const summary = [pay.none ? 'No salary posted' : `${pay.text}${pay.estimated ? ' estimated' : ''}`, [wp, K.place(job && job.location)].filter(Boolean).join(' · '), score && score.parts && score.parts.level ? score.parts.level.label : '']
        .filter(Boolean)
        .join(' · ');

      const panel = h('section', { class: 'panel' + (collapsed ? ' is-collapsed' : ''), 'aria-label': 'Sift score for this job' });

      // Header
      const toggle = h(
        'button',
        { class: 'icon-btn', type: 'button', 'aria-expanded': String(!collapsed), 'aria-label': collapsed ? 'Show details' : 'Hide details', title: collapsed ? 'Show details' : 'Hide details' },
        K.icon(collapsed ? 'chevronDown' : 'chevronUp', 16)
      );
      toggle.addEventListener(
        'click',
        stopClick(() => {
          collapsed = !collapsed;
          panel.classList.toggle('is-collapsed', collapsed);
          toggle.setAttribute('aria-expanded', String(!collapsed));
          toggle.setAttribute('aria-label', collapsed ? 'Show details' : 'Hide details');
          toggle.title = collapsed ? 'Show details' : 'Hide details';
          K.clear(toggle).appendChild(K.icon(collapsed ? 'chevronDown' : 'chevronUp', 16));
        })
      );

      panel.append(
        h(
          'header',
          { class: 'p-head' },
          K.scorePill(score, { size: 'l' }),
          score
            ? h('div', { class: 'p-sum' }, h('p', { class: 'p-verdict' }, h('span', { class: `verdict-text v-${v.id}` }, v.long), h('span', { class: 'p-of' }, ` · ${score.total} of 100`)), h('p', { class: 'p-line' }, summary))
            : h('div', { class: 'p-sum' }, h('p', { class: 'p-verdict' }, 'Scoring this job'), h('p', { class: 'p-line' }, 'Reading the description. Rescan if this stays empty.')),
          h(
            'div',
            { class: 'p-tools' },
            K.statusSelect(status, (s) => call('setStatus', s), { cls: 's', label: 'Application status' }),
            actions.rescan ? h('button', { class: 'icon-btn', type: 'button', title: 'Rescan this job', 'aria-label': 'Rescan this job', onclick: stopClick(() => call('rescan')) }, K.icon('refresh', 16)) : null,
            toggle,
            actions.openDashboard
              ? h('button', { class: 'icon-btn p-brand', type: 'button', title: 'Open in Sift', 'aria-label': 'Open in Sift dashboard', onclick: stopClick(() => call('openDashboard')) }, K.mark(20))
              : h('span', { class: 'p-brand', title: K.NAME }, K.mark(20))
          )
        )
      );

      if (needsExternalAnswer(job)) {
        const ext = externalPrompt(job, actions, false);
        panel.append(ext);
        trackExt(job.id, 'panel', ext);
      }

      // Body
      const body = h('div', { class: 'p-body' });
      const parts = h('div', { class: 'p-parts', role: 'list', 'aria-label': 'Score breakdown' });
      for (const [k, name] of K.PARTS) {
        const p = score && score.parts && score.parts[k];
        if (!p) continue;
        parts.append(
          h(
            'div',
            { class: 'part', role: 'listitem', title: `${name}: ${p.score} of 100, weight ${p.weight}%` },
            h('span', { class: 'part-name' }, name),
            K.meter(p.score, { label: name }),
            h('span', { class: 'part-num' }, String(p.score)),
            h('span', { class: 'part-label' }, p.label)
          )
        );
      }

      const side = h('div', { class: 'p-side' });
      const flags = K.sortFlags(score && score.flags);
      if (flags.length) side.append(h('div', { class: 'chips' }, flags.slice(0, 6).map(K.flagChip)));
      const matched = (score && score.matched) || [];
      const missing = (score && score.missing) || [];
      if (matched.length || missing.length) {
        side.append(
          h(
            'div',
            { class: 'chips skills' },
            matched.slice(0, 8).map((s) => h('span', { class: 'skill has' }, K.icon('check', 12), s)),
            matched.length > 8 ? h('span', { class: 'skill has' }, `+${matched.length - 8}`) : null,
            missing.map((s) => h('span', { class: 'skill gap', title: 'Asked for, not in your profile' }, s))
          )
        );
      }
      body.append(h('div', { class: 'p-grid' }, parts, side));

      // Company history (the stop-level warning lives in the apply guard).
      if (prior.company.length && prior.level !== 'stop') {
        body.append(
          h(
            'div',
            { class: 'p-note' },
            K.icon('building', 14),
            h('span', null, `Applied at ${job.company} before: `, prior.company.slice(0, 2).map((x, i) => [i ? ', ' : '', h('strong', null, x.title), ` (${K.status(x.status).label}, ${K.date(x.appliedAt)})`]))
          )
        );
      }

      // Footer: quick actions + notes
      const foot = h('footer', { class: 'p-foot' });
      const left = h('div', { class: 'p-actions' });
      const grp = K.status(status).group;
      if (grp === 'open' && prior.level === 'stop') {
        left.append(
          h('button', { class: 'btn s primary', type: 'button', onclick: stopClick(() => call('setStatus', 'skipped')) }, K.icon('ban', 14), 'Skip, already applied'),
          h('button', { class: 'btn s ghost', type: 'button', onclick: stopClick(() => call('setStatus', 'applied')) }, 'Mark as applied anyway')
        );
      } else if (grp === 'open') {
        left.append(
          h('button', { class: 'btn s primary', type: 'button', onclick: stopClick(() => call('setStatus', 'applied')) }, K.icon('send', 14), 'Mark as applied'),
          status === 'saved'
            ? h('button', { class: 'btn s', type: 'button', onclick: stopClick(() => call('setStatus', 'new')) }, K.icon('bookmark', 14), 'Saved')
            : h('button', { class: 'btn s', type: 'button', onclick: stopClick(() => call('setStatus', 'saved')) }, K.icon('bookmark', 14), 'Save'),
          h('button', { class: 'btn s ghost', type: 'button', onclick: stopClick(() => call('setStatus', 'skipped')) }, 'Not for me')
        );
      } else {
        const bits = [];
        if (job && job.appliedAt) bits.push(`Applied ${K.date(job.appliedAt)}${job.appliedVia && K.via(job.appliedVia) ? ' via ' + K.via(job.appliedVia) : ''}`);
        if (job && job.followUpAt && grp === 'active') bits.push(`follow up ${K.due(job.followUpAt)}`);
        if (status === 'skipped') bits.push('Marked as not for you');
        left.append(h('span', { class: 'p-meta' }, bits.join(' · ')));
      }

      const notes = (job && job.notes) || '';
      const ta = h('textarea', { class: 'p-textarea', rows: '3', placeholder: 'Recruiter, salary talk, next steps…', 'aria-label': 'Notes' });
      ta.value = notes;
      const saved = h('span', { class: 'p-saved', 'aria-live': 'polite' });
      const save = () => {
        if (ta.value === (job && job.notes ? job.notes : '')) return;
        call('saveNote', ta.value);
        saved.textContent = 'Saved';
      };
      ta.addEventListener('blur', save);
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          save();
        }
      });
      const notesBox = h('div', { class: 'p-notes', hidden: !notes }, ta, h('div', { class: 'p-hint' }, h('span', null, 'Saves when you click away'), saved));
      if (!notes) notesBox.hidden = true;
      const notesBtn = h(
        'button',
        { class: 'btn s ghost', type: 'button', 'aria-expanded': String(!!notes) },
        K.icon('note', 14),
        notes ? 'Notes' : 'Add note'
      );
      notesBtn.addEventListener(
        'click',
        stopClick(() => {
          notesBox.hidden = !notesBox.hidden;
          notesBtn.setAttribute('aria-expanded', String(!notesBox.hidden));
          if (!notesBox.hidden) ta.focus();
        })
      );
      foot.append(left, notesBtn);
      body.append(foot, notesBox);
      panel.append(body);
      return panel;
    });
  };

  // ---------------------------------------------------------------- Easy Apply preset bar
  // Sits on the Work experience page of an Easy Apply form.
  // state = { count, savedAt, busy, message }; actions = { fill(), save() }
  UI.presetBar = (state = {}, actions = {}) => {
    let inner;
    const render = (st) => {
      const count = st.count || 0;
      const busy = !!st.busy;
      const saved = st.savedAt ? new Date(st.savedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
      const title = count ? `Your experience preset · ${count} job${count === 1 ? '' : 's'}` : 'No experience preset yet';
      const sub = st.message || (count
        ? `Saved ${saved}. Fill rewrites these entries from it and drops undated duplicates. Only this application changes.`
        : 'Fix these entries once, then save them. Next time one click fills them in.');
      return h(
        'div',
        { class: 'ib' + (busy ? ' is-running' : ''), role: 'region', 'aria-label': 'Sift experience preset' },
        h('span', { class: 'ib-mark' }, K.mark(22)),
        h('div', { class: 'ib-text' }, h('span', null, h('strong', null, title), h('span', { class: 'ib-sub' }, sub))),
        count
          ? h('button', { class: 'btn s primary', type: 'button', disabled: busy, onclick: stopClick(() => !busy && actions.fill && actions.fill()) }, K.icon('note', 14), busy ? 'Filling…' : 'Fill from preset')
          : null,
        h('button', { class: 'btn s' + (count ? '' : ' primary'), type: 'button', disabled: busy, onclick: stopClick(() => !busy && actions.save && actions.save()) }, K.icon('bookmark', 14), count ? 'Save these instead' : 'Save as preset')
      );
    };
    let rootRef;
    const host = mount('preset', (root) => {
      rootRef = root;
      inner = render(state);
      return inner;
    });
    host.update = (st) => {
      const next = render(st || {});
      rootRef.replaceChild(next, inner);
      inner = next;
    };
    return host;
  };

  // ---------------------------------------------------------------- import bar
  UI.importBar = (state = {}, actions = {}) => {
    let inner;
    const render = (st) => {
      const found = st.found || 0;
      const imported = st.imported || 0;
      const running = !!st.running;
      const done = !running && imported > 0 && imported >= found;
      let text;
      if (running) text = h('span', null, h('strong', null, `Importing ${imported} of ${found}`), h('span', { class: 'ib-sub' }, 'Keep this tab open'));
      else if (done) text = h('span', null, h('strong', null, `${imported} applied job${imported === 1 ? '' : 's'} imported`), h('span', { class: 'ib-sub' }, 'Sift will warn you before you apply to any of them again'));
      else if (found) text = h('span', null, h('strong', null, `${found} applied job${found === 1 ? '' : 's'} on this page`), h('span', { class: 'ib-sub' }, imported ? `${imported} already imported` : 'Import them so Sift can stop you double-applying'));
      else text = h('span', null, h('strong', null, 'Import your applied jobs'), h('span', { class: 'ib-sub' }, 'Sift reads this list so it can stop you double-applying'));

      const pct = found ? Math.round((100 * imported) / found) : 0;
      const btn = running
        ? h('button', { class: 'btn s', type: 'button', onclick: stopClick(() => actions.stop && actions.stop()) }, 'Stop')
        : h('button', { class: 'btn s ' + (done ? '' : 'primary'), type: 'button', onclick: stopClick(() => actions.start && actions.start()) }, K.icon(done ? 'refresh' : 'download', 14), done ? 'Import again' : 'Import');
      return h(
        'div',
        { class: 'ib' + (running ? ' is-running' : '') + (done ? ' is-done' : ''), role: 'region', 'aria-label': 'Sift import' },
        h('span', { class: 'ib-mark' }, K.mark(22)),
        h('div', { class: 'ib-text' }, text),
        running || imported
          ? h(
              'div',
              { class: 'ib-progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(found), 'aria-valuenow': String(imported), 'aria-label': 'Import progress' },
              h('span', { class: 'ib-fill', style: { width: pct + '%' } })
            )
          : null,
        done ? h('span', { class: 'ib-done' }, K.icon('check', 16)) : null,
        btn
      );
    };
    let rootRef;
    const host = mount('import', (root) => {
      rootRef = root;
      inner = render(state);
      return inner;
    });
    // Lets the content script update the bar in place instead of replacing it.
    host.update = (st) => {
      const next = render(st || {});
      rootRef.replaceChild(next, inner);
      inner = next;
    };
    return host;
  };
})(globalThis);
