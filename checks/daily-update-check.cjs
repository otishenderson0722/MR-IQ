// Checks that a phone holding an old copy of MR IQ Daily moves to the new version by itself.
//   node checks/daily-update-check.cjs
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const dir = path.join(__dirname, '../daily'), types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
let version = 'old';
// Like GitHub Pages: every file may be kept by the phone for 10 minutes.
const server = http.createServer((q, r) => {
  const name = q.url.split('?')[0].replace('/daily/', '') || 'index.html', f = path.join(dir, name);
  if (!q.url.startsWith('/daily/') || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  let b = fs.readFileSync(f);
  if (name === 'app.js') b = Buffer.from(String(b).replace("'MR IQ Daily')", `'MR IQ Daily ${version}')`));
  if (name === 'sw.js') b = Buffer.from(`// ${version}\n` + String(b).replace(/mriq-daily-\d+/, 'mriq-daily-' + version));
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'text/plain', 'cache-control': 'max-age=600' }); r.end(b);
});
(async () => {
  await new Promise(k => server.listen(0, '127.0.0.1', k)); const url = `http://127.0.0.1:${server.address().port}/daily/`;
  const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), p = await b.newPage();
  await p.goto(url); await p.waitForSelector('.logo'); await p.waitForFunction(() => navigator.serviceWorker.controller); const first = await p.textContent('.logo');
  version = 'new'; await p.goto(url); let saw = ''; for (let i = 0; i < 40 && saw !== 'MR IQ Daily new'; i++) { await p.waitForTimeout(200); saw = await p.textContent('.logo').catch(() => ''); }
  const ok = first === 'MR IQ Daily old' && saw === 'MR IQ Daily new';
  console.log(`${ok ? 'PASS' : 'FAIL'}  Opening the game once after an update shows the new version\n      expected "MR IQ Daily new"\n      saw      "${saw}" (before the update: "${first}")`);
  await b.close(); server.close(); process.exit(ok ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
