// Storage. One key per job ("job:<id>") so tabs writing at the same time don't clobber
// each other, plus "profile" and "experience" (the Easy Apply preset). Falls back to localStorage outside the extension (previews).
(function (g) {
  const JT = g.JT;
  const T = JT.text;
  const ST = (JT.store = {});

  const PREFIX = 'job:';
  const MAX_DESC = 15000;
  const hasChrome = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;

  // ---- backend -----------------------------------------------------------
  const listeners = new Set();
  const emit = (keys) => listeners.forEach((cb) => { try { cb(keys); } catch (e) { console.error(e); } });

  const backend = hasChrome
    ? {
        get: (keys) => chrome.storage.local.get(keys),
        set: (obj) => chrome.storage.local.set(obj),
        remove: (keys) => chrome.storage.local.remove(keys),
      }
    : {
        async get(keys) {
          const out = {};
          const want = keys == null ? null : [].concat(keys);
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (!k.startsWith('jt.')) continue;
            const key = k.slice(3);
            if (!want || want.includes(key)) out[key] = JSON.parse(localStorage.getItem(k));
          }
          return out;
        },
        async set(obj) {
          for (const [k, v] of Object.entries(obj)) localStorage.setItem(`jt.${k}`, JSON.stringify(v));
          emit(Object.keys(obj));
        },
        async remove(keys) {
          for (const k of [].concat(keys)) localStorage.removeItem(`jt.${k}`);
          emit([].concat(keys));
        },
      };

  if (hasChrome) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local') emit(Object.keys(changes));
    });
  } else if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => e.key && e.key.startsWith('jt.') && emit([e.key.slice(3)]));
  }

  ST.onChange = (cb) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  };

  // ---- preview seeding ---------------------------------------------------
  let ready = Promise.resolve();
  const scriptSrc = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : null;
  if (!hasChrome && typeof window !== 'undefined') {
    ready = (async () => {
      const reset = /[?&]reset=1\b/.test(location.search);
      const existing = await backend.get(null);
      if (!reset && Object.keys(existing).some((k) => k.startsWith(PREFIX))) return;
      for (const k of Object.keys(existing)) localStorage.removeItem(`jt.${k}`);
      const url = new URL('../dev/sample-jobs.json', scriptSrc || new URL('/lib/store.js', location.href));
      try {
        const rows = await (await fetch(url)).json();
        // The made-up sample profile, so the preview shows scores as a set-up user sees them.
        const sample = await (await fetch(new URL('sample-profile.json', url))).json().catch(() => null);
        if (sample) await backend.set({ profile: sample });
        const profile = JT.mergeProfile(sample);
        const obj = {};
        for (const r of rows) obj[PREFIX + r.id] = normalise(r, null);
        const all = Object.fromEntries(Object.values(obj).map((j) => [j.id, j]));
        for (const j of Object.values(obj)) j.score = baseScore(j, profile, all);
        await backend.set(obj);
      } catch (e) {
        console.warn('Sample data not loaded', e);
      }
    })();
  }

  // ---- helpers -------------------------------------------------------------
  let profileCache = null;

  ST.getProfile = async () => {
    await ready;
    if (profileCache) return profileCache;
    const { profile } = await backend.get('profile');
    profileCache = JT.mergeProfile(profile);
    return profileCache;
  };
  ST.onChange((keys) => { if (keys.includes('profile')) profileCache = null; });

  // Easy Apply experience preset: { savedAt, entries: [{ title, company, dates, city, description }] }.
  // Filled from an Easy Apply form ("Save as preset") or a backup file, used by content/easyapply.js.
  const cleanEntry = (e) => ({
    title: T.clean(e.title || ''),
    company: T.clean(e.company || ''),
    dates: T.clean(e.dates || ''),
    city: T.clean(e.city || ''),
    description: String(e.description || '').replace(/\r\n?/g, '\n').trim().slice(0, 2000),
  });
  ST.getExperience = async () => {
    await ready;
    const { experience } = await backend.get('experience');
    return experience && Array.isArray(experience.entries) && experience.entries.length ? experience : null;
  };
  ST.saveExperience = async (entries) => {
    const rows = (entries || []).map(cleanEntry).filter((e) => e.title && e.company);
    if (!rows.length) {
      await backend.remove(['experience']);
      return null;
    }
    const experience = { savedAt: JT.now(), entries: rows };
    await backend.set({ experience });
    return experience;
  };

  const baseScore = (job, profile, all) => {
    const s = JT.score.compute(job, profile, all);
    delete s.dup; // dup info changes whenever other jobs change, so it's attached on read
    return s;
  };

  const withDup = (job, all) => (job ? { ...job, score: { ...job.score, dup: JT.score.dupInfo(job, all) } } : null);

  function normalise(p, existing) {
    const now = JT.now();
    const job = { ...(existing || {}) };
    for (const [k, v] of Object.entries(p)) {
      if (v === undefined) continue;
      if (v === null && job[k] != null && k !== 'followUpAt') continue; // a scrape that missed a field doesn't wipe it
      if (v === '' && job[k]) continue;
      job[k] = v;
    }
    job.source = job.source || 'manual';
    job.id = job.id || `${job.source}:${job.sourceId || Math.random().toString(36).slice(2, 10)}`;
    job.title = T.clean(job.title);
    job.company = T.clean(job.company);
    job.companyKey = T.companyKey(job.company);
    if (job.description && job.description.length > MAX_DESC) job.description = job.description.slice(0, MAX_DESC);
    job.status = job.status || 'new';
    job.history = job.history || [];
    if (job.appliedAt && !JT.APPLIED_STATES.has(job.status)) job.status = 'applied';
    if (JT.APPLIED_STATES.has(job.status) && !job.history.length) job.history.push({ at: job.appliedAt || now, status: 'applied', note: '' });
    job.notes = job.notes || '';
    job.firstSeenAt = job.firstSeenAt || now;
    job.lastSeenAt = now;
    job.updatedAt = now;
    return job;
  }

  // ---- API -------------------------------------------------------------------
  // Read cache: cleared on every write here and on every change from other tabs.
  let cache = null;
  ST.onChange((keys) => { if (keys.some((k) => k.startsWith(PREFIX))) cache = null; });
  for (const fn of ['set', 'remove']) {
    const orig = backend[fn];
    backend[fn] = async (arg) => { cache = null; try { return await orig(arg); } finally { cache = null; } };
  }

  ST.getAll = async () => {
    await ready;
    if (!cache) {
      const raw = await backend.get(null);
      const all = {};
      for (const [k, v] of Object.entries(raw)) if (k.startsWith(PREFIX) && v) all[v.id] = v;
      cache = all;
    }
    return { ...cache };
  };

  ST.get = async (id) => {
    const all = await ST.getAll();
    return withDup(all[id] || null, all);
  };

  // Cheaper lookup used by content scripts on every job they see.
  ST.getMany = async (ids) => {
    const all = await ST.getAll();
    return Object.fromEntries(ids.map((id) => [id, withDup(all[id] || null, all)]));
  };

  ST.list = async ({ sort = 'score', status } = {}) => {
    const all = await ST.getAll();
    let rows = Object.values(all).map((j) => withDup(j, all));
    if (status && status.length) rows = rows.filter((j) => status.includes(j.status));
    const by = {
      score: (a, b) => (b.score?.total ?? 0) - (a.score?.total ?? 0),
      pay: (a, b) => (b.score?.pay?.annualMax ?? 0) - (a.score?.pay?.annualMax ?? 0),
      recent: (a, b) => String(b.lastSeenAt).localeCompare(String(a.lastSeenAt)),
      applied: (a, b) => String(b.appliedAt || '').localeCompare(String(a.appliedAt || '')),
    }[sort];
    return by ? rows.sort(by) : rows;
  };

  ST.upsert = async (partial) => {
    const all = await ST.getAll();
    const id = partial.id || (partial.source && partial.sourceId ? `${partial.source}:${partial.sourceId}` : null);
    const existing = id ? all[id] : null;
    const prevStatus = existing?.status;
    const job = normalise({ ...partial, id: id || undefined }, existing);
    if (partial.status && partial.status !== prevStatus && existing) {
      job.history.push({ at: JT.now(), status: partial.status, note: partial.note || '' });
    }
    delete job.note;
    all[job.id] = job;
    job.score = baseScore(job, await ST.getProfile(), all);
    await backend.set({ [PREFIX + job.id]: job });
    return withDup(job, all);
  };

  // Many jobs in one read and one write (search result pages, imports).
  // fillOnly: keep fields that already have a value (cards carry less than the detail view).
  ST.upsertMany = async (partials, { fillOnly = false } = {}) => {
    if (!partials.length) return [];
    const all = await ST.getAll();
    const profile = await ST.getProfile();
    const touched = [];
    for (const partial of partials) {
      const id = partial.id || `${partial.source}:${partial.sourceId}`;
      const existing = all[id];
      let p = { ...partial, id };
      if (fillOnly && existing) {
        p = Object.fromEntries(Object.entries(p).filter(([k, v]) => existing[k] == null || existing[k] === '' || k === 'id'));
        if (partial.status && !JT.APPLIED_STATES.has(existing.status) && JT.APPLIED_STATES.has(partial.status)) p.status = partial.status;
      }
      const prevStatus = existing?.status;
      const job = normalise(p, existing);
      if (p.status && existing && p.status !== prevStatus) job.history.push({ at: JT.now(), status: p.status, note: partial.note || '' });
      delete job.note;
      all[id] = job;
      touched.push(job);
    }
    const obj = {};
    for (const job of touched) {
      job.score = baseScore(job, profile, all);
      obj[PREFIX + job.id] = job;
    }
    await backend.set(obj);
    return touched.map((j) => withDup(j, all));
  };

  ST.setStatus = async (id, status, note = '', at = null) => {
    const all = await ST.getAll();
    const job = all[id];
    if (!job) throw new Error(`No job ${id}`);
    const now = at || JT.now();
    const profile = await ST.getProfile();
    if (job.status !== status || note) job.history.push({ at: now, status, note });
    job.status = status;
    if (JT.APPLIED_STATES.has(status) && !job.appliedAt) job.appliedAt = now;
    if (status === 'applied' && !job.followUpAt) job.followUpAt = new Date(Date.parse(now) + profile.followUpDays * JT.DAY).toISOString();
    if (JT.statusById[status]?.group === 'closed' || status === 'offer') job.followUpAt = null;
    if (status === 'new' || status === 'saved') { job.appliedAt = null; job.appliedVia = null; job.followUpAt = null; }
    job.updatedAt = JT.now();
    job.score = baseScore(job, profile, all);
    await backend.set({ [PREFIX + id]: job });
    return withDup(job, all);
  };

  ST.update = async (id, patch) => {
    const all = await ST.getAll();
    const job = all[id];
    if (!job) throw new Error(`No job ${id}`);
    Object.assign(job, patch, { updatedAt: JT.now() });
    if ('company' in patch) job.companyKey = T.companyKey(job.company);
    job.score = baseScore(job, await ST.getProfile(), all);
    await backend.set({ [PREFIX + id]: job });
    return withDup(job, all);
  };

  ST.remove = async (id) => backend.remove(PREFIX + id);

  ST.saveProfile = async (profile) => {
    await backend.set({ profile });
    profileCache = JT.mergeProfile(profile);
    await ST.rescoreAll();
  };

  ST.rescoreAll = async () => {
    const all = await ST.getAll();
    const profile = await ST.getProfile();
    const obj = {};
    for (const j of Object.values(all)) {
      j.score = baseScore(j, profile, all);
      obj[PREFIX + j.id] = j;
    }
    if (Object.keys(obj).length) await backend.set(obj);
  };

  ST.stats = async () => {
    const all = Object.values(await ST.getAll());
    const byStatus = Object.fromEntries(JT.STATUS.map((s) => [s.id, 0]));
    for (const j of all) byStatus[j.status] = (byStatus[j.status] || 0) + 1;
    const applied = all.filter(JT.isApplied);
    const monday = (d) => {
      const x = new Date(d);
      x.setHours(0, 0, 0, 0);
      x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
      return x;
    };
    const thisMonday = monday(Date.now());
    const perWeek = [];
    for (let i = 7; i >= 0; i--) {
      const start = new Date(thisMonday.getTime() - i * 7 * JT.DAY);
      const end = start.getTime() + 7 * JT.DAY;
      perWeek.push({ weekStart: start.toISOString(), applied: applied.filter((j) => { const t = Date.parse(j.appliedAt); return t >= start.getTime() && t < end; }).length });
    }
    // Response rate covers the current search only (last 90 days), so old imported
    // applications don't drag it down. Responded = got past "applied".
    const recent = applied.filter((j) => j.appliedAt && Date.now() - Date.parse(j.appliedAt) < 90 * JT.DAY);
    const responded = recent.filter((j) => ['screening', 'interview', 'offer', 'rejected'].includes(j.status) || j.history.some((h) => ['screening', 'interview', 'offer'].includes(h.status)));
    const now = Date.now();
    return {
      total: all.length,
      applied: applied.length,
      thisWeek: perWeek[perWeek.length - 1].applied,
      recentApplied: recent.length,
      responseRate: recent.length ? responded.length / recent.length : 0,
      followUpsDue: all.filter((j) => j.followUpAt && Date.parse(j.followUpAt) <= now && JT.statusById[j.status]?.group === 'active').length,
      byStatus,
      perWeek,
    };
  };

  ST.exportData = async () => ({
    app: 'job-tracker',
    version: JT.version,
    exportedAt: JT.now(),
    profile: (await backend.get('profile')).profile || null,
    experience: (await ST.getExperience()) || undefined,
    jobs: Object.values(await ST.getAll()),
  });

  ST.importData = async (data, { merge = true } = {}) => {
    const rows = Array.isArray(data) ? data : data.jobs || [];
    const all = merge ? await ST.getAll() : {};
    if (!merge) {
      const raw = await backend.get(null);
      await backend.remove(Object.keys(raw).filter((k) => k.startsWith(PREFIX)));
    }
    if (data.profile) {
      await backend.set({ profile: data.profile });
      profileCache = null;
    }
    if (data.experience && Array.isArray(data.experience.entries)) await ST.saveExperience(data.experience.entries);
    const profile = await ST.getProfile();
    const obj = {};
    for (const r of rows) {
      const existing = all[r.id];
      // Keep whichever copy was updated last.
      if (existing && Date.parse(existing.updatedAt) > Date.parse(r.updatedAt || 0)) continue;
      const j = normalise(r, null);
      j.updatedAt = r.updatedAt || j.updatedAt;
      all[j.id] = j;
      obj[PREFIX + j.id] = j;
    }
    for (const j of Object.values(obj)) j.score = baseScore(j, profile, all);
    if (Object.keys(obj).length) await backend.set(obj);
    return Object.keys(obj).length;
  };

  ST.toCSV = async () => {
    const rows = await ST.list({ sort: 'score' });
    const cols = ['title', 'company', 'status', 'score', 'pay', 'workplace', 'location', 'appliedAt', 'appliedVia', 'url', 'notes'];
    // Quote everything, and stop spreadsheet apps treating text from postings as formulas.
    const esc = (v) => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return `"${t.replace(/"/g, '""')}"`; };
    const line = (j) => [
      j.title, j.company, JT.statusById[j.status]?.label, j.score?.total, j.score?.parts?.pay?.label,
      j.score?.workplace || j.workplace, j.location, j.appliedAt ? j.appliedAt.slice(0, 10) : '', j.appliedVia, j.url, j.notes,
    ].map(esc).join(',');
    return [cols.join(','), ...rows.map(line)].join('\n');
  };
})(globalThis);
