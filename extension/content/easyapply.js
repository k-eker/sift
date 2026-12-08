// Easy Apply experience preset. LinkedIn pre-fills the Work experience page of Easy Apply from the
// profile and from older uploads, so it can show short or outdated descriptions and undated duplicates,
// and edits made in the form only apply to that one application. This adds a bar to that page:
//   Save as preset    reads the entries as they are now and keeps them (chrome.storage "experience")
//   Fill from preset  for each entry with the same title + company, rewrites the description (and city)
//                     from the preset, and removes undated entries and repeats of an entry already shown.
// Entries the preset doesn't know are left alone. Nothing is ever submitted.
(function () {
  const JT = globalThis.JT;
  if (!JT || !JT.store || !JT.ui || !JT.ui.presetBar) return;
  const ST = JT.store;

  const $$ = (sel, root = document) => { try { return [...root.querySelectorAll(sel)]; } catch { return []; } };
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const norm = (s) => clean(s).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9+#]+/g, ' ').trim();
  const keyOf = (e) => `${norm(e.title)}|${norm(e.company)}`;
  const sameText = (a, b) => String(a || '').replace(/\s+/g, ' ').trim() === String(b || '').replace(/\s+/g, ' ').trim();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const isOurs = (el) => !!el?.closest?.('[data-jt]');
  const label = (b) => clean(b.innerText || b.textContent);
  async function waitFor(fn, ms = 5000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(100);
    }
    return null;
  }

  // ---- reading the form ----------------------------------------------------------------
  const EDIT_SEL = 'button[aria-label^="Edit, Work Experience" i], button[aria-label^="Edit work experience" i]';
  const addButton = (root = document) => $$('button', root).find((b) => !isOurs(b) && /^add work experience$/i.test(label(b)));

  // The Easy Apply modal while it shows the Work experience page (it has no role="dialog" on the newer layout).
  function experienceRoot() {
    const add = addButton();
    if (!add) return null;
    let m = add;
    while (m.parentElement && !$$('h1,h2,h3', m).some((x) => /^apply to\b/i.test(clean(x.textContent)))) m = m.parentElement;
    return m.parentElement ? m : null;
  }

  // The card around one Edit button: climb until the block holds the "Company" label.
  function cardOf(btn) {
    let c = btn;
    while (c.parentElement && !/\bCompany\b/.test(c.innerText || '')) c = c.parentElement;
    return c;
  }
  const editButtons = (root) => $$(EDIT_SEL, root).filter((b) => !isOurs(b));

  const LABELS = { 'your title': 'title', title: 'title', company: 'company', 'dates of employment': 'dates', city: 'city', location: 'city', description: 'description' };
  function parseCard(card) {
    const out = { title: '', company: '', dates: '', city: '', description: '' };
    let field = null;
    const desc = [];
    for (const raw of String(card.innerText || '').split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      const k = field === 'description' ? null : LABELS[line.toLowerCase()];
      if (k) { field = k; continue; }
      if (field === 'description') desc.push(line);
      else if (field) out[field] = clean(`${out[field]} ${line}`);
    }
    out.dates = out.dates.replace(/\s*\/\s*/g, '/').replace(/\s*[-–]\s*/g, ' - ');
    if (/^n\/a$/i.test(out.city)) out.city = '';
    out.description = desc.join('\n');
    return out;
  }
  const undated = (e) => !e.dates || /^n\/a$/i.test(e.dates);
  const readEntries = (root) => editButtons(root).map((b) => parseCard(cardOf(b)));

  // ---- writing the form ----------------------------------------------------------------
  // execCommand keeps the page's own input handling (and its character counters) in step.
  function setText(el, value) {
    el.focus();
    if (el.select) el.select();
    const typed = document.execCommand && document.execCommand('insertText', false, value);
    if (!typed || el.value !== value) {
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    el.dispatchEvent(new Event('blur', { bubbles: true }));
    return el.value === value;
  }
  const openForm = (root) => $$('textarea', root).find((t) => !isOurs(t)) || null;
  const fieldByLabel = (root, re) => $$('input', root).find((i) => {
    if (isOurs(i) || !i.id) return false;
    const l = document.querySelector(`label[for="${CSS.escape(i.id)}"]`);
    return l && re.test(clean(l.textContent));
  });

  async function editEntry(btn, entry) {
    const root = experienceRoot();
    btn.click();
    const ta = await waitFor(() => openForm(experienceRoot()));
    if (!ta) throw new Error('the edit form did not open');
    const form = experienceRoot() || root;
    if (!setText(ta, entry.description)) throw new Error('the description did not take');
    if (entry.city) {
      const city = fieldByLabel(form, /^city\b/i);
      if (city && clean(city.value) !== entry.city) setText(city, entry.city);
    }
    const save = $$('button', form).find((b) => !isOurs(b) && label(b) === 'Save');
    if (!save) throw new Error('no Save button');
    save.click();
    if (!(await waitFor(() => !openForm(experienceRoot())))) throw new Error('the entry did not save (check it for an error)');
    await sleep(300);
  }

  async function removeEntry(btn) {
    const before = editButtons(experienceRoot()).length;
    btn.click();
    if (!(await waitFor(() => openForm(experienceRoot())))) throw new Error('the edit form did not open');
    const del = await waitFor(() => $$('button', experienceRoot() || document).find((b) => !isOurs(b) && /^delete experience$/i.test(label(b))));
    if (!del) throw new Error('no Delete experience button');
    del.click();
    // LinkedIn asks "Remove from your application?" (it doesn't touch the profile).
    const confirm = await waitFor(() => $$('button').find((b) => !isOurs(b) && /^remove$/i.test(label(b)) && b.offsetParent !== null));
    if (!confirm) throw new Error('no Remove confirmation');
    confirm.click();
    if (!(await waitFor(() => editButtons(experienceRoot() || document).length < before))) throw new Error('the entry was not removed');
    await sleep(300);
  }

  // ---- fill ------------------------------------------------------------------------------
  async function fill(preset) {
    const byKey = new Map(preset.entries.map((e) => [keyOf(e), e]));
    const seen = new Set();
    const res = { updated: 0, same: 0, removed: 0, kept: [], missing: [] };
    let i = 0;
    for (let guard = 0; guard < 40; guard++) {
      const root = experienceRoot();
      if (!root) throw new Error('the Work experience page closed');
      if (openForm(root)) throw new Error('an entry is open for editing. Save or close it first');
      const btns = editButtons(root);
      if (i >= btns.length) break;
      const cur = parseCard(cardOf(btns[i]));
      const k = keyOf(cur);
      const want = byKey.get(k);
      if (seen.has(k) || (!want && undated(cur))) {
        await removeEntry(btns[i]);
        res.removed++;
        continue; // the list shifted up, same index again
      }
      if (want) {
        seen.add(k);
        if (sameText(cur.description, want.description) && (!want.city || clean(cur.city) === want.city)) res.same++;
        else { await editEntry(btns[i], want); res.updated++; }
      } else res.kept.push(cur.title);
      i++;
    }
    res.missing = preset.entries.filter((e) => !seen.has(keyOf(e))).map((e) => `${e.title} at ${e.company}`);
    return res;
  }

  const summary = (r) => {
    const bits = [];
    if (r.updated) bits.push(`${r.updated} updated`);
    if (r.removed) bits.push(`${r.removed} removed`);
    if (r.same) bits.push(`${r.same} already right`);
    let s = (bits.join(', ') || 'Nothing to change') + '.';
    if (r.kept.length) s += ` Not in your preset, left as is: ${r.kept.join(', ')}.`;
    if (r.missing.length) s += ` Missing here, add with “Add work experience”: ${r.missing.join(', ')}.`;
    return s + ' Check the page, then press Next.';
  };

  // ---- the bar ---------------------------------------------------------------------------
  let bar = null;
  let state = { count: 0, savedAt: null, busy: false, message: '' };
  const setState = (patch) => { state = { ...state, ...patch }; if (bar && bar.update) bar.update(state); };

  async function loadPreset() {
    const p = await ST.getExperience();
    setState({ count: p ? p.entries.length : 0, savedAt: p ? p.savedAt : null });
    return p;
  }

  const actions = {
    async fill() {
      const p = await loadPreset();
      if (!p) return;
      setState({ busy: true, message: 'Filling in your experience…' });
      try {
        setState({ busy: false, message: summary(await fill(p)) });
      } catch (e) {
        setState({ busy: false, message: `Stopped: ${e.message}.` });
      }
    },
    async save() {
      const root = experienceRoot();
      if (!root) return;
      if (openForm(root)) { setState({ message: 'An entry is open for editing. Save or close it first.' }); return; }
      const entries = readEntries(root).filter((e) => e.title && e.company);
      if (!entries.length) { setState({ message: 'No entries found on this page.' }); return; }
      const p = await ST.saveExperience(entries);
      setState({ count: p ? p.entries.length : 0, savedAt: p ? p.savedAt : null, message: `Saved ${entries.length} job${entries.length === 1 ? '' : 's'} as your preset.` });
    },
  };

  function place() {
    const root = experienceRoot();
    if (!root) {
      // Left the page: the next visit starts without the last message.
      if (bar) { bar = null; state = { ...state, busy: false, message: '' }; }
      return;
    }
    if (bar && bar.isConnected && root.contains(bar)) return;
    const btns = editButtons(root);
    const anchor = btns.length ? cardOf(btns[0]) : addButton(root);
    if (!anchor || !anchor.parentElement) return;
    bar = JT.ui.presetBar(state, actions);
    bar.setAttribute('data-jt', 'preset');
    anchor.before(bar);
    loadPreset();
  }

  let timer = null;
  new MutationObserver((muts) => {
    if (muts.every((m) => isOurs(m.target))) return;
    clearTimeout(timer);
    timer = setTimeout(place, 300);
  }).observe(document.documentElement, { childList: true, subtree: true });
  ST.onChange((keys) => { if (keys.includes('experience')) loadPreset(); });
  place();
})();
