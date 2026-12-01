// Sift UI kit: safe DOM builder, icons and formatters shared by the overlay, popup and dashboard.
// Classic script. Attaches to JT.kit. Never sets innerHTML from posting data: everything is
// built with createElement / textContent.
(function (g) {
  const JT = g.JT || (g.JT = {});
  const K = (JT.kit = JT.kit || {});

  K.NAME = 'Sift';
  K.TAGLINE = 'Apply once. Aim higher.';

  // ---------- DOM ----------
  const PROPS = new Set(['value', 'checked', 'selected', 'disabled', 'indeterminate', 'open']);

  function append(el, kids) {
    for (const kid of kids) {
      if (kid == null || kid === false || kid === true) continue;
      if (Array.isArray(kid)) append(el, kid);
      else if (kid instanceof Node) el.appendChild(kid);
      else el.appendChild(document.createTextNode(String(kid)));
    }
    return el;
  }

  // h('div', { class: 'x', text: 'hi', onclick: fn, 'aria-label': '...' }, child, [children])
  K.h = function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) {
      for (const k in props) {
        const v = props[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'style' && typeof v === 'object') {
          for (const s in v) {
            if (s.startsWith('--')) el.style.setProperty(s, v[s]);
            else el.style[s] = v[s];
          }
        } else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (PROPS.has(k)) el[k] = v;
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    return append(el, kids);
  };
  K.append = (el, ...kids) => append(el, kids);
  K.clear = (el) => {
    while (el.firstChild) el.removeChild(el.firstChild);
    return el;
  };

  // ---------- Icons (24px grid, stroked) ----------
  const SVG = 'http://www.w3.org/2000/svg';
  const ICONS = {
    check: ['M5 12.5l4.5 4.5L19 7.5'],
    x: ['M6 6l12 12', 'M18 6L6 18'],
    alert: ['M10.3 4.2L2.6 17.6A2 2 0 0 0 4.3 20.6h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z', 'M12 9.5v4.5', 'M12 17.2v.01'],
    stop: ['M8.2 2.8h7.6l5.4 5.4v7.6l-5.4 5.4H8.2l-5.4-5.4V8.2z', 'M12 7.6v5.6', 'M12 16.4v.01'],
    info: ['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'M12 11v5', 'M12 7.9v.01'],
    external: ['M14 4h6v6', 'M20 4l-8.5 8.5', 'M18 13.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5.5'],
    chevronDown: ['M6 9l6 6 6-6'],
    chevronUp: ['M6 15l6-6 6 6'],
    chevronRight: ['M9 6l6 6-6 6'],
    refresh: ['M4.5 12a7.5 7.5 0 0 1 13-5.1L20 9', 'M20 4.5V9h-4.5', 'M19.5 12a7.5 7.5 0 0 1-13 5.1L4 15', 'M4 19.5V15h4.5'],
    plus: ['M12 5v14', 'M5 12h14'],
    search: ['M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z', 'M20 20l-4.4-4.4'],
    calendar: ['M5 5.5h14a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1z', 'M4 10h16', 'M8.5 3.5v4', 'M15.5 3.5v4'],
    clock: ['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'M12 7.5V12l3 2'],
    bookmark: ['M7 3.5h10a1 1 0 0 1 1 1v16l-6-4-6 4v-16a1 1 0 0 1 1-1z'],
    send: ['M20.5 3.5L10 14', 'M20.5 3.5l-6.5 17-4-6.5-6.5-4z'],
    ban: ['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'M6 6l12 12'],
    grid: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'],
    columns: ['M4 4.5h4.5v15H4z', 'M10 4.5h4.5v10H10z', 'M16 4.5h4v6.5h-4z'],
    list: ['M9 6.5h11', 'M9 12h11', 'M9 17.5h11', 'M4.5 6.5h.01', 'M4.5 12h.01', 'M4.5 17.5h.01'],
    sun: ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M12 2.5v2', 'M12 19.5v2', 'M2.5 12h2', 'M19.5 12h2', 'M5.3 5.3l1.4 1.4', 'M17.3 17.3l1.4 1.4', 'M5.3 18.7l1.4-1.4', 'M17.3 6.7l1.4-1.4'],
    sliders: ['M4 7h9', 'M17 7h3', 'M4 17h3', 'M11 17h9', 'M15 5v4', 'M9 15v4'],
    download: ['M12 4v11', 'M7 10.5l5 5 5-5', 'M5 20h14'],
    upload: ['M12 20V9', 'M7 13.5l5-5 5 5', 'M5 4h14'],
    trash: ['M4 7h16', 'M10 11v6', 'M14 11v6', 'M6 7l1 13h10l1-13', 'M9 7V4h6v3'],
    note: ['M6 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20V4a.5.5 0 0 1 0-.5z', 'M14 3.5V8h4', 'M9 13h6', 'M9 16.5h4'],
    pin: ['M12 21s-6.5-5.8-6.5-11a6.5 6.5 0 0 1 13 0c0 5.2-6.5 11-6.5 11z', 'M12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z'],
    people: ['M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5', 'M16 4.3a3.5 3.5 0 0 1 0 6.4', 'M18 14.8c1.8.7 3 2.5 3 5.2'],
    arrowUp: ['M12 19V5', 'M6 11l6-6 6 6'],
    arrowDown: ['M12 5v14', 'M6 13l6 6 6-6'],
    repeat: ['M17 2.5l3 3-3 3', 'M4 11.5v-2a4 4 0 0 1 4-4h12', 'M7 21.5l-3-3 3-3', 'M20 12.5v2a4 4 0 0 1-4 4H4'],
    building: ['M5 20.5V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15.5', 'M15 9h3a1 1 0 0 1 1 1v10.5', 'M3 20.5h18', 'M8.5 8h3', 'M8.5 12h3', 'M8.5 16h3'],
    pound: ['M16.5 6.5A3.8 3.8 0 0 0 9 8v5.5c0 2.5-1 4.5-3 6h12', 'M6 13h8'],
    target: ['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M12 11.9v.2'],
    flag: ['M5 21V4', 'M5 4h11l-2 4 2 4H5'],
    grip: ['M9 6h.01', 'M15 6h.01', 'M9 12h.01', 'M15 12h.01', 'M9 18h.01', 'M15 18h.01'],
    moon: ['M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z'],
  };

  K.icon = function icon(name, size = 16, cls) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', size);
    svg.setAttribute('height', size);
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', name === 'grip' ? '3' : '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('class', 'icon' + (cls ? ' ' + cls : ''));
    for (const d of ICONS[name] || ICONS.info) {
      const p = document.createElementNS(SVG, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    }
    return svg;
  };

  // Brand mark: blue mesh tile, a funnel of two bars and the one dot that gets through.
  let markSeq = 0;
  K.mark = function mark(size = 20) {
    const id = 'siftg' + ++markSeq;
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 32 32');
    svg.setAttribute('width', size);
    svg.setAttribute('height', size);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'mark');
    const defs = document.createElementNS(SVG, 'defs');
    const lin = document.createElementNS(SVG, 'linearGradient');
    lin.setAttribute('id', id + 'a');
    lin.setAttribute('x1', '0');
    lin.setAttribute('y1', '0');
    lin.setAttribute('x2', '1');
    lin.setAttribute('y2', '1');
    for (const [o, c] of [['0', '#2f6df6'], ['0.55', '#3b4fd8'], ['1', '#4a35c4']]) {
      const s = document.createElementNS(SVG, 'stop');
      s.setAttribute('offset', o);
      s.setAttribute('stop-color', c);
      lin.appendChild(s);
    }
    const rad = document.createElementNS(SVG, 'radialGradient');
    rad.setAttribute('id', id + 'b');
    rad.setAttribute('cx', '0.18');
    rad.setAttribute('cy', '0.12');
    rad.setAttribute('r', '0.7');
    for (const [o, c, op] of [['0', '#5fd0ff', '0.85'], ['1', '#5fd0ff', '0']]) {
      const s = document.createElementNS(SVG, 'stop');
      s.setAttribute('offset', o);
      s.setAttribute('stop-color', c);
      s.setAttribute('stop-opacity', op);
      rad.appendChild(s);
    }
    const dusk = document.createElementNS(SVG, 'radialGradient');
    dusk.setAttribute('id', id + 'c');
    dusk.setAttribute('cx', '0.92');
    dusk.setAttribute('cy', '0.96');
    dusk.setAttribute('r', '0.62');
    for (const [o, op] of [['0', '0.55'], ['1', '0']]) {
      const s = document.createElementNS(SVG, 'stop');
      s.setAttribute('offset', o);
      s.setAttribute('stop-color', '#8a5cff');
      s.setAttribute('stop-opacity', op);
      dusk.appendChild(s);
    }
    defs.append(lin, rad, dusk);
    svg.appendChild(defs);
    const r1 = document.createElementNS(SVG, 'rect');
    r1.setAttribute('width', '32');
    r1.setAttribute('height', '32');
    r1.setAttribute('rx', '8');
    r1.setAttribute('fill', `url(#${id}a)`);
    const r3 = r1.cloneNode();
    r3.setAttribute('fill', `url(#${id}c)`);
    const r2 = r1.cloneNode();
    r2.setAttribute('fill', `url(#${id}b)`);
    svg.append(r1, r3, r2);
    const bars = document.createElementNS(SVG, 'path');
    bars.setAttribute('d', 'M7.5 10.5h17M11 16.5h10');
    bars.setAttribute('stroke', '#fff');
    bars.setAttribute('stroke-width', '3.2');
    bars.setAttribute('stroke-linecap', 'round');
    bars.setAttribute('fill', 'none');
    const dot = document.createElementNS(SVG, 'circle');
    dot.setAttribute('cx', '16');
    dot.setAttribute('cy', '22.6');
    dot.setAttribute('r', '2.3');
    dot.setAttribute('fill', '#fff');
    svg.append(bars, dot);
    return svg;
  };

  // ---------- Formatting ----------
  const T = () => JT.text || {};
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // "19 Nov" with a non-breaking space so the date never splits across lines.
  K.date = (iso) => {
    if (!iso) return '';
    if (T().shortDate) return T().shortDate(iso).replace(/ /g, '\u00a0');
    const d = new Date(iso);
    return `${d.getDate()}\u00a0${MONTHS[d.getMonth()]}`;
  };
  K.dateLong = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  };
  K.daysSince = (iso) => (iso ? (Date.now() - Date.parse(iso)) / 86400000 : null);
  K.ago = (iso) => {
    if (!iso) return '';
    if (T().ago) return T().ago(iso);
    const d = K.daysSince(iso);
    if (d < 1) return 'today';
    return `${Math.floor(d)}d ago`;
  };
  // "in 3 days", "today", "2 days late"
  K.due = (iso) => {
    if (!iso) return '';
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const d = new Date(iso);
    d.setHours(0, 0, 0, 0);
    const days = Math.round((d - start) / 86400000);
    if (days === 0) return 'today';
    if (days === 1) return 'tomorrow';
    if (days === -1) return '1 day late';
    if (days < 0) return `${-days} days late`;
    return `in ${days} days`;
  };
  K.isDue = (iso) => !!iso && Date.parse(iso) <= Date.now() + 0;
  K.isoDate = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  K.fromIsoDate = (s) => (s ? new Date(s + 'T09:00:00').toISOString() : null);

  const SYM = { GBP: '£', USD: '$', EUR: '€' };
  K.money = (n, cur = 'GBP') => {
    if (n == null) return '';
    const sym = SYM[cur] || cur + ' ';
    return n >= 1000 ? `${sym}${Math.round(n / 1000)}k` : `${sym}${Math.round(n)}`;
  };
  K.moneyRange = (min, max, cur = 'GBP', period = 'year') => {
    if (min == null && max == null) return '';
    if (T().moneyRange) return T().moneyRange(min, max, cur, period);
    const lo = K.money(min ?? max, cur);
    const hi = max != null && max !== min ? K.money(max, cur).replace(/^\D+/, '') : '';
    return hi ? `${lo.replace(/k$/, '')}–${hi}` : lo;
  };

  // Pay summary for lists.
  //   posted yearly GBP: { text: "£110–130k", sub: "posted" }
  //   day rate / other currency: { text: "£550–650/day", sub: "≈ £121–143k a year" }
  //   nothing posted: { text: "~£125k", sub: "estimate", estimated: true }
  // `max` is the annual GBP figure used for sorting and the minimum-pay filter.
  // score.pay is annualised in GBP (its `currency` is the posting's), so it's formatted as £.
  K.pay = (job, score) => {
    const p = score && score.pay;
    const sal = job && job.salary;
    const annual = p && (p.annualMin || p.annualMax) ? p : null;
    const max = annual ? annual.annualMax || annual.annualMin : null;
    if (sal && (sal.min || sal.max)) {
      const cur = sal.currency || 'GBP';
      const period = sal.period || 'year';
      const text = K.moneyRange(sal.min, sal.max, cur, period);
      const converted = cur !== 'GBP' || period !== 'year';
      return {
        text,
        sub: converted && annual ? `≈ ${K.moneyRange(annual.annualMin, annual.annualMax, 'GBP', 'year')} a year` : 'posted',
        estimated: false,
        none: false,
        max,
      };
    }
    if (annual) {
      const mid = annual.estimated ? (annual.annualMin + annual.annualMax) / 2 : null;
      return {
        text: annual.estimated ? `~${K.money(mid, 'GBP')}` : K.moneyRange(annual.annualMin, annual.annualMax, 'GBP', 'year'),
        sub: annual.estimated ? 'estimate' : 'posted',
        estimated: !!annual.estimated,
        none: false,
        max,
      };
    }
    if (sal && sal.text) return { text: sal.text, sub: '', none: false, max: null };
    return { text: 'No salary', sub: '', none: true, max: null };
  };

  // ---------- Statuses and verdicts ----------
  const FALLBACK_STATUS = [
    ['new', 'New', 'open'], ['saved', 'Saved', 'open'], ['applied', 'Applied', 'active'],
    ['screening', 'Screening', 'active'], ['interview', 'Interview', 'active'], ['offer', 'Offer', 'active'],
    ['rejected', 'Rejected', 'closed'], ['ghosted', 'No reply', 'closed'], ['withdrawn', 'Withdrawn', 'closed'],
    ['skipped', 'Not for me', 'closed'],
  ].map(([id, label, group]) => ({ id, label, group }));
  K.statuses = () => (JT.STATUS && JT.STATUS.length ? JT.STATUS : FALLBACK_STATUS);
  const TONE = {
    new: 'neutral', saved: 'accent', applied: 'accent', screening: 'info', interview: 'violet',
    offer: 'good', rejected: 'bad', ghosted: 'neutral', withdrawn: 'neutral', skipped: 'neutral',
  };
  K.status = (id) => {
    const s = K.statuses().find((x) => x.id === id) || { id, label: id || 'New', group: 'open' };
    return { ...s, tone: TONE[id] || 'neutral' };
  };
  const APPLIED = new Set(['applied', 'screening', 'interview', 'offer', 'rejected', 'ghosted', 'withdrawn']);
  K.isAppliedStatus = (s) => APPLIED.has(s);
  K.isApplied = (job) => (JT.isApplied ? JT.isApplied(job) : !!job && (APPLIED.has(job.status) || !!job.appliedAt));

  const VERDICT = {
    strong: { label: 'Strong', long: 'Strong match' },
    good: { label: 'Good', long: 'Good match' },
    stretch: { label: 'Stretch', long: 'Stretch' },
    skip: { label: 'Low', long: 'Low match' },
  };
  K.verdictOf = (score) => {
    if (!score) return 'skip';
    if (score.verdict) return score.verdict;
    const t = score.total || 0;
    return t >= 75 ? 'strong' : t >= 55 ? 'good' : t >= 35 ? 'stretch' : 'skip';
  };
  K.verdict = (score) => {
    const v = K.verdictOf(score);
    return { id: v, ...VERDICT[v] };
  };

  K.PARTS = [
    ['pay', 'Pay'],
    ['fit', 'Fit'],
    ['location', 'Location'],
    ['level', 'Level'],
    ['odds', 'Odds'],
  ];
  K.PART_SHORT = { pay: 'Pay', fit: 'Fit', location: 'Loc', level: 'Level', odds: 'Odds' };

  K.workplace = (w) => ({ remote: 'Remote', hybrid: 'Hybrid', onsite: 'On-site' })[w] || '';
  K.employment = (e) => ({ 'full-time': 'Full-time', contract: 'Contract', 'part-time': 'Part-time', temporary: 'Temporary' })[e] || '';
  K.via = (v) => ({ 'easy-apply': 'Easy Apply', external: 'company site', manual: 'added by hand', import: 'imported', linkedin: 'LinkedIn' })[v] || '';

  // Short location: "London, England, United Kingdom" → "London"
  K.place = (loc) => {
    if (!loc) return '';
    const first = String(loc).split(',')[0].trim();
    return first.replace(/\s+Area$/i, '');
  };

  // Worst flags first: bad, warn, good.
  K.sortFlags = (flags) => {
    const rank = { bad: 0, warn: 1, good: 2 };
    return (flags || []).slice().sort((a, b) => (rank[a.level] ?? 3) - (rank[b.level] ?? 3));
  };

  // Everything you have already sent that relates to this posting.
  // level: "stop" (this role or a near-identical one was applied to),
  //        "caution" (other applications at the company, or you passed on this role before), or null.
  K.priorApps = (job, score) => {
    const dup = (score && score.dup) || {};
    const selfId = job && job.id;
    const sent = (x) => x && (APPLIED.has(x.status) || !!x.appliedAt);
    const out = { level: null, self: null, same: null, similar: [], company: [], passed: null };
    if (job && K.isApplied(job)) {
      out.self = { id: job.id, title: job.title, status: job.status, appliedAt: job.appliedAt, appliedVia: job.appliedVia };
    }
    const sr = dup.sameRole;
    if (sr && sr.id !== selfId) {
      if (sent(sr)) out.same = sr;
      else if (sr.status === 'skipped') out.passed = sr;
    }
    const seen = new Set([selfId, out.same && out.same.id]);
    for (const s of dup.similar || []) {
      if (seen.has(s.id)) continue;
      if (sent(s)) {
        out.similar.push(s);
        seen.add(s.id);
      } else if (s.status === 'skipped' && !out.passed) out.passed = s;
    }
    for (const c of dup.company || []) {
      if (seen.has(c.id) || !sent(c)) continue;
      out.company.push(c);
      seen.add(c.id);
    }
    if (out.self || out.same || out.similar.length) out.level = 'stop';
    else if (out.company.length || out.passed) out.level = 'caution';
    // Latest known application date across the stop-level matches.
    const dates = [out.self, out.same, ...out.similar].filter(Boolean).map((x) => x.appliedAt).filter(Boolean).sort();
    out.lastApplied = dates.length ? dates[dates.length - 1] : null;
    return out;
  };

  // ---------- Small components (work in light DOM and in shadow roots) ----------
  const h = K.h;

  K.scorePill = (score, opts = {}) => {
    const v = K.verdict(score);
    const total = score && Number.isFinite(score.total) ? Math.round(score.total) : null;
    return h(
      'span',
      {
        class: `score-pill v-${v.id}` + (opts.size ? ` is-${opts.size}` : ''),
        title: total == null ? 'Not scored yet' : `Score ${total} of 100 · ${v.long}`,
        'aria-label': total == null ? 'Not scored' : `Score ${total}, ${v.long}`,
      },
      total == null ? '–' : String(total)
    );
  };

  K.statusChip = (status, extra) => {
    const s = K.status(status);
    return h('span', { class: `status-chip t-${s.tone}`, dataset: { status: s.id } }, h('span', { class: 'dot', 'aria-hidden': 'true' }), s.label, extra ? h('span', { class: 'status-extra' }, extra) : null);
  };

  K.flagChip = (f) =>
    h('span', { class: `flag-chip f-${f.level || 'warn'}`, title: f.text }, K.icon(f.level === 'good' ? 'check' : f.level === 'bad' ? 'ban' : 'alert', 12), h('span', { class: 'f-text' }, f.text));

  K.meter = (value, opts = {}) => {
    const v = Math.max(0, Math.min(100, Math.round(value || 0)));
    return h(
      'span',
      {
        class: 'meter' + (v < 35 ? ' is-low' : '') + (opts.cls ? ' ' + opts.cls : ''),
        role: 'img',
        'aria-label': opts.label ? `${opts.label} ${v} of 100` : `${v} of 100`,
        title: opts.title || null,
      },
      h('span', { class: 'meter-fill', style: { width: Math.max(v, 2) + '%' } })
    );
  };

  // Native select inside a wrapper that draws the chevron (no background-image, so it works
  // under LinkedIn's CSP too). Returns the wrapper; the select is wrapper.select.
  K.select = (options, current, onChange, opts = {}) => {
    const sel = h('select', { class: 'select', 'aria-label': opts.label || null, id: opts.id || null, name: opts.name || null });
    for (const o of options) sel.appendChild(h('option', { value: o.value, selected: String(o.value) === String(current) }, o.label));
    if (onChange) sel.addEventListener('change', () => onChange(sel.value));
    const wrap = h('span', { class: 'select-wrap' + (opts.cls ? ' ' + opts.cls : '') }, sel, K.icon('chevronDown', 14, 'select-chev'));
    wrap.select = sel;
    return wrap;
  };

  K.statusSelect = (current, onChange, opts = {}) => {
    const groups = { open: 'To apply', active: 'In progress', closed: 'Closed' };
    const sel = h('select', { class: 'select', 'aria-label': opts.label || 'Status', id: opts.id || null });
    let group = null;
    let og = null;
    for (const s of K.statuses()) {
      if (s.group !== group) {
        group = s.group;
        og = h('optgroup', { label: groups[group] || group });
        sel.appendChild(og);
      }
      og.appendChild(h('option', { value: s.id, selected: s.id === current }, s.label));
    }
    sel.addEventListener('change', () => onChange(sel.value));
    const s = K.status(current);
    const wrap = h('span', { class: `select-wrap status-select t-${s.tone}` + (opts.cls ? ' ' + opts.cls : '') }, h('span', { class: 'dot', 'aria-hidden': 'true' }), sel, K.icon('chevronDown', 14, 'select-chev'));
    wrap.select = sel;
    return wrap;
  };

  // CSV with spreadsheet-formula guarding.
  K.csv = (rows) =>
    rows
      .map((r) =>
        r
          .map((c) => {
            let s = c == null ? '' : String(c);
            if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
            return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
          })
          .join(',')
      )
      .join('\r\n');

  K.download = (filename, text, type = 'application/json') => {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  // LinkedIn job id from a URL: /jobs/view/123 or currentJobId=123
  K.linkedInId = (url) => {
    if (!url) return null;
    const m = String(url).match(/\/jobs\/view\/(?:[^/?#]*?-)?(\d{6,})/) || String(url).match(/[?&]currentJobId=(\d+)/);
    return m ? m[1] : null;
  };

  // Theme for extension pages: ?theme=dark|light, then saved choice, else system.
  K.applyTheme = () => {
    let t = null;
    try {
      t = new URLSearchParams(location.search).get('theme') || localStorage.getItem('sift.theme');
    } catch (e) {
      /* storage blocked */
    }
    if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t;
    else delete document.documentElement.dataset.theme;
    return t || 'auto';
  };
})(globalThis);
