// Runs checks.html in a headless browser and prints the results.
// 1) Start the preview server in the MR IQ folder:  python3 -m http.server 4173
// 2) Then run:  node checks/run-checks.cjs
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:4173/checks/checks.html');
  await page.waitForFunction(() => window.__checkResults, null, { timeout: 120000 });
  const results = await page.evaluate(() => window.__checkResults);
  for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  Check ${r.num}: ${r.title}\n      ${r.detail.replace(/\n/g, '\n      ')}\n`);
  console.log(`${results.filter(r => r.pass).length} of ${results.length} checks passed`);
  await browser.close();
  process.exit(results.every(r => r.pass) ? 0 : 1);
})();
