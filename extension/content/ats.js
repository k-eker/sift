// Company application sites (Greenhouse, Lever, Ashby, Workable, Workday, ...).
// 1. Before applying: warns if you already applied to this company.
// 2. After submitting: spots the "thank you for applying" page and records the application,
//    linked to the LinkedIn job you clicked "Apply" on (if that was in the last 3 hours).
(function () {
  const JT = globalThis.JT;
  if (!JT || JT.ats) return;
  const T = JT.text;
  const ST = JT.store;
  const A = (JT.ats = {});

  const DONE_RE = /thank(s| you) for (applying|your application|your interest)|application (has been |was )?(submitted|received|sent|complete)|we('ve| have) (successfully )?received your application|your application (has been|was) (sent|submitted|received)|successfully applied|you('ve| have) applied/i;

  // Company from the URL path or subdomain: boards.greenhouse.io/<co>, jobs.lever.co/<co>, <co>.teamtailor.com ...
  A.companyFromUrl = (u = location) => {
    const host = u.hostname;
    const seg = u.pathname.split('/').filter(Boolean);
    if (/greenhouse\.io|lever\.co|ashbyhq\.com|apply\.workable\.com|smartrecruiters\.com/.test(host)) return seg[0] && seg[0] !== 'embed' ? seg[0] : null;
    const sub = host.split('.')[0];
    if (/myworkdayjobs|teamtailor|recruitee|bamboohr|pinpointhq|personio|breezy|icims|jobvite/.test(host)) return sub.replace(/^(careers?|jobs)-?/, '') || null;
    return null;
  };
  const pretty = (slug) => String(slug || '').replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  A.titleFromPage = () => {
    const h = document.querySelector('h1, .posting-headline h2, [data-automation-id="jobPostingHeader"], .app-title');
    const t = T.clean(h?.textContent) || T.clean(document.title.split(/[|–—-]/)[0]);
    return /thank|application|submitted/i.test(t) ? '' : t;
  };

  function toast(text, undo) {
    const host = document.createElement('div');
    host.setAttribute('data-jt', 'toast');
    const root = host.attachShadow({ mode: 'open' });
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = chrome.runtime.getURL('ui/tokens.css');
    const box = document.createElement('div');
    box.setAttribute('style', [
      'position:fixed', 'right:20px', 'bottom:20px', 'z-index:2147483647', 'max-width:360px',
      'font:500 14px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif',
      'background:var(--jt-surface,#fff)', 'color:var(--jt-text,#111)', 'border:1px solid var(--jt-border,#ddd)',
      'border-radius:12px', 'padding:12px 14px', 'box-shadow:0 8px 30px rgba(0,0,0,.18)', 'display:flex', 'gap:12px', 'align-items:center',
    ].join(';'));
    const span = document.createElement('span');
    span.textContent = text;
    box.append(span);
    if (undo) {
      const b = document.createElement('button');
      b.textContent = 'Undo';
      b.setAttribute('style', 'font:inherit;border:0;background:none;color:var(--jt-accent,#2563eb);cursor:pointer;padding:4px');
      b.onclick = () => { undo(); host.remove(); };
      box.append(b);
    }
    root.append(link, box);
    document.documentElement.append(host);
    setTimeout(() => host.remove(), 12000);
  }

  let warned = false;
  async function warnIfCompanyApplied() {
    if (warned) return;
    const slug = A.companyFromUrl();
    if (!slug) return;
    const key = T.companyKey(pretty(slug));
    const applied = Object.values(await ST.getAll()).filter((j) => j.companyKey === key && JT.isApplied(j));
    if (!applied.length) return;
    warned = true;
    const t = A.titleFromPage();
    const same = applied.find((j) => t && T.titleSimilarity(j.title, t) >= 0.75);
    toast(same
      ? `You applied for ${same.title} here${same.appliedAt ? ` on ${T.shortDate(same.appliedAt)}` : ''}.`
      : `You've applied to ${applied.length} role${applied.length > 1 ? 's' : ''} at ${applied[0].company} before: ${applied.slice(0, 2).map((j) => j.title).join(', ')}.`);
  }

  let logged = false;
  async function checkDone() {
    if (logged) return;
    const text = String(document.body?.innerText || '').slice(0, 6000);
    if (!DONE_RE.test(text)) return;
    logged = true;
    const { lastExternal } = await chrome.storage.local.get('lastExternal');
    const fresh = lastExternal && Date.now() - Date.parse(lastExternal.at) < 3 * 3600e3;
    if (fresh) {
      const prev = await ST.get(lastExternal.id);
      if (prev && !JT.APPLIED_STATES.has(prev.status)) {
        await ST.setStatus(prev.id, 'applied', `Confirmed on ${location.hostname}`);
        await ST.update(prev.id, { appliedVia: 'external', externalClickAt: null });
        chrome.storage.local.remove('lastExternal');
        toast(`Recorded: applied for ${prev.title} at ${prev.company}.`, async () => {
          await ST.setStatus(prev.id, prev.status || 'new', 'Undone');
        });
      }
      return;
    }
    const slug = A.companyFromUrl();
    const title = A.titleFromPage() || 'Role (title not found)';
    const job = await ST.upsert({
      source: location.hostname.replace(/^www\./, '').split('.').slice(-2, -1)[0] || 'manual',
      sourceId: `${slug || location.hostname}-${T.titleTokens(title).size ? [...T.titleTokens(title)].join('-') : Date.now()}`.slice(0, 80),
      url: location.href.split('?')[0],
      title,
      company: slug ? pretty(slug) : location.hostname,
      status: 'applied',
      appliedAt: JT.now(),
      appliedVia: 'external',
      note: `Recorded on ${location.hostname}`,
    });
    toast(`Recorded: applied for ${job.title} at ${job.company}.`, () => ST.remove(job.id));
  }

  let t = null;
  const run = () => { clearTimeout(t); t = setTimeout(() => { checkDone(); warnIfCompanyApplied(); }, 800); };
  new MutationObserver(run).observe(document.documentElement, { childList: true, subtree: true });
  run();
})();
