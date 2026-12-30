// Checks MR IQ Daily (the daily folder) and the practice console link.
// 1) Start the preview server in the MR IQ folder:  python3 -m http.server 4173
// 2) Then run:  node checks/daily-checks.cjs   (add a folder name to also save screenshots there)
// The question list is replaced by a test copy, so these checks never touch the real one.
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const L = require('../daily/logic.js');
const URL0 = 'http://127.0.0.1:4173/daily/', shots = process.argv[2];
const real = JSON.parse(fs.readFileSync(path.join(__dirname, '../daily/questions.json')));
const rows = real.map(r => ({ ...r, 'Checked?': 'Needs Otis review' }));
const results = [];
function check(title, expected, saw) { const pass = JSON.stringify(expected) === JSON.stringify(saw); results.push(pass); console.log(`${pass ? 'PASS' : 'FAIL'}  ${title}\n      expected ${JSON.stringify(expected)}\n      saw      ${JSON.stringify(saw)}`); }

(async () => {
  /* ---- the question list ---- */
  const qs = L.toQuestions(rows);
  check('Every question is complete', [], qs.filter(q => q.problem).map(q => q.id + ' ' + q.problem));
  check('Every question is marked Yes, Needs Otis review or Don\'t use', [], real.filter(r => !['Yes', 'Needs Otis review', "Don't use"].includes(r['Checked?'])).map(r => r['No.']));
  check('Every picture named in the list exists', [], qs.filter(q => q.picture && !fs.existsSync(path.join(__dirname, '../daily/img', q.picture))).map(q => q.picture));
  check('Every Link word is one the game knows', [], qs.filter(q => !(q.link.toLowerCase() in L.LINKS)).map(q => q.id + ' ' + q.link));
  check('Players see nothing until a question is checked', 0, L.live(qs).length);
  const yes = rows.map(r => ({ ...r, 'Checked?': 'Yes' })), all = L.toQuestions(yes);
  check("Don't use, and rows with a missing answer, are never shown", 1, L.live(L.toQuestions([{ ...yes[0] }, { ...yes[1], 'Checked?': "Don't use" }, { ...yes[2], Correct: '' }])).length);
  const day = '2026-12-22';
  check('Same daily question even if the list is sorted differently', L.dailyQuestion(all, day).id, L.dailyQuestion([...all].reverse(), day).id);
  check('A date typed in Daily date picks that question', '5', L.dailyQuestion(L.toQuestions(yes.map(r => r['No.'] === '5' ? { ...r, 'Daily date': '12/22/2026' } : r)), day).id);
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
  async function open(opts, list) {
    const ctx = await browser.newContext({ serviceWorkers: 'block', ...opts }), page = await ctx.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    await ctx.route(/^https:/, r => r.abort());
    await ctx.route('**/questions.json', r => list ? r.fulfill({ json: list }) : r.abort());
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
  await p.click('text=See every question'); check('See every question lists them all', rows.length, await p.locator('.card').count());
  await p.click('text=Back'); await p.click("text=Make today's Instagram post"); await p.waitForSelector('.slides img');
  await p.waitForFunction(() => [...document.querySelectorAll('.slides img')].every(i => i.naturalWidth)); check('Two slides are made in the shape Instagram opens with (4:5)', [1080, 1350, 1080, 1350], await p.$$eval('.slides img', a => a.flatMap(i => [i.naturalWidth, i.naturalHeight]))); await snap(p, '08-post');
  check('The caption has the question and hashtags', true, (await p.textContent('.caption')).includes(dq.text) && (await p.textContent('.caption')).includes('#MRI'));
  // Every question must make its two slides without failing.
  const made = [], spill = []; for (const q of all) {
    // The sides, the top and the strip above the bottom bar must hold only background, so no word is cut or covered.
    const bad = await p.evaluate(async q => { const out = []; for (const f of await window.MRIQDaily.slides(q)) { const i = await createImageBitmap(f), c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0); for (const [name, ...r] of [['left', 0, 0, 72, 1350], ['right', 1008, 0, 72, 1350], ['top', 0, 0, 1080, 72], ['above the bar', 0, 1138, 1080, 16]]) { const d = x.getImageData(...r).data; for (let n = 0; n < d.length; n += 4) if (Math.abs(d[n] - 15) + Math.abs(d[n + 1] - 23) + Math.abs(d[n + 2] - 32) > 60) { out.push(f.name + ' ' + name); break; } } } return out; }, q);
    if (bad.length) spill.push(q.id + ': ' + bad);
    const pair = await p.evaluate(async q => Promise.all((await window.MRIQDaily.slides(q)).map(f => new Promise(k => { const r = new FileReader(); r.onload = () => k(r.result); r.readAsDataURL(f); }))), q);
    if (pair.length === 2 && pair.every(x => x.length > 20000)) made.push(q.id);
    if (shots) pair.forEach((x, i) => fs.writeFileSync(path.join(shots, `s${q.id.padStart(3, '0')}${'ab'[i]}.jpg`), Buffer.from(x.split(',')[1], 'base64')));
  }
  check('Every question makes its two slides', rows.length, made.length);
  check('No words near the edges on any slide, even after the profile grid trims it', [], spill);
  // Add a picture
  await p.click('text=Back'); await p.click('text=Add my own picture'); check('The add picture page warns about patient information', true, (await p.textContent('.warn')).includes('remove all patient information'));
  await p.setInputFiles('#p-file', path.join(__dirname, '../daily/img/seq-t2.jpg')); await p.waitForSelector('#cover');
  const b = await p.locator('#cover').boundingBox(); await p.mouse.move(b.x + 20, b.y + 20); await p.mouse.down(); await p.mouse.move(b.x + 160, b.y + 90, { steps: 4 }); await p.mouse.up();
  for (let i = 0; i < 4; i++) await p.fill('#p-o' + i, 'Choice ' + i); await p.fill('#p-why', 'Because.'); await p.click('text=Save on this phone');
  check('It will not save until the patient information box is ticked', true, (await p.textContent('#app')).includes('First check the picture')); await snap(p, '09-add');
  await p.check('#p-clean'); await p.click('text=Save on this phone'); await p.waitForSelector('h2:has-text("On this phone")');
  check('The covered area is really black in the saved picture', true, await p.locator('.card .pic').evaluate(async i => { await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(c.width * .25, c.height * .12, 1, 1).data[0] < 6; }));
  // Computer
  p = await open({ viewport: { width: 1280, height: 800 } }, yes); await snap(p, '10-computer'); await p.click('text=Mixed questions'); await p.locator('.opts button').first().click(); await snap(p, '11-computer-q'); check('Nothing runs off the side on a computer', true, await wide(p) <= 0);
  // Checking questions on the phone
  p = await open(phone, rows); await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.copied = t; } } }));
  for (let i = 0; i < 5; i++) await p.click('.logo'); await snap(p, '12-tools'); await p.click('text=/Check questions/');
  check('Checking starts at question 1 and shows its answer and why', [qs[0].text, true, true], [await p.textContent('h1'), (await p.textContent('.answers .right')).includes(qs[0].options[qs[0].correct]), (await p.textContent('#app')).includes(qs[0].why)]); await snap(p, '13-check');
  await p.click('text=Right, use it'); await p.click("text=Don't use it"); await p.click('text=Undo the last one');
  check('Undo goes back to that question', qs[1].text, await p.textContent('h1'));
  await p.click("text=Don't use it"); await p.click('text=Needs a change'); await p.click('text=Save and go to the next one');
  check('A change needs words before it saves', true, await p.isVisible('text=Type what should change first.')); await p.fill('#r-note', 'Say NSA too\nplease'); await snap(p, '14-change'); await p.click('text=Save and go to the next one');
  await p.reload(); await p.waitForSelector('.levels'); await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.copied = t; } } }));
  check('Choices are kept after closing the game, and players still see nothing new', [true, true], [await p.isVisible('text=Send my choices (3)'), (await p.textContent('#app')).includes('coming soon')]);
  await p.click('text=Send my choices (3)'); await p.click('button:has-text("Copy my choices")'); await snap(p, '15-send'); const sent = await p.evaluate(() => window.copied);
  check('The copied message lists each choice', ['RIGHT, USE IT: 1', "DON'T USE: 2", 'No. 3: Say NSA too please'], sent.split('\n').filter(l => /^(RIGHT|DON|No\.)/.test(l)));
  check('Nothing runs off the side while checking', true, await wide(p) <= 0);
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'daily-')), run = (list, msg) => { for (const d of ['checks', 'daily']) fs.mkdirSync(path.join(dir, d), { recursive: true }); fs.copyFileSync(path.join(__dirname, 'daily-review.cjs'), path.join(dir, 'checks/r.cjs')); fs.copyFileSync(path.join(__dirname, '../daily/logic.js'), path.join(dir, 'daily/logic.js')); fs.writeFileSync(path.join(dir, 'daily/questions.json'), JSON.stringify(list)); fs.writeFileSync(path.join(dir, 'm.txt'), msg); const x = require('child_process').spawnSync('node', [path.join(dir, 'checks/r.cjs'), path.join(dir, 'm.txt'), '--save']); return [x.status, JSON.parse(fs.readFileSync(path.join(dir, 'daily/questions.json')))]; };
  const [ok, saved] = run(rows, sent);
  check('The pasted message marks only question 1 Yes and only 2 as not used', [0, ['1'], ['2']], [ok, saved.filter(r => r['Checked?'] === 'Yes').map(r => r['No.']), saved.filter(r => r['Checked?'] === "Don't use").map(r => r['No.'])]);
  const [bad, same] = run(rows.map(r => r['No.'] === '1' ? { ...r, Why: 'Different words.' } : r), sent);
  check('If a question was reworded since Otis read it, nothing is approved', [1, 0], [bad, same.filter(r => r['Checked?'] === 'Yes').length]);
  // Adding questions in the middle of the day must not change the question players already saw today.
  const few = rows.map(r => +r['No.'] > 80 ? { ...r, 'Checked?': 'Yes' } : r), many = Object.fromEntries(rows.filter(r => +r['No.'] <= 80).map(r => [r['No.'], { pick: 'yes', note: '' }]));
  let moved = day; while (L.dailyQuestion(L.toQuestions(few), moved).id === L.dailyQuestion(all, moved).id) moved = L.addDays(moved, 1); // a day the bigger list would change
  process.env.TODAY = moved; const [okMany, grown] = run(few, L.reviewText(L.toQuestions(few), many)); delete process.env.TODAY;
  check("Adding approved questions keeps today's daily question", [0, rows.length, L.dailyQuestion(L.toQuestions(few), moved).id], [okMany, L.live(L.toQuestions(grown)).length, L.dailyQuestion(L.toQuestions(grown), moved).id]);
  const reworded = rows.map(r => r['No.'] === '2' ? { ...r, Why: 'New words to check.' } : r);
  await p.context().unroute('**/questions.json'); await p.context().route('**/questions.json', r => r.fulfill({ json: reworded })); await p.reload(); await p.waitForSelector('.levels');
  const kept = await p.isVisible('text=Send my choices (2)'); await p.click('text=/Check questions/');
  check('A reworded question comes back for a new look, and the other choices stay', [true, qs[1].text, true], [kept, await p.textContent('h1'), (await p.textContent('#app')).includes('New words to check.')]);
  await p.context().unroute('**/questions.json'); await p.context().route('**/questions.json', r => r.fulfill({ json: saved })); await p.reload(); await p.waitForSelector('.levels');
  check('Once added, those choices leave the waiting list and the daily question opens', [true, true], [await p.isVisible('text=Send my choices (1)'), await p.isVisible("text=Play today's question")]);

  // The Share button, with a stand-in for the iPhone share menu
  p = await open(phone, yes); await p.evaluate(() => { window.matchMedia = () => ({ matches: true }); navigator.canShare = () => true; navigator.share = async d => { window.shared = d.files.map(f => f.name); }; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.copied = t; } } }); });
  for (let i = 0; i < 5; i++) await p.click('.logo'); await p.click("text=Make today's Instagram post"); await p.click('text=Share to Instagram'); await p.waitForFunction(() => window.shared);
  check('One tap on Share sends both slides and copies the caption', [['mriq-daily-2-answer.jpg', 'mriq-daily-1-question.jpg'], true], [await p.evaluate(() => window.shared), (await p.evaluate(() => window.copied)).includes(dq.text)]);
  await p.click('text=Answer came first? Tap here'); await p.evaluate(() => { window.shared = null; }); await p.click('text=Share to Instagram'); await p.waitForFunction(() => window.shared);
  check('The order button turns the two slides around', ['mriq-daily-1-question.jpg', 'mriq-daily-2-answer.jpg'], await p.evaluate(() => window.shared));
  // No signal at all
  p = await open(phone, null); check('With the question list unreachable, the game still opens', true, await p.isVisible('.levels'));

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
