// Checks MR IQ Daily (the daily folder) and the practice console link.
// 1) Start the preview server in the MR IQ folder:  python3 -m http.server 4173
// 2) Then run:  node checks/daily-checks.cjs   (add a folder name to also save screenshots there)
// The Google Sheet is replaced by a test copy, so these checks never touch the real list.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const L = require('../daily/logic.js');
const URL0 = 'http://127.0.0.1:4173/daily/', shots = process.argv[2];
const rows = JSON.parse(fs.readFileSync(path.join(__dirname, '../daily/questions.json')));
const csv = rs => { const head = Object.keys(rs[0]), c = v => '"' + String(v).replace(/"/g, '""') + '"'; return [head, ...rs.map(r => head.map(h => r[h]))].map(r => r.map(c).join(',')).join('\n'); };
const results = [];
function check(title, expected, saw) { const pass = JSON.stringify(expected) === JSON.stringify(saw); results.push(pass); console.log(`${pass ? 'PASS' : 'FAIL'}  ${title}\n      expected ${JSON.stringify(expected)}\n      saw      ${JSON.stringify(saw)}`); }

(async () => {
  /* ---- the question list ---- */
  const qs = L.toQuestions(rows);
  check('Every question is complete', [], qs.filter(q => q.problem).map(q => q.id + ' ' + q.problem));
  check('Every question starts as "needs Otis review"', rows.length, rows.filter(r => r['Checked?'] === 'Needs Otis review').length);
  check('Every picture named in the list exists', [], qs.filter(q => q.picture && !fs.existsSync(path.join(__dirname, '../daily/img', q.picture))).map(q => q.picture));
  check('Every Link word is one the game knows', [], qs.filter(q => !(q.link.toLowerCase() in L.LINKS)).map(q => q.id + ' ' + q.link));
  check('The sheet text survives being read back', rows, L.parseCSV(csv(rows)));
  check('Players see nothing until a question is checked', 0, L.live(qs).length);
  const yes = rows.map(r => ({ ...r, 'Checked?': 'Yes' })), all = L.toQuestions(yes);
  check("Don't use, and rows with a missing answer, are never shown", 1, L.live(L.toQuestions([{ ...yes[0] }, { ...yes[1], 'Checked?': "Don't use" }, { ...yes[2], Correct: '' }])).length);
  const day = '2026-12-22';
  check('Same daily question even if the sheet rows are sorted differently', L.dailyQuestion(all, day).id, L.dailyQuestion([...all].reverse(), day).id);
  check('A date typed in the sheet picks that question', '5', L.dailyQuestion(L.toQuestions(yes.map(r => r['No.'] === '5' ? { ...r, 'Daily date': '12/22/2026' } : r)), day).id);
  const year = Array.from({ length: 365 }, (_, i) => L.dailyQuestion(all, L.addDays(day, i)).id);
  check('No daily question repeats inside 30 days, for a year', 0, year.filter((x, i) => year.slice(Math.max(0, i - 30), i).includes(x)).length);
  const less = L.toQuestions(yes.slice(0, 102));
  check('Adding one question rarely changes the days already planned (under 5 of 100 days)', true, year.slice(0, 100).filter((x, i) => x !== L.dailyQuestion(less, L.addDays(day, i)).id).length < 5);
  check('Streak: 3 days in a row, then today not played yet', { now: 3, best: 3 }, L.streak({ '2026-12-19': 1, '2026-12-20': 1, '2026-12-21': 1 }, day));
  check('Streak: a missed day starts over, best is kept', { now: 1, best: 2 }, L.streak({ '2026-12-18': 1, '2026-12-19': 1, '2026-12-22': 1 }, day));
  check('Streak: works across New Year', { now: 2, best: 2 }, L.streak({ '2026-12-31': 1, '2027-01-01': 1 }, '2027-01-01'));

  /* ---- the screens ---- */
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const errors = [];
  async function open(opts, sheet) {
    const ctx = await browser.newContext(opts), page = await ctx.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    await ctx.route(/^https:/, r => r.request().url().includes('docs.google.com') && sheet ? r.fulfill({ contentType: 'text/csv', headers: { 'access-control-allow-origin': '*' }, body: csv(sheet) }) : r.abort());
    await page.goto(URL0); await page.waitForSelector('.levels');
    return page;
  }
  const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const snap = async (p, n) => { if (shots) await p.screenshot({ path: path.join(shots, n + '.png'), fullPage: true }); };
  const wide = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  let p = await open(phone, rows);
  check('Nothing checked: players are told the daily is coming soon', true, (await p.textContent('#app')).includes('coming soon'));
  await snap(p, '01-empty');
  p = await open(phone, yes); await snap(p, '02-home');
  const key = L.dayKey(new Date()), dq = L.dailyQuestion(all, key);
  await p.click("text=Play today's question");
  check('The daily card shows the right question', dq.text, await p.textContent('h1'));
  await p.locator('.opts button').nth((dq.correct + 1) % 4).click();
  check('A wrong tap marks the right answer green and the tap red', [true, true], [await p.locator('.opts button').nth(dq.correct).evaluate(b => b.classList.contains('right')), await p.locator('.opts button').nth((dq.correct + 1) % 4).evaluate(b => b.classList.contains('wrong'))]);
  check('The why is shown', true, (await p.textContent('#app')).includes(dq.why)); await snap(p, '03-wrong');
  await p.click('text=See my streak'); check('Streak is 1 after playing', '1', await p.textContent('.big')); await snap(p, '04-streak');
  await p.reload(); await p.waitForSelector('.levels');
  check('After closing and opening again, the daily is done and the score is kept', [true, true], await p.evaluate(() => [document.body.innerText.includes('Done for today'), document.body.innerText.includes('0 of 1')]));
  let small = 0, side = 0, levelWrong = 0;
  for (const lv of L.LEVELS) {
    await p.locator('.levels button', { hasText: lv }).click(); await p.click('text=Mixed questions');
    const ids = new Set();
    for (let i = 0; i < 40; i++) {
      const t = await p.textContent('h1'); ids.add(t);
      if (!all.some(q => q.text === t && q.level === lv)) levelWrong++;
      small += await p.$$eval('button', bs => bs.filter(b => b.getBoundingClientRect().height < 44).length); side = Math.max(side, await wide(p));
      await p.locator('.opts button').first().click(); await p.click('text=Next question');
    }
    await p.click('text=Back');
  }
  check('Questions match the level picked (120 played)', 0, levelWrong);
  check('Every button is at least 44 tall', 0, small);
  check('Nothing runs off the side of the phone', 0, side);
  await p.locator('.levels button').nth(1).click(); await p.click('text=Image round'); await p.waitForFunction(() => { const i = document.querySelector('.pic'); return i && i.complete && i.naturalWidth > 0; });
  check('The image round shows a picture', true, true); await snap(p, '05-image');
  await p.click('text=Back'); for (let i = 0; i < 5; i++) await p.click('.logo');
  check('Five taps on the name open Otis tools', true, await p.isVisible('text=Otis tools')); await snap(p, '06-tools');
  await p.click('text=/Review questions/'); await p.click('text=Show every question'); check('Review lists every question', rows.length, await p.locator('strong').count()); if (shots) await p.screenshot({ path: path.join(shots, '07-review.png') });
  await p.click('text=Back'); await p.click("text=Make today's Instagram post"); await p.waitForSelector('.slides img');
  await p.waitForFunction(() => [...document.querySelectorAll('.slides img')].every(i => i.naturalWidth)); check('Two square 1080 slides are made', [1080, 1080, 1080, 1080], await p.$$eval('.slides img', a => a.flatMap(i => [i.naturalWidth, i.naturalHeight]))); await snap(p, '08-post');
  check('The caption has the question and hashtags', true, (await p.textContent('.caption')).includes(dq.text) && (await p.textContent('.caption')).includes('#MRI'));
  // Every question must make its two slides without failing.
  const made = []; for (const q of all) {
    const pair = await p.evaluate(async q => Promise.all((await window.MRIQDaily.slides(q)).map(f => new Promise(k => { const r = new FileReader(); r.onload = () => k(r.result); r.readAsDataURL(f); }))), q);
    if (pair.length === 2 && pair.every(x => x.length > 20000)) made.push(q.id);
    if (shots) pair.forEach((x, i) => fs.writeFileSync(path.join(shots, `s${q.id.padStart(3, '0')}${'ab'[i]}.jpg`), Buffer.from(x.split(',')[1], 'base64')));
  }
  check('Every question makes its two slides', rows.length, made.length);
  // Add a picture
  await p.click('text=Back'); await p.click('text=Add my own picture'); check('The add picture page warns about patient information', true, (await p.textContent('.warn')).includes('remove all patient information'));
  await p.setInputFiles('#p-file', path.join(__dirname, '../daily/img/seq-t2.jpg')); await p.waitForSelector('#cover');
  const b = await p.locator('#cover').boundingBox(); await p.mouse.move(b.x + 20, b.y + 20); await p.mouse.down(); await p.mouse.move(b.x + 160, b.y + 90, { steps: 4 }); await p.mouse.up();
  for (let i = 0; i < 4; i++) await p.fill('#p-o' + i, 'Choice ' + i); await p.fill('#p-why', 'Because.'); await p.click('text=Save on this phone');
  check('It will not save until the patient information box is ticked', true, (await p.textContent('#app')).includes('First check the picture')); await snap(p, '09-add');
  await p.check('#p-clean'); await p.click('text=Save on this phone'); await p.waitForSelector('text=On this phone');
  check('The covered area is really black in the saved picture', true, await p.locator('.card .pic').evaluate(async i => { await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(c.width * .25, c.height * .12, 1, 1).data[0] < 6; }));
  // Computer
  p = await open({ viewport: { width: 1280, height: 800 } }, yes); await snap(p, '10-computer'); await p.click('text=Mixed questions'); await p.locator('.opts button').first().click(); await snap(p, '11-computer-q'); check('Nothing runs off the side on a computer', true, await wide(p) <= 0);
  // The Share button, with a stand-in for the iPhone share menu
  p = await open(phone, yes); await p.evaluate(() => { window.matchMedia = () => ({ matches: true }); navigator.canShare = () => true; navigator.share = async d => { window.shared = d.files.map(f => f.type); }; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.copied = t; } } }); });
  for (let i = 0; i < 5; i++) await p.click('.logo'); await p.click("text=Make today's Instagram post"); await p.click('text=Share to Instagram'); await p.waitForFunction(() => window.shared);
  check('One tap on Share sends both slides and copies the caption', [['image/jpeg', 'image/jpeg'], true], [await p.evaluate(() => window.shared), (await p.evaluate(() => window.copied)).includes(dq.text)]);
  // No signal at all
  p = await open(phone, null); check('With the sheet unreachable, the game still opens', true, await p.isVisible('.levels'));

  /* ---- the practice console link in MR IQ ---- */
  const m = await browser.newPage(); await m.route(/^https:/, r => r.abort()); m.on('pageerror', e => errors.push('MR IQ: ' + e));
  const go = async hash => { await m.goto('about:blank'); await m.goto('http://127.0.0.1:4173/index.html' + hash); await m.waitForTimeout(500); return m.evaluate(() => { const s = window.mriqPracticeConsole.state(); return [document.getElementById('view-practice').classList.contains('active'), s && s.seq, s && s.TR, s && s.TE]; }); };
  check('MR IQ without the link opens as before', false, (await go(''))[0]);
  check('Link opens the practice console on T2 with TE 120', [true, 'FSE', 4000, 120], await go('#practice&preset=T2%20FSE&TE=120'));
  check('A bad link value is ignored', [true, 'FSE', 4000, 100], await go('#practice&preset=T2%20FSE&TE=99999'));
  let badLinks = []; for (const [k, v] of Object.entries(L.LINKS)) if (k.startsWith('practice')) { const want = decodeURIComponent(v[1].match(/preset=([^&]*)/)[1]); await go(v[1].slice(3)); if (!await m.evaluate(w => [...document.querySelectorAll('#view-practice [data-p].on')].some(x => x.dataset.p === w), want)) badLinks.push(k); }
  check('Every practice link lands on its own preset', [], badLinks);
  check('No errors on any screen', [], errors);
  await browser.close();
  console.log(`\n${results.filter(Boolean).length} of ${results.length} checks passed`); process.exit(results.every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
