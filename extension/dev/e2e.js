// End-to-end test: loads the unpacked extension in Playwright's Chromium, serves the fake
// LinkedIn page at the real linkedin.com URL, and checks tracking, dedupe and the apply guard.
//   npm test                    (from the repo root, after npm install + npx playwright install chromium)
//   PW=/path/to/node_modules/playwright node dev/e2e.js [screenshot-dir]
const path = require('path');
const fs = require('fs');
const os = require('os');
const { chromium } = require(process.env.PW || 'playwright');

const EXT = process.env.EXT || path.resolve(__dirname, '..');
const FIX = path.join(__dirname, 'fixtures');
const SHOTS = process.argv[2] || path.join(os.tmpdir(), 'jt-e2e');
fs.mkdirSync(SHOTS, { recursive: true });

let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) failures++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jt-profile-'));
  const ctx = await chromium.launchPersistentContext(profileDir, {
    headless: false,
    args: ['--headless=new', `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--window-size=1400,1000'],
    viewport: { width: 1400, height: 1000 },
  });
  const errors = [];
  await ctx.route('https://www.linkedin.com/**', (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/__fixture/app.js') return route.fulfill({ path: path.join(FIX, 'app.js'), contentType: 'text/javascript' });
    if (u.pathname === '/__fixture/sdui.js') return route.fulfill({ path: path.join(FIX, 'sdui.js'), contentType: 'text/javascript' });
    if (u.pathname.startsWith('/jobs/easy-apply-test/')) return route.fulfill({ path: path.join(FIX, 'easy-apply.html'), contentType: 'text/html' });
    if (u.pathname.startsWith('/jobs/search-results/')) return route.fulfill({ path: path.join(FIX, 'linkedin-sdui.html'), contentType: 'text/html' });
    if (u.pathname.startsWith('/jobs/')) return route.fulfill({ path: path.join(FIX, 'linkedin-search.html'), contentType: 'text/html' });
    return route.fulfill({ status: 204, body: '' });
  });
  await ctx.route('https://boards.greenhouse.io/**', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>Tiller Finance</title><h1>Thank you for applying!</h1><p>Your application has been submitted.</p>',
  }));

  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const extId = new URL(sw.url()).host;
  console.log('extension id', extId);
  // Score against the made-up sample profile (a new install has no skills or home town).
  await sw.evaluate(async (p) => { await JT.store.saveProfile(p); }, require('./sample-profile.json'));
  const jobs = async () => sw.evaluate(async () => {
    const all = await chrome.storage.local.get(null);
    return Object.fromEntries(Object.entries(all).filter(([k]) => k.startsWith('job:')).map(([k, v]) => [k.slice(4), v]));
  });

  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[page] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message} ${(e.stack || "").split("\n").slice(1, 3).join(" ")}`));
  await page.goto('https://www.linkedin.com/jobs/search/?currentJobId=4200000001&keywords=lead%20engineer');
  await sleep(2500);

  let J = await jobs();
  const a = J['li:4200000001'];
  ok(a && a.detail && a.description.length > 200, 'open job stored with full description');
  ok(a && a.salary && a.salary.min === 110000 && a.salary.max === 130000, `salary parsed from pills (${JSON.stringify(a?.salary)})`);
  ok(a && a.workplace === 'hybrid' && a.applicants === 18, `workplace + applicants (${a?.workplace}, ${a?.applicants})`);
  ok(a && a.score.total >= 80, `lead 3D role scores high (${a?.score.total})`);
  ok(J['li:4200000002']?.status === 'applied', 'card with "Applied" footer recorded as applied');
  ok(J['li:4200000003']?.status === 'new' && J['li:4200000004']?.status === 'new', 'other cards stored as new');
  ok(J['li:4200000004']?.score.total <= 30, `US-only remote is capped (${J['li:4200000004']?.score.total})`);

  const hasOverlay = await page.evaluate(() => !!(globalThis.JT || document.querySelector('[data-jt]')));
  const badges = await page.$$eval('[data-jt="badge"]', (els) => els.length);
  const panel = await page.$('[data-jt="panel"]');
  ok(badges === 4, `badges on all 4 cards (${badges})`);
  ok(!!panel, 'score panel shown on the open job');
  await page.screenshot({ path: path.join(SHOTS, '1-search.png') });

  // Applied job: detail shows "Applied 3 weeks ago" → appliedAt about 21 days back.
  await page.click('li[data-occludable-job-id="4200000002"] a');
  await sleep(1800);
  J = await jobs();
  const days = (Date.now() - Date.parse(J['li:4200000002'].appliedAt)) / 864e5;
  ok(days > 19 && days < 23, `appliedAt from "Applied 3 weeks ago" (${days.toFixed(1)} days)`);

  // Repost at the same company: guard visible, first Apply click blocked, second goes through.
  await page.click('li[data-occludable-job-id="4200000003"] a');
  await sleep(1800);
  J = await jobs();
  const c = J['li:4200000003'];
  ok(c.salary && c.salary.min === 95000, `salary found in description text (${JSON.stringify(c.salary)})`);
  const dup = await sw.evaluate(async () => (await JT.store.get('li:4200000003')).score.dup);
  ok(dup.similar.some((s) => s.id === 'li:4200000002'), 'repost linked to the earlier application (similar)');
  ok(!!(await page.$('[data-jt="guard"]')), 'apply guard shown on the repost');
  await page.screenshot({ path: path.join(SHOTS, '2-repost-guard.png') });
  await page.click('#apply');
  await sleep(500);
  ok((await page.evaluate(() => window.__applyClicks || 0)) === 0, 'Apply click held back');
  ok(!!(await page.$('[data-sift="confirm"]')), 'already-applied dialog shown');
  await page.screenshot({ path: path.join(SHOTS, '2b-confirm.png') });
  await page.click('[data-sift="confirm"] >> text=Don’t apply');
  await sleep(300);
  ok((await page.evaluate(() => window.__applyClicks || 0)) === 0 && !(await page.$('[data-sift="confirm"]')), '"Don\'t apply" closes it, no click');
  await page.click('#apply');
  await sleep(400);
  await page.click('[data-sift="confirm"] >> text=Apply anyway');
  await sleep(800);
  ok((await page.evaluate(() => window.__applyClicks || 0)) === 1, '"Apply anyway" lets the click through');
  J = await jobs();
  ok(!!J['li:4200000003'].externalClickAt, 'external apply click remembered');
  await page.screenshot({ path: path.join(SHOTS, '3-did-you-apply.png') });

  // Company site thank-you page closes the loop.
  const ats = await ctx.newPage();
  await ats.goto('https://boards.greenhouse.io/tillerfinance/jobs/123/confirmation');
  await sleep(2000);
  J = await jobs();
  ok(J['li:4200000003'].status === 'applied' && J['li:4200000003'].appliedVia === 'external', 'thank-you page on Greenhouse marks the LinkedIn job applied');
  await ats.screenshot({ path: path.join(SHOTS, '4-ats-toast.png') });
  await ats.close();

  // Easy Apply submit on the lead role.
  await page.bringToFront();
  await page.click('li[data-occludable-job-id="4200000001"] a');
  await sleep(1500);
  await page.click('#apply');
  await sleep(300);
  await page.click('#submit');
  await sleep(2500);
  J = await jobs();
  ok(J['li:4200000001'].status === 'applied' && J['li:4200000001'].appliedVia === 'easy-apply', 'Easy Apply submission recorded');
  ok(!!J['li:4200000001'].followUpAt, 'follow-up date set');
  await page.screenshot({ path: path.join(SHOTS, '5-after-easy-apply.png') });

  // ---- Newer LinkedIn layout (hashed classes, componentkey cards, lazy-column detail) ----
  const sd = await ctx.newPage();
  sd.on('pageerror', (e) => errors.push(`[sdui pageerror] ${e.message}`));
  await sd.goto('https://www.linkedin.com/jobs/search-results/?currentJobId=4300000001&keywords=lead');
  await sleep(2500);
  J = await jobs();
  const g1 = J['li:4300000001'];
  ok(g1 && g1.title === 'Technical Lead' && g1.company === 'Northgate Digital Ltd', `new layout: title + company (${g1?.title} / ${g1?.company})`);
  ok(g1 && g1.salary?.min === 85000 && g1.workplace === 'hybrid' && g1.applicants === 55, `new layout: pay, workplace, applicants (${g1?.salary?.text}, ${g1?.workplace}, ${g1?.applicants})`);
  ok(g1 && g1.description.length > 150 && !/About the company/.test(g1.description), `new layout: description from "About the job" (${g1?.description.length} chars)`);
  ok(g1 && g1.status === 'applied', 'new layout: card "Applied" recorded');
  ok(J['li:4300000002']?.salary?.min === 120000 && J['li:4300000002']?.workplace === 'remote', 'new layout: card pay + remote');
  const place = () => sd.evaluate(() => {
    const panels = document.querySelectorAll('[data-jt="panel"]');
    const guard = document.querySelector('[data-jt="guard"]');
    return {
      badges: document.querySelectorAll('[data-jt="badge"]').length,
      panels: panels.length,
      panelBeforeSections: panels[0]?.nextElementSibling?.classList.contains('ekfsec') || false,
      guardAboveButtons: guard ? guard.nextElementSibling?.classList.contains('ekfbtns') : null,
      badgeAfterLocation: [...document.querySelectorAll('[data-jt="badge"]')].every((b) => /\((Hybrid|Remote)\)/.test(b.previousElementSibling?.textContent || '')),
    };
  });
  let pl = await place();
  ok(pl.badges === 3 && pl.badgeAfterLocation, `new layout: a badge under each card's location line (${pl.badges})`);
  ok(pl.panels === 1 && pl.panelBeforeSections, `new layout: one panel, right under the job header (${pl.panels})`);
  ok(pl.guardAboveButtons === true, 'new layout: guard directly above the Apply row');
  await sd.screenshot({ path: path.join(SHOTS, '7-new-layout.png') });
  // The repost of the applied role: dialog before Easy Apply.
  await sd.click('[componentkey="job-card-component-ref-4300000003"][role="button"] p');
  await sleep(2000);
  const dup3 = await sw.evaluate(async () => (await JT.store.get('li:4300000003')).score.dup);
  ok(dup3.similar.some((x) => x.id === 'li:4300000001'), 'new layout: repost linked to the earlier application');
  await sd.click('#apply');
  await sleep(500);
  ok(!!(await sd.$('[data-sift="confirm"]')) && (await sd.evaluate(() => window.__applyClicks || 0)) === 0, 'new layout: Easy Apply held, dialog shown');
  await sd.click('[data-sift="confirm"] >> text=Don’t apply');
  pl = await place();
  ok(pl.panels === 1, `new layout: still one panel after switching jobs (${pl.panels})`);
  await sd.close();

  // Easy Apply experience preset: bar on the Work experience page, fill from the preset, save the page.
  const ea = await ctx.newPage();
  ea.on('pageerror', (e) => errors.push(`[easy-apply] ${e.message}`));
  await ea.goto('https://www.linkedin.com/jobs/easy-apply-test/');
  await sleep(1500);
  const barText = async () => ea.evaluate(() => document.querySelector('[data-jt="preset"]')?.shadowRoot?.textContent || '');
  ok(/No experience preset yet/.test(await barText()), 'easy apply: preset bar offers to save when there is none');
  const preset = [
    { title: 'Lead Engineer', company: 'Northwind Labs', dates: '3/2024 - Present', city: 'Leeds', description: '• Led teams of up to 4 engineers.\n• Owned the technical design of each project.' },
    { title: 'Senior Engineer', company: 'Northwind Labs', dates: '12/2022 - 3/2024', city: 'Leeds', description: '• Built real-time apps in Unity.\nPromoted to Lead.' },
    { title: 'Game Developer', company: 'Contoso', dates: '3/2021 - 12/2021', city: 'Bristol', description: 'Built mobile games.' },
    { title: 'Junior Developer', company: 'Fabrikam', dates: '2/2020 - 3/2021', city: 'Manchester, United Kingdom', description: '• Built the reporting module.\n• Built the sync service.' },
    { title: 'Intern', company: 'Fabrikam', dates: '6/2019 - 9/2019', city: '', description: 'Summer internship.' },
  ];
  await sw.evaluate(async (rows) => { await JT.store.saveExperience(rows); }, preset);
  await sleep(600);
  ok(/preset · 5 jobs/.test(await barText()), `easy apply: bar picks up the saved preset (${(await barText()).slice(0, 60)})`);
  await ea.click('[data-jt="preset"] >> text=Fill from preset');
  await ea.waitForFunction(() => /Check the page|Stopped/.test(document.querySelector('[data-jt="preset"]')?.shadowRoot?.textContent || ''), null, { timeout: 30000 }).catch(() => {});
  const after = await ea.evaluate(() => window.entries.map((e) => ({ title: e.title, company: e.company, city: e.city, desc: e.desc })));
  const msg = await barText();
  ok(after.length === 5, `easy apply: undated duplicate and undated unknown entry removed (${after.length} left)`);
  ok(after[0].desc === preset[0].description && after[1].desc === preset[1].description && after[3].desc === preset[3].description, 'easy apply: descriptions rewritten from the preset, line breaks kept');
  ok(after[3].city === 'Manchester, United Kingdom', `easy apply: city updated (${after[3].city})`);
  ok(after.some((e) => e.title === 'Freelance Developer'), 'easy apply: dated entry not in the preset left alone');
  ok(/3 updated/.test(msg) && /2 removed/.test(msg) && /1 already right/.test(msg) && /Intern at Fabrikam/.test(msg) && /Freelance Developer/.test(msg), `easy apply: summary (${msg.replace(/^.*?jobs/, '').slice(0, 220)})`);
  await ea.evaluate(() => scrollTo(0, 0));
  await ea.screenshot({ path: path.join(SHOTS, '8-easy-apply-preset.png') });
  await ea.click('[data-jt="preset"] >> text=Save these instead');
  await sleep(600);
  const saved = await sw.evaluate(async () => JT.store.getExperience());
  ok(saved && saved.entries.length === 5 && saved.entries[4].title === 'Freelance Developer' && saved.entries[0].dates === '3/2024 - Present'
    && saved.entries[1].description === preset[1].description, `easy apply: "Save" stores the page as the preset (${saved?.entries.map((e) => e.dates).join(', ')})`);
  const exported = await sw.evaluate(async () => (await JT.store.exportData()).experience);
  ok(exported && exported.entries.length === 5, 'easy apply: preset included in the backup export');
  await ea.close();

  // Popup and dashboard pages load without errors.
  for (const p of ['ui/popup.html', 'ui/dashboard.html']) {
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errors.push(`[${p}] ${e.message}`));
    pg.on('console', (m) => { if (m.type() === 'error') errors.push(`[${p}] ${m.text()}`); });
    await pg.setViewportSize(p.includes('popup') ? { width: 380, height: 640 } : { width: 1440, height: 900 });
    await pg.goto(`chrome-extension://${extId}/${p}`);
    await sleep(1500);
    await pg.screenshot({ path: path.join(SHOTS, `6-${path.basename(p, '.html')}.png`), fullPage: false });
    await pg.close();
  }

  const swErrors = await sw.evaluate(() => globalThis.__errors || []);
  errors.push(...swErrors);
  console.log(errors.length ? `\nConsole errors/warnings:\n${errors.join('\n')}` : '\nNo console errors.');
  console.log(`\nScreenshots in ${SHOTS}`);
  console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
  await ctx.close();
  fs.rmSync(profileDir, { recursive: true, force: true });
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
