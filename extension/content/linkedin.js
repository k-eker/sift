// LinkedIn content script: reads the job list and the open job, records applications,
// and places the overlay (badges, score panel, apply guard, import bar).
//
// LinkedIn changes its markup often, so every field is found in layers: job IDs from links
// and data attributes first, then known class names, then plain-text patterns.
// Run JT.li.debug() in the page console to see what was found.
(function () {
  const JT = globalThis.JT;
  if (!JT || JT.li) return;
  const T = JT.text;
  const ST = JT.store;
  const LI = (JT.li = {});

  // ---------- small helpers ----------
  const $ = (sel, root = document) => { try { return root.querySelector(sel); } catch { return null; } };
  const $$ = (sel, root = document) => { try { return [...root.querySelectorAll(sel)]; } catch { return []; } };
  const first = (root, sels) => { for (const s of sels) { const el = $(s, root); if (el && T.clean(el.textContent)) return el; } return null; };
  const txt = (el) => (el ? T.clean(el.innerText || el.textContent) : '');
  // LinkedIn repeats titles in visually hidden spans ("Engineer\nEngineer with verification").
  const firstLine = (el) => {
    if (!el) return '';
    const strong = $('strong', el);
    const s = (strong ? strong.innerText || strong.textContent : el.innerText || el.textContent) || '';
    return T.clean(s.split('\n').map((l) => l.trim()).filter(Boolean)[0] || '').replace(/\s+with verification$/i, '');
  };
  const linesOf = (el) => {
    const out = [];
    for (const l of String(el?.innerText || '').split('\n')) {
      const c = T.clean(l);
      if (c && c !== out[out.length - 1]) out.push(c);
    }
    return out;
  };
  const isOurs = (el) => !!el?.closest?.('[data-jt]');

  LI.idFromHref = (href) => {
    const s = String(href || '');
    const m = s.match(/\/jobs\/view\/(?:[^/?#]*?-)?(\d{7,})/) || s.match(/[?&](?:currentJobId|jobId)=(\d{7,})/);
    return m ? m[1] : null;
  };
  LI.currentJobId = () => LI.idFromHref(location.href);

  // "3 days ago", "Reposted 2 weeks ago", "an hour ago" → ISO
  LI.relToIso = (s) => {
    const m = String(s || '').match(/\b(\d+|a|an|one)\s+(second|minute|hour|day|week|month|year)s?\s+ago\b/i) ||
      String(s || '').match(/\b(\d+)\s*(s|m|h|d|w|mo|y)\s+ago\b/i);
    if (!m) return null;
    const n = /^\d+$/.test(m[1]) ? +m[1] : 1;
    const unit = m[2].toLowerCase();
    const ms = { second: 1e3, s: 1e3, minute: 6e4, m: 6e4, hour: 36e5, h: 36e5, day: JT.DAY, d: JT.DAY, week: 7 * JT.DAY, w: 7 * JT.DAY, month: 30 * JT.DAY, mo: 30 * JT.DAY, year: 365 * JT.DAY, y: 365 * JT.DAY }[unit];
    return new Date(Date.now() - n * ms).toISOString();
  };

  const workplaceIn = (s) => (/\bremote\b/i.test(s) ? 'remote' : /\bhybrid\b/i.test(s) ? 'hybrid' : /\bon-?site\b/i.test(s) ? 'onsite' : null);
  const employmentIn = (s) => {
    const m = String(s).match(/\b(full-time|part-time|contract|temporary|internship|volunteer)\b/i);
    return m ? m[1].toLowerCase() : null;
  };
  const applicantsIn = (s) => {
    const m = String(s).match(/(over\s+)?(\d[\d,]*)\s+(applicants?|people clicked apply)/i);
    return m ? +m[2].replace(/,/g, '') : null;
  };
  const APPLIED_RE = /\bApplied\s+(?:on\s+)?((?:\d+|a|an)\s+\w+\s+ago|\d+\s*(?:s|m|h|d|w|mo|y)\s+ago)/i;
  // Newer top card: "Application status / Application submitted / now" (or "2 days ago").
  const SUBMITTED_RE = /\bApplication submitted\b[\s·]*((?:\d+|a|an)\s+\w+\s+ago|\d+\s*(?:s|m|h|d|w|mo|y)\s+ago|just now|now)?/i;
  const appliedIn = (text) => {
    const m = String(text || '').match(APPLIED_RE);
    if (m) return m;
    const s = String(text || '').match(SUBMITTED_RE);
    return s ? [s[0], s[1] && !/now/i.test(s[1]) ? s[1] : ''] : null;
  };
  // The Easy Apply modal: a dialog on the classic layout, a plain block headed "Apply to <company>" on the newer one.
  const inEasyApply = (el) => {
    if (el.closest('[role="dialog"], .jobs-easy-apply-modal, .artdeco-modal')) return true;
    for (let m = el.parentElement, i = 0; m && i < 25; m = m.parentElement, i++) {
      if ([...m.querySelectorAll('h1,h2,h3')].some((x) => /^apply to\b/i.test(T.clean(x.textContent)))) return true;
    }
    return false;
  };

  // ---------- job list cards ----------
  const DETAIL_SELS = ['.jobs-search__job-details--container', '.jobs-search__job-details', '.job-view-layout', '.jobs-details', '.scaffold-layout__detail'];
  const detailRoot = () => first(document, DETAIL_SELS) || sduiScope();
  const CARD_KEY = '[componentkey^="job-card-component-ref-"]';
  const inCard = (el) => !!el?.closest?.(CARD_KEY) || !!el?.closest?.('[data-occludable-job-id]');
  const follows = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); // b comes after a

  // Newer LinkedIn (2025–26, "SDUI"): hashed class names, so we anchor on the "About the job"
  // heading, data-testid / componentkey attributes and the order of text lines instead.
  const aboutHeading = () => $$('h2').find((h) => !isOurs(h) && /^about the job$/i.test(T.clean(h.textContent)));
  function sduiScope() {
    const h2 = aboutHeading();
    return h2 ? h2.closest('[data-testid="lazy-column"]') || h2.closest('main') || null : null;
  }

  LI.cards = () => {
    const sdui = $$(CARD_KEY).filter((c) => !isOurs(c) && !c.parentElement?.closest(CARD_KEY));
    if (sdui.length) return sdui;
    const detail = first(document, DETAIL_SELS);
    const roots = new Set();
    const add = (el) => {
      if (!el || isOurs(el) || (detail && detail.contains(el) && !/\/jobs\/view\//.test(location.pathname))) return;
      if (/\/jobs\/view\//.test(location.pathname) && detail && detail.contains(el) && !el.closest('li')) return;
      roots.add(el.closest('li') || el);
    };
    $$('[data-occludable-job-id]').forEach(add);
    $$('[data-job-id]').forEach(add);
    if (!roots.size) $$('a[href*="/jobs/view/"]').forEach((a) => { const li = a.closest('li'); if (li) add(li); });
    return [...roots];
  };

  LI.readCard = (card) => {
    const key = (card.getAttribute('componentkey') || '').match(/^job-card-component-ref-(\d{6,})/);
    if (key) return readCardSdui(card, key[1]);
    const idAttr = card.getAttribute('data-occludable-job-id') || $('[data-job-id]', card)?.getAttribute('data-job-id') || card.getAttribute('data-job-id');
    const link = $('a[href*="/jobs/view/"]', card);
    const sourceId = (idAttr && (idAttr.match(/\d{7,}/) || [])[0]) || LI.idFromHref(link?.href);
    if (!sourceId) return null;
    const lines = linesOf(card);
    const titleEl = first(card, ['.job-card-list__title--link', '.job-card-container__link', '.artdeco-entity-lockup__title', '.job-card-list__title', 'a[href*="/jobs/view/"]']);
    const title = firstLine(titleEl) || (link?.getAttribute('aria-label') || '').replace(/\s+with verification$/i, '') || lines[0] || '';
    if (!title) return null;
    const company = txt(first(card, ['.artdeco-entity-lockup__subtitle', '.job-card-container__primary-description', '.job-card-container__company-name'])) ||
      lines.find((l) => l !== title && !/with verification/i.test(l)) || '';
    const locEl = first(card, ['.artdeco-entity-lockup__caption', '.job-card-container__metadata-wrapper', '.job-card-container__metadata-item']);
    const location = txt(locEl) || lines[lines.indexOf(company) + 1] || '';
    const all = lines.join('\n');
    const salLine = lines.find((l) => /[£$€]\s?\d/.test(l));
    const applied = lines.some((l) => /^Applied\b/i.test(l));
    return {
      card,
      job: {
        id: `li:${sourceId}`,
        source: 'linkedin',
        sourceId,
        url: `https://www.linkedin.com/jobs/view/${sourceId}/`,
        title: title.replace(/\s*\((remote|hybrid|on-site)\)\s*$/i, ''),
        company,
        companyLogo: $('img', card)?.src || null,
        location: location.replace(/\s*\((remote|hybrid|on-site)\)\s*/i, '').trim(),
        workplace: workplaceIn(location),
        salary: salLine ? JT.salary.parse(salLine) : null,
        easyApply: /\bEasy Apply\b/.test(all) || null,
        ...(applied ? { status: 'applied', appliedVia: 'linkedin', note: 'Seen as applied on LinkedIn' } : {}),
      },
    };
  };

  // Card lines in the new layout: [a11y title], title, company, location, then pay, "Posted …",
  // state ("Viewed", "Saved", "Applied") and "Easy Apply" in any order.
  function readCardSdui(card, sourceId) {
    const lines = [];
    for (const raw of linesOf(card)) {
      const l = raw.replace(/^Selected,\s*/i, '').replace(/\s*\((verified job)\)$/i, '').trim();
      if (l && l !== lines[lines.length - 1]) lines.push(l);
    }
    const [title, company, location = ''] = lines;
    if (!title || !company) return null;
    const rest = lines.slice(3);
    const salLine = rest.find((l) => /\d\s*[kK]?\s*(GBP|USD|EUR)\b|[£$€]\s?\d/.test(l));
    const posted = rest.find((l) => /^posted\b/i.test(l)) || rest.find((l) => /\bago$/i.test(l));
    const applied = rest.some((l) => /^applied\b/i.test(l));
    return {
      card,
      locationText: location,
      job: {
        id: `li:${sourceId}`,
        source: 'linkedin',
        sourceId,
        url: `https://www.linkedin.com/jobs/view/${sourceId}/`,
        title,
        company,
        companyLogo: $('img', card)?.src || null,
        location: location.replace(/\s*\((remote|hybrid|on-site)\)\s*/i, '').trim(),
        workplace: workplaceIn(location),
        salary: salLine ? JT.salary.parse(salLine) : null,
        postedAt: posted ? LI.relToIso(posted) : null,
        easyApply: rest.includes('Easy Apply') || null,
        ...(applied ? { status: 'applied', appliedVia: 'linkedin', note: 'Seen as applied on LinkedIn' } : {}),
      },
    };
  }

  // ---------- open job (detail pane or full page) ----------
  LI.readDetail = () => LI.readDetailClassic() || LI.readDetailSdui();

  LI.readDetailSdui = () => {
    const sourceId = LI.currentJobId();
    const h2 = aboutHeading();
    if (!sourceId || !h2) return null;
    const scope = sduiScope() || document.body;
    const descEl = $$('[data-testid="expandable-text-box"]', scope).find((e) => follows(h2, e) && !e.closest('[componentkey*="AboutTheCompany"]'));
    // The "Manchester, England · 2 weeks ago · 55 applicants" line, the smallest element holding it.
    const metaRe = /\bago\b|\b\d[\d,]*\+?\s+(applicants?|people clicked apply)\b/i;
    const metas = $$('p, span, div', scope).filter((e) => !isOurs(e) && !inCard(e) && follows(e, h2) && e.textContent.length < 240 && /·/.test(e.textContent) && metaRe.test(e.textContent));
    const meta = metas.sort((a, b) => a.textContent.length - b.textContent.length)[0];
    if (!meta) return null;
    // Top card = the largest block around the meta line that has no section heading in it.
    let top = meta;
    while (top.parentElement && top.parentElement !== scope && !top.parentElement.querySelector('h2') && !isOurs(top.parentElement)) top = top.parentElement;
    const lines = linesOf(top).filter((l) => !/^(promoted|sponsored)\b/i.test(l) || /·/.test(l));
    const mi = lines.findIndex((l) => /·/.test(l) && metaRe.test(l));
    const metaLine = lines[mi] || T.clean(meta.textContent);
    const [docTitle, docCompany] = document.title.split(' | ');
    const title = (mi >= 1 && lines[mi - 1]) || docTitle || '';
    const company = (mi >= 2 && lines[mi - 2]) || docCompany || '';
    const pills = lines.slice(mi + 1);
    const applyBtn = $$('button, a', top).find((b) => !isOurs(b) && (/^(easy apply|apply)$/i.test(T.clean(b.innerText)) || /^(easy apply|apply)\b/i.test(b.getAttribute('aria-label') || '')));
    const salLine = pills.find((l) => /\d\s*[kK]?\s*(GBP|USD|EUR)\b|[£$€]\s?\d/.test(l));
    const description = descEl ? String(descEl.innerText || '').trim() : '';
    const appliedM = appliedIn(top.innerText) || appliedIn(String(scope.innerText || '').slice(0, 4000));
    // Anchors: panel goes right above the "About the job" section, guard right above the Apply row.
    let section = h2;
    while (section.parentElement && !section.parentElement.contains(top)) section = section.parentElement;
    let applyRow = applyBtn;
    while (applyRow && applyRow.parentElement && applyRow.parentElement !== top && !applyRow.parentElement.contains(meta)) applyRow = applyRow.parentElement;
    return {
      root: scope,
      top,
      applyBtn,
      panelAnchor: section,
      guardAnchor: applyRow || null,
      job: {
        id: `li:${sourceId}`,
        source: 'linkedin',
        sourceId,
        url: `https://www.linkedin.com/jobs/view/${sourceId}/`,
        title,
        company,
        companyLogo: ($('img', top) || {}).src || null,
        location: (metaLine.split('·')[0] || '').trim(),
        workplace: pills.map(workplaceIn).find(Boolean) || null,
        employmentType: pills.map(employmentIn).find(Boolean) || null,
        salary: (salLine && JT.salary.parse(salLine)) || JT.salary.findInText(description),
        postedAt: LI.relToIso(metaLine),
        reposted: /\breposted\b/i.test(metaLine),
        applicants: applicantsIn(metaLine),
        easyApply: applyBtn ? /easy apply/i.test(`${applyBtn.innerText} ${applyBtn.getAttribute('aria-label') || ''}`) : null,
        description,
        detail: true,
      },
      appliedAt: appliedM ? LI.relToIso(appliedM[1]) || JT.now() : null,
    };
  };

  LI.readDetailClassic = () => {
    const sourceId = LI.currentJobId();
    const root = first(document, DETAIL_SELS);
    if (!sourceId || !root) return null;
    const top = first(root, ['.job-details-jobs-unified-top-card__container--two-pane', '.jobs-unified-top-card', '.job-details-jobs-unified-top-card__container', '.jobs-details__main-content', '.jobs-details-top-card']) || root;
    const title = firstLine(first(top, ['.job-details-jobs-unified-top-card__job-title', '.jobs-unified-top-card__job-title', 'h1']));
    if (!title) return null;
    const companyEl = first(top, ['.job-details-jobs-unified-top-card__company-name a', '.job-details-jobs-unified-top-card__company-name', '.jobs-unified-top-card__company-name', 'a[href*="/company/"]']);
    const primary = txt(first(top, ['.job-details-jobs-unified-top-card__primary-description-container', '.job-details-jobs-unified-top-card__tertiary-description-container', '.jobs-unified-top-card__primary-description', '.job-details-jobs-unified-top-card__primary-description']));
    const pills = $$('.job-details-preferences-and-skills, .job-details-fit-level-preferences, .job-details-jobs-unified-top-card__job-insight, .jobs-unified-top-card__job-insight', root).map(txt).join(' · ');
    const descEl = first(root, ['#job-details', '.jobs-description__content', '.jobs-box__html-content', '.jobs-description-content__text', '.jobs-description']);
    let description = descEl ? String(descEl.innerText || '').trim() : '';
    if (!description) {
      const h = $$('h2, h3', root).find((e) => /about the job/i.test(e.textContent));
      description = h ? String(h.parentElement?.innerText || '').trim() : '';
    }
    const topText = String(top.innerText || '');
    const headText = `${primary}\n${pills}\n${topText}`;
    const location = (primary.split('·')[0] || '').trim();
    const applyBtn = LI.applyButton(root);
    const appliedM = appliedIn(root.innerText);
    const salText = (headText.match(/[£$€]\s?\d[\d.,]*\s*[kK]?(?:\/\w+)?(?:\s*[-–]\s*[£$€]?\s?\d[\d.,]*\s*[kK]?(?:\/\w+)?)?/) || [])[0];
    const salary = (salText && JT.salary.parse(salText)) || JT.salary.findInText(description);
    const descBox = descEl?.closest('article, .jobs-box, .jobs-description') || descEl;
    const applyRow = applyBtn?.closest('.mt5, .display-flex, .jobs-s-apply, .jobs-apply-button--top-card') || applyBtn?.parentElement;
    return {
      root,
      top,
      applyBtn,
      panelAnchor: descBox || null,
      guardAnchor: applyRow || null,
      job: {
        id: `li:${sourceId}`,
        source: 'linkedin',
        sourceId,
        url: `https://www.linkedin.com/jobs/view/${sourceId}/`,
        title,
        company: firstLine(companyEl),
        companyLogo: ($('img[src*="company-logo"], img[alt*="logo" i]', top) || $('img', top))?.src || null,
        location,
        workplace: workplaceIn(pills) || workplaceIn(topText.split('\n').slice(0, 8).join(' ')),
        employmentType: employmentIn(pills) || employmentIn(topText),
        salary,
        postedAt: LI.relToIso(primary || topText),
        reposted: /\breposted\b/i.test(primary || topText),
        applicants: applicantsIn(primary || topText),
        easyApply: applyBtn ? /easy apply/i.test(`${applyBtn.innerText} ${applyBtn.getAttribute('aria-label') || ''}`) : null,
        description,
        detail: true,
      },
      appliedAt: appliedM ? LI.relToIso(appliedM[1]) || JT.now() : null,
    };
  };

  LI.applyButton = (root) => {
    if (!root) {
      if (lastDetail?.applyBtn?.isConnected) return lastDetail.applyBtn;
      return LI.readDetail()?.applyBtn || null;
    }
    const known = first(root, ['.jobs-apply-button--top-card button', '.jobs-apply-button--top-card a', 'button.jobs-apply-button', 'a.jobs-apply-button', '.jobs-s-apply button']);
    if (known) return known;
    return $$('button, a', root).find((b) => !isOurs(b) && /^(easy apply|apply)$/i.test(T.clean(b.innerText)) ) || null;
  };

  // ---------- overlay placement ----------
  const sig = (job) => job ? [job.status, job.appliedAt, job.score?.total, job.externalClickAt, job.notes?.length, (job.score?.dup?.similar || []).length, (job.score?.dup?.company || []).length].join('|') : 'none';

  function placeBadge(card, job, locationText) {
    const s = sig(job);
    let host = $(':scope [data-jt="badge"]', card);
    if (host && host.dataset.sig === s) return;
    const el = JT.ui?.cardBadge?.(job, job?.score);
    if (!el) return;
    el.setAttribute('data-jt', 'badge');
    el.dataset.sig = s;
    if (host) host.replaceWith(el);
    else if (locationText) {
      const loc = $$('p, span, div', card).find((e) => !isOurs(e) && e.children.length === 0 && T.clean(e.textContent) === locationText);
      const line = loc?.closest('p') || loc;
      if (line?.parentElement) line.after(el);
      else (card.firstElementChild || card).appendChild(el);
    } else {
      const anchor = first(card, ['.artdeco-entity-lockup__content', '.job-card-container__content', '.job-card-list__entity-lockup']) || card.firstElementChild || card;
      anchor.appendChild(el);
    }
  }

  let lastDetail = null; // { job, ... }
  const fingerprints = new Map(); // job id → last detail data written

  // Keep exactly one of a kind on the page; return the survivor (or null).
  const onlyOne = (kind) => {
    const all = $$(`[data-jt="${kind}"]`);
    all.slice(1).forEach((e) => e.remove());
    return all[0] || null;
  };

  function placeDetail(info, job) {
    const { top, panelAnchor, guardAnchor } = info;
    const s = `${job.id}|${sig(job)}`;
    // Score panel directly above "About the job". Never anywhere else: no anchor, no panel.
    let panel = onlyOne('panel');
    if (panel && (panel.dataset.sig !== s || !panelAnchor || panel.nextElementSibling !== panelAnchor)) { panel.remove(); panel = null; }
    if (!panel && panelAnchor?.parentElement) {
      const el = JT.ui?.detailPanel?.(job, job.score, actions(job));
      if (el) {
        el.setAttribute('data-jt', 'panel');
        el.dataset.sig = s;
        panelAnchor.parentElement.insertBefore(el, panelAnchor);
      }
    }
    // Apply guard directly above the Apply row (or at the end of the top card when there's no button).
    let guard = onlyOne('guard');
    const gEl = JT.ui?.applyGuard?.(job, job.score, actions(job));
    if (!gEl) { guard?.remove(); return; }
    if (guard && guard.dataset.sig === s && guard.isConnected) return;
    guard?.remove();
    gEl.setAttribute('data-jt', 'guard');
    gEl.dataset.sig = s;
    if (guardAnchor?.parentElement) guardAnchor.parentElement.insertBefore(gEl, guardAnchor);
    else if (top) top.appendChild(gEl);
  }

  const actions = (job) => ({
    setStatus: async (status) => { await ST.setStatus(job.id, status, '', null); if (status !== 'new') await ST.update(job.id, { externalClickAt: null }); schedule(0); },
    saveNote: async (text) => { await ST.update(job.id, { notes: text }); },
    openDashboard: () => chrome.runtime.sendMessage({ type: 'jt:openDashboard', id: job.id }),
    rescan: () => schedule(0),
    dismissExternal: async () => { await ST.update(job.id, { externalClickAt: null }); schedule(0); },
  });

  // ---------- applying ----------
  async function markApplied(id, via, note) {
    const job = await ST.get(id);
    if (!job) return;
    if (!JT.APPLIED_STATES.has(job.status)) await ST.setStatus(id, 'applied', note || '');
    await ST.update(id, { appliedVia: job.appliedVia || via, externalClickAt: null });
    schedule(0);
  }

  // Clicks on Apply: when you've already applied to this or a near-identical role, hold the click
  // and ask first (dialog defaults to "Don't apply"). "Apply anyway" replays the click.
  let bypass = false;
  const isStop = (job) => {
    if (!job) return false;
    if (JT.kit?.priorApps) return JT.kit.priorApps(job, job.score).level === 'stop';
    const dup = job.score?.dup;
    return !!(dup && (dup.sameRole || dup.similar.length));
  };
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof Element) || isOurs(t)) return;
    const id = LI.currentJobId();
    const btn = t.closest('button, a');
    if (!btn || !id) return;
    const label = `${T.clean(btn.innerText)} ${btn.getAttribute('aria-label') || ''}`;

    // Easy Apply final step.
    if (/submit application/i.test(label) && inEasyApply(btn)) {
      setTimeout(() => markApplied(`li:${id}`, 'easy-apply', 'Submitted with Easy Apply'), 1500);
      return;
    }
    if (!/\bapply\b/i.test(label) || /applied|application/i.test(label)) return;
    const apply = LI.applyButton();
    if (!apply || !(apply === btn || apply.contains(btn) || btn.contains(apply))) return;
    const job = lastDetail?.job?.id === `li:${id}` ? lastDetail.job : null; // must decide synchronously to block the click
    if (bypass) bypass = false;
    else if (isStop(job)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const ask = JT.ui?.applyConfirm ? JT.ui.applyConfirm(job, job.score) : Promise.resolve(false);
      ask.then((go) => { if (go) { bypass = true; btn.click(); } });
      return;
    }
    if (!/easy apply/i.test(label) && job) {
      // External apply opens the company site. Ask when you come back.
      ST.update(job.id, { externalClickAt: JT.now() });
      chrome.storage.local.set({ lastExternal: { id: job.id, title: job.title, company: job.company, at: JT.now() } });
    }
  }, true);

  // Easy Apply success dialog ("Your application was sent to ...").
  function checkSentDialog() {
    const d = $$('[role="dialog"], .artdeco-modal').find((m) => /application (was )?sent|your application was sent/i.test(m.innerText || ''));
    if (d && !d.dataset.jtSeen) {
      d.dataset.jtSeen = '1';
      const id = LI.currentJobId();
      if (id) markApplied(`li:${id}`, 'easy-apply', 'Submitted with Easy Apply');
    }
  }

  // ---------- "My jobs → Applied" import ----------
  const isAppliedList = () => /\/my-items\/saved-jobs/.test(location.pathname) && /cardType=APPLIED/i.test(location.search) || /\/jobs-tracker/.test(location.pathname) && /applied/i.test(location.search + document.title);
  const importState = { found: 0, imported: 0, running: false };

  LI.readAppliedList = () => {
    const rows = [];
    const seen = new Set();
    for (const a of $$('a[href*="/jobs/view/"]')) {
      if (isOurs(a)) continue;
      const sourceId = LI.idFromHref(a.href);
      if (!sourceId || seen.has(sourceId)) continue;
      const item = a.closest('li') || a.closest('[data-chameleon-result-urn], .entity-result, div');
      if (!item) continue;
      seen.add(sourceId);
      const lines = linesOf(item);
      const title = firstLine(a) || lines[0];
      const ti = lines.indexOf(title);
      const company = lines[ti + 1] || '';
      const location = lines[ti + 2] || '';
      const appliedLine = lines.find((l) => /^Applied\b/i.test(l)) || '';
      const viewed = lines.some((l) => /application viewed|resume downloaded|cv downloaded/i.test(l));
      const closed = lines.some((l) => /no longer accepting/i.test(l));
      rows.push({
        id: `li:${sourceId}`,
        source: 'linkedin',
        sourceId,
        url: `https://www.linkedin.com/jobs/view/${sourceId}/`,
        title,
        company,
        location: location.replace(/\s*\((remote|hybrid|on-site)\)\s*/i, '').trim(),
        workplace: workplaceIn(location),
        status: 'applied',
        appliedAt: LI.relToIso(appliedLine) || null,
        appliedVia: 'import',
        note: [viewed && 'Employer viewed the application', closed && 'No longer accepting applications'].filter(Boolean).join('. '),
      });
    }
    return rows;
  };

  async function importVisible() {
    const rows = LI.readAppliedList();
    importState.found = Math.max(importState.found, rows.length);
    const existing = await ST.getMany(rows.map((r) => r.id));
    const fresh = rows.filter((r) => !existing[r.id] || !JT.APPLIED_STATES.has(existing[r.id].status) || !existing[r.id].appliedAt);
    if (fresh.length) await ST.upsertMany(fresh, { fillOnly: true });
    importState.imported += fresh.length;
    return fresh.length;
  }

  async function importAll() {
    importState.running = true;
    renderImportBar();
    for (let page = 0; page < 40 && importState.running; page++) {
      await importVisible();
      renderImportBar();
      const next = $('button[aria-label="Next"]:not([disabled]), .artdeco-pagination__button--next:not([disabled])') ||
        $$('button').find((b) => /^(show more results|see more jobs|load more)$/i.test(T.clean(b.innerText)) && !b.disabled);
      if (!next) break;
      const before = LI.readAppliedList().map((r) => r.id).join();
      next.click();
      for (let i = 0; i < 20; i++) { // wait up to ~8s for the list to change
        await new Promise((r) => setTimeout(r, 400));
        if (LI.readAppliedList().map((r) => r.id).join() !== before) break;
      }
      await new Promise((r) => setTimeout(r, 1200 + Math.random() * 1200)); // gentle pacing
    }
    importState.running = false;
    renderImportBar();
  }

  function renderImportBar() {
    if (!isAppliedList()) { $('[data-jt="import"]')?.remove(); return; }
    if (!JT.ui?.importBar) return;
    const old = $('[data-jt="import"]');
    const st = { ...importState, found: Math.max(importState.found, LI.readAppliedList().length) };
    if (old?.update) return old.update(st);
    const el = JT.ui.importBar(st, {
      start: () => importAll(),
      stop: () => { importState.running = false; renderImportBar(); },
    });
    if (!el) return;
    el.setAttribute('data-jt', 'import');
    if (old) old.replaceWith(el);
    else {
      const anchor = $('main') || document.body;
      anchor.prepend(el);
    }
  }

  // ---------- scan loop ----------
  let scanning = false;
  let timer = null;
  const schedule = (ms = 500) => { clearTimeout(timer); timer = setTimeout(scan, ms); };

  async function scan() {
    if (scanning) return schedule(300);
    if (!/^\/(jobs|my-items|jobs-tracker)/.test(location.pathname)) return;
    scanning = true;
    try {
      checkSentDialog();
      if (isAppliedList()) {
        renderImportBar();
        return;
      }
      $('[data-jt="import"]')?.remove();

      // Detail first, so a job opened from a card gets its full data before the card badge reads it.
      const info = LI.readDetail();
      if (info) {
        const partial = { ...info.job };
        const known = await ST.get(partial.id);
        if (info.appliedAt) {
          if (!known || !JT.APPLIED_STATES.has(known.status)) {
            partial.status = 'applied';
            partial.appliedVia = known?.appliedVia || (known?.externalClickAt ? 'external' : 'linkedin');
            partial.note = 'Seen as applied on LinkedIn';
            partial.externalClickAt = null;
          }
          // LinkedIn's "Applied 2 weeks ago" beats a missing or later guess.
          if (!known?.appliedAt || Date.parse(info.appliedAt) < Date.parse(known.appliedAt) - JT.DAY) partial.appliedAt = info.appliedAt;
        }
        const fp = JSON.stringify([partial.title, partial.company, partial.location, partial.workplace, partial.salary?.text, partial.applicants, partial.description.length, partial.status, partial.appliedAt, partial.reposted]);
        let job = known;
        if (!known || !known.detail || fingerprints.get(partial.id) !== fp) {
          job = await ST.upsert(partial);
          fingerprints.set(partial.id, fp);
        }
        lastDetail = { ...info, job };
        placeDetail(info, job);
      } else {
        lastDetail = null;
        onlyOne('panel')?.remove();
        onlyOne('guard')?.remove();
      }

      const cards = LI.cards().map(LI.readCard).filter(Boolean);
      if (cards.length) {
        const ids = cards.map((c) => c.job.id);
        const known = await ST.getMany(ids);
        // Store new cards, and cards that now show "Applied". Others are left alone.
        const writes = cards.filter((c) => !known[c.job.id] || (c.job.status === 'applied' && !JT.APPLIED_STATES.has(known[c.job.id].status))).map((c) => c.job);
        const written = writes.length ? await ST.upsertMany(writes, { fillOnly: true }) : [];
        const byId = { ...known };
        for (const j of written) byId[j.id] = j;
        for (const c of cards) placeBadge(c.card, byId[c.job.id], c.locationText);
      }
    } catch (e) {
      if (!/Extension context invalidated/.test(String(e))) console.warn('[jobs] scan failed', e);
    } finally {
      scanning = false;
    }
  }

  // Re-scan on DOM changes (debounced, ignoring our own elements) and on SPA navigation.
  let lastUrl = location.href;
  new MutationObserver((muts) => {
    const oursOnly = (m) => isOurs(m.target) || [...m.addedNodes, ...m.removedNodes].every((n) => n.nodeType === 1 && n.hasAttribute?.('data-jt'));
    if (muts.every(oursOnly)) return;
    if (location.href !== lastUrl) { lastUrl = location.href; return schedule(250); }
    schedule(700);
  }).observe(document.documentElement, { childList: true, subtree: true });
  setInterval(() => { if (location.href !== lastUrl) { lastUrl = location.href; schedule(250); } }, 600);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(200); });
  ST.onChange(() => schedule(400));
  schedule(300);

  // Popup asks which job is open.
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg?.type === 'jt:current') {
      const id = LI.currentJobId();
      if (!id) { reply({ job: null }); return; }
      ST.get(`li:${id}`).then((job) => reply({ job })).catch(() => reply({ job: null }));
      return true;
    }
    if (msg?.type === 'jt:rescan') { schedule(0); reply({ ok: true }); }
  });

  // Diagnostics: JT.li.debug() in the console on any LinkedIn jobs page.
  LI.debug = () => {
    const d = LI.readDetail();
    const cards = LI.cards().map(LI.readCard).filter(Boolean).map((c) => c.job);
    const out = { url: location.href, jobId: LI.currentJobId(), detail: d && { ...d.job, description: `${d.job.description.length} chars`, appliedAt: d.appliedAt, applyButton: !!d.applyBtn }, cards: cards.length, sampleCards: cards.slice(0, 3), appliedList: isAppliedList() ? LI.readAppliedList().length : null };
    console.log('[jobs] debug', out);
    return out;
  };
})();
