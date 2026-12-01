// README screenshots from the preview pages and the made-up sample data (no real LinkedIn page).
//   node dev/screenshots.js <out-dir>        (PW=/path/to/node_modules/playwright if it isn't installed)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PW || 'playwright');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(process.argv[2] || 'screenshots');
fs.mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const errors = [];
  const open = async (url, { width = 1440, height = 900, scheme = 'light' } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, colorScheme: scheme });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${url}: ${e.message}`));
    await page.goto(base + url);
    await sleep(900);
    return page;
  };
  const hideDevbar = (page) => page.addStyleTag({ content: '.devbar { display: none !important; }' });

  // Seed once (?reset=1), then every page in this browser shares the sample data via localStorage.
  let p = await open('/ui/dashboard.html?reset=1#today');
  await p.screenshot({ path: path.join(OUT, 'today.png') });
  await p.context().close();

  p = await open('/ui/dashboard.html?reset=1#roles');
  await p.screenshot({ path: path.join(OUT, 'roles.png') });
  await p.context().close();

  p = await open('/ui/dashboard.html?reset=1#pipeline');
  await p.screenshot({ path: path.join(OUT, 'pipeline.png') });
  await p.context().close();

  p = await open('/ui/dev/overlay-preview.html?job=li:4100000001', { height: 1000 });
  await hideDevbar(p);
  await sleep(200);
  await p.screenshot({ path: path.join(OUT, 'job-panel.png') });
  await p.context().close();

  p = await open('/ui/dev/overlay-preview.html?job=li:4100000007&confirm=1', { height: 1000 });
  await hideDevbar(p);
  await sleep(200);
  await p.screenshot({ path: path.join(OUT, 'already-applied.png') });
  await p.context().close();

  p = await open('/ui/dev/overlay-preview.html?job=li:4100000001&theme=dark', { height: 1000, scheme: 'dark' });
  await hideDevbar(p);
  await sleep(200);
  await p.screenshot({ path: path.join(OUT, 'job-panel-dark.png') });
  await p.context().close();

  p = await open('/ui/popup.html?reset=1', { width: 380, height: 600 });
  await p.screenshot({ path: path.join(OUT, 'popup.png'), fullPage: true });
  await p.context().close();

  await browser.close();
  server.close();
  console.log(errors.length ? `errors:\n${errors.join('\n')}` : `screenshots in ${OUT}`);
  process.exit(errors.length ? 1 : 0);
})();
