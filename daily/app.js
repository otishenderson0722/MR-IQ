/* MR IQ Daily: the screens. Questions come from questions.json, next to this file. */
(function () {
  'use strict';
  const L = window.MRIQDaily;
  const SITE = 'https://otishenderson0722.github.io/MR-IQ/daily/';
  const app = document.getElementById('app');

  /* ---------- saved on this phone ---------- */
  const KEY = 'mriqDaily.v1';
  const store = Object.assign({ level: 'Student', right: 0, total: 0, days: {}, seen: {}, otis: false, unchecked: true, review: {} }, read(KEY));
  function read(k) { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* the game still works without saving */ } }

  /* Pictures Otis adds stay in this phone's own storage. */
  function db(mode, fn) {
    return new Promise((ok, no) => {
      const o = indexedDB.open('mriqDaily', 1);
      o.onupgradeneeded = () => o.result.createObjectStore('mine', { keyPath: 'id' });
      o.onerror = () => no(o.error);
      o.onsuccess = () => { const t = o.result.transaction('mine', mode), r = fn(t.objectStore('mine')); t.oncomplete = () => { ok(r.result); o.result.close(); }; t.onerror = () => no(t.error); };
    });
  }
  let mine = [], questions = [], fresh = false;

  /* ---------- small helper: builds elements, always as plain text ---------- */
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c);
    return e;
  }
  function screen(...kids) { app.replaceChildren(...kids.flat().filter(Boolean)); window.scrollTo(0, 0); }
  const btn = (text, cls, onclick) => h('button', { type: 'button', class: cls, onclick }, text);
  const back = (label, to) => h('div', { class: 'top' }, btn('Back', 'back', to || home), h('span', {}, label || ''));
  const today = () => L.dayKey(new Date());
  const pretty = (key, opt) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12).toLocaleDateString('en-US', opt || { weekday: 'short', month: 'short', day: 'numeric' }); };
  const days = n => n === 1 ? '1 day' : n + ' days';

  /* ---------- questions ---------- */
  async function load() {
    try { mine = await db('readonly', s => s.getAll()); } catch (e) { mine = []; }
    await refresh();
  }
  async function refresh() {
    try {
      const r = await fetch('questions.json', { cache: 'no-cache' }); if (!r.ok) throw new Error('list not found');
      questions = L.toQuestions(await r.json()); fresh = true;
    } catch (e) { fresh = false; }
    // A choice is done once the list shows it, or once the question was reworded and needs a new look.
    for (const [id, c] of Object.entries(store.review)) { const q = questions.find(x => x.id === id); if (q && (q.checked || q.off || L.stamp(q) !== c.stamp)) delete store.review[id]; }
    save();
  }
  const usable = () => store.otis && store.unchecked ? questions.filter(q => !q.off && !q.problem) : L.live(questions);
  const picture = q => q.data || (/^https:\/\//i.test(q.picture) ? q.picture : 'img/' + encodeURIComponent(q.picture));
  const credit = q => q.data ? 'Your picture. Only on this phone.' : /^seq-/.test(q.picture) ? 'Simulated from an average of 152 healthy brains (MNI, McGill). Not a patient.' : /^https/i.test(q.picture) ? '' : 'Simulated on a free public research scan. Not a patient.';

  /* ---------- home ---------- */
  let taps = 0, tapTimer;
  function home() {
    leaving(); const key = today(), q = L.dailyQuestion(questions, key), done = store.days[key], s = L.streak(store.days, key);
    const pool = usable().concat(mine), at = pool.filter(x => x.level === store.level);
    const logo = h('h1', { class: 'logo' }, 'MR IQ Daily');
    // Five quick taps on the name open (or close) Otis's own tools.
    logo.addEventListener('click', () => { clearTimeout(tapTimer); tapTimer = setTimeout(() => taps = 0, 1500); if (++taps >= 5) { taps = 0; store.otis = !store.otis; save(); home(); } });
    screen(logo,
      h('section', { class: 'card hot' },
        h('div', { class: 'top' }, h('span', {}, "Today's question"), h('span', {}, days(s.now) + ' in a row')),
        h('h1', {}, done ? 'Done for today. See you tomorrow.' : q ? 'One question. Same for everyone today.' : 'The daily question is coming soon.'),
        done ? btn('See my result', 'main', dailyDone) : q ? btn("Play today's question", 'main', playDaily) : h('p', { class: 'dim' }, 'New questions are being checked by an MRI tech right now.')),
      h('h2', {}, 'Your level'),
      h('div', { class: 'levels' }, L.LEVELS.map(l => h('button', { type: 'button', 'aria-pressed': String(store.level === l), onclick: () => { store.level = l; save(); home(); } }, l === 'Seasoned' ? 'Seasoned' : l))),
      h('p', { class: 'dim small' }, { Student: 'Registry prep and the basics.', 'New tech': 'Your first years on the scanner.', Seasoned: 'For techs who have seen it all.' }[store.level]),
      h('h2', {}, 'Practice as much as you want'),
      at.length ? h('div', { class: 'stack' },
        btn('Mixed questions', '', () => practice('Mixed', x => true)),
        at.some(x => x.picture || x.data) && btn('Image round', '', () => practice('Image round', x => x.picture || x.data)),
        btn('Pick a topic', '', topics))
        : h('p', { class: 'dim' }, 'Questions for this level are being checked. Please come back soon.'),
      store.otis && h('section', { class: 'card' }, h('h2', {}, 'Otis tools'),
        btn(`Check questions (${toCheck().length} left)`, 'main', () => review()),
        chosen().length > 0 && btn(`Send my choices (${chosen().length})`, 'line', sendChoices),
        btn('See every question', 'quiet', everyQuestion),
        btn("Make today's Instagram post", 'quiet', () => post(key)),
        btn('Add my own picture', 'quiet', addPicture),
        h('label', { class: 'tick' }, h('input', { type: 'checkbox', checked: store.unchecked, onchange: e => { store.unchecked = e.target.checked; save(); home(); } }), 'Let me play questions I have not checked yet. Only on this phone.'),
        !fresh && h('p', { class: 'warn small' }, "Couldn't load the questions. Check your signal, then close the game and open it again.")),
      h('div', { class: 'foot push' }, h('span', {}, store.total ? `Correct so far: ${store.right} of ${store.total}` : 'Your score is saved on this phone.'), h('a', { href: '../' }, 'Open MR IQ')));
  }
  function topics() {
    const list = usable().concat(mine).filter(x => x.level === store.level);
    screen(back(store.level), h('h1', {}, 'Pick a topic'), h('div', { class: 'stack' }, L.TOPICS.filter(t => list.some(x => x.topic === t)).map(t => btn(t, '', () => practice(t, x => x.topic === t)))));
  }

  /* ---------- question cards ---------- */
  function practice(name, keep) {
    let last = '', n = 0;
    (function next() {
      const list = usable().concat(mine).filter(x => x.level === store.level && keep(x)); if (!list.length) return home();
      // Least-seen questions first, in random order, and never the same one twice in a row.
      const pool = list.length > 1 ? list.filter(x => x.id !== last) : list, low = Math.min(...pool.map(x => store.seen[x.id] || 0));
      const fresh = pool.filter(x => (store.seen[x.id] || 0) === low), q = fresh[Math.floor(Math.random() * fresh.length)];
      last = q.id; n++;
      ask(q, `${name}, ${q.level}`, 'Question ' + n, ok => { store.seen[q.id] = (store.seen[q.id] || 0) + 1; store.total++; if (ok) store.right++; save(); }, 'Next question', next);
    })();
  }
  function playDaily() {
    const key = today(), q = L.dailyQuestion(questions, key); if (!q || store.days[key]) return home();
    ask(q, "Today's question", pretty(key), (ok, pick) => { store.days[key] = { id: q.id, ok, pick }; store.total++; if (ok) store.right++; save(); }, 'See my streak', dailyDone);
  }
  function answerCard(q, pick) {
    const ok = pick === q.correct, link = L.linkFor(q);
    return h('div', { class: 'stack', 'aria-live': 'polite' },
      h('section', { class: 'card' }, h('p', { class: 'verdict' + (ok ? ' ok' : '') }, ok ? 'You got it.' : `Not quite. It's ${'ABCD'[q.correct]}.`), h('p', {}, 'Why: ' + q.why)),
      h('a', { class: 'btn line', href: link.url, target: '_blank', rel: 'noopener' }, link.label),
      link.url !== '../' && h('a', { class: 'btn quiet', href: '../', target: '_blank', rel: 'noopener' }, 'Open MR IQ'));
  }
  function ask(q, left, right, onAnswer, nextLabel, next) {
    let done = false;
    const buttons = q.options.map((o, i) => btn(`${'ABCD'[i]}. ${o}`, '', () => {
      if (done) return; done = true;
      buttons.forEach((b, j) => { b.disabled = true; if (j === q.correct) b.classList.add('right'); else if (j === i) b.classList.add('wrong'); else b.classList.add('off'); });
      onAnswer(i === q.correct, i);
      const a = answerCard(q, i); after.replaceChildren(a, btn(nextLabel, 'main', next));
      a.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }));
    const after = h('div', { class: 'stack' });
    const pic = (q.picture || q.data) && h('img', { class: 'pic', src: picture(q), alt: 'MRI image for this question' });
    screen(back(right), h('p', { class: 'dim small' }, left), !q.checked && !q.data && h('span', { class: 'badge' }, 'Needs Otis review'),
      h('h1', {}, q.text), pic, pic && credit(q) && h('p', { class: 'dim small' }, credit(q)), h('div', { class: 'stack opts' }, buttons), after);
  }

  /* ---------- daily result ---------- */
  function dailyDone() {
    const key = today(), d = store.days[key]; if (!d) return home();
    const s = L.streak(store.days, key), q = questions.find(x => x.id === d.id);
    const week = Array.from({ length: 7 }, (_, i) => L.addDays(key, i - 6));
    const text = `MR IQ Daily, ${pretty(key, { month: 'short', day: 'numeric' })}\n${d.ok ? 'Got it right' : 'Missed it'}. ${days(s.now)} in a row.\n${SITE}`;
    const share = btn('Share my result', 'line', async () => {
      if (navigator.share) { try { await navigator.share({ text }); } catch (e) { /* closed the menu */ } }
      else share.textContent = await copy(text) ? 'Copied. Paste it anywhere.' : 'Copy did not work here';
    });
    screen(back(pretty(key)), h('h1', { class: 'logo' }, d.ok ? 'You got it.' : 'Not this time.'),
      h('section', { class: 'card' }, h('div', { class: 'big' }, String(s.now)), h('p', {}, `${s.now === 1 ? 'day' : 'days'} in a row. Your best is ${s.best}.`),
        h('div', { class: 'week' }, week.map(k => h('span', { class: store.days[k] ? 'on' : '', title: k }, pretty(k, { weekday: 'narrow' }))))),
      h('p', { class: 'dim small' }, 'Your streak counts the days you play, right or wrong. It is saved on this phone.'),
      q && h('section', { class: 'card' }, h('p', { class: 'dim small' }, q.text), h('p', {}, h('strong', {}, `${'ABCD'[q.correct]}. ${q.options[q.correct]}`)), h('p', {}, q.why)),
      share, h('p', { class: 'dim small' }, 'The next question comes at midnight.'), btn('Keep practicing', 'main push', home));
  }
  async function copy(t) { try { await navigator.clipboard.writeText(t); return true; } catch (e) { return false; } }

  /* ---------- Otis: check questions ---------- */
  // Choices wait on this phone until Otis sends them. Players only see a question once the list itself says Yes.
  const PICKS = { yes: 'Right, use it', change: 'Needs a change', no: "Don't use it" };
  const waiting = () => questions.filter(q => !q.checked && !q.off);
  const toCheck = () => waiting().filter(q => !store.review[q.id]);
  const chosen = () => waiting().filter(q => store.review[q.id]);
  function facts(q) {
    return [h('p', { class: 'dim small' }, `No. ${q.id}, ${q.level}, ${q.topic}`), h('h1', {}, q.text),
      q.picture && h('img', { class: 'pic', src: picture(q), alt: 'Picture for this question', loading: 'lazy' }),
      h('div', { class: 'answers' }, q.options.map((o, i) => h('p', { class: i === q.correct ? 'right' : '' }, `${'ABCD'[i]}. ${o}`, i === q.correct && h('strong', {}, ' Correct')))),
      h('p', {}, h('strong', {}, 'Why: '), q.why), q.note && h('p', { class: 'dim small' }, 'Note for you: ' + q.note)];
  }
  function review(id, undo) {
    const q = id ? questions.find(x => x.id === id) : toCheck()[0];
    if (!q) return chosen().length ? sendChoices() : screen(back('Check questions'), h('h1', {}, 'All done. Every question is checked.'));
    const total = waiting().length, pick = (p, note) => { store.review[q.id] = { pick: p, note: note || '', stamp: L.stamp(q) }; save(); review(null, q.id); };
    const change = h('textarea', { id: 'r-note', rows: 3, placeholder: 'Example: the TR range should be 400 to 800' }), say = h('p', { class: 'warn', hidden: true }, 'Type what should change first.');
    const old = store.review[q.id]; if (old) change.value = old.note;
    const form = h('div', { class: 'stack', hidden: true }, h('label', { for: 'r-note' }, 'What should change?', change), say,
      btn('Save and go to the next one', 'main', () => { const t = change.value.trim(); if (!t) { say.hidden = false; return; } pick('change', t); }), btn('Cancel', 'quiet', () => { form.hidden = true; picks.hidden = false; }));
    const picks = h('div', { class: 'stack' }, btn(PICKS.yes, 'yes', () => pick('yes')),
      btn(PICKS.change, 'quiet', () => { picks.hidden = true; form.hidden = false; change.focus(); }), btn(PICKS.no, 'quiet', () => pick('no')));
    screen(back(`${chosen().length} of ${total} done`), undo && btn('Undo the last one', 'back', () => { delete store.review[undo]; save(); review(undo); }),
      facts(q), picks, form, chosen().length > 0 && btn(`Stop here and send my choices (${chosen().length})`, 'line', sendChoices));
  }
  function sendChoices() {
    const text = L.reviewText(questions, store.review), n = chosen().length; if (!n) return home();
    const box = h('textarea', { id: 'r-text', rows: 11, readonly: true }); box.value = text;
    const say = h('p', { class: 'warn', hidden: true, 'aria-live': 'polite' });
    screen(back('Send my choices'), h('h1', {}, n === 1 ? '1 choice is ready to send' : `${n} choices are ready to send`),
      h('p', {}, '1. Tap Copy my choices.'), h('p', {}, '2. Open your MR IQ Daily project in Claude.'), h('p', {}, '3. Paste it as a message and send it.'),
      btn('Copy my choices', 'main', async e => { const ok = await copy(text); e.target.textContent = ok ? 'Copied. Now paste it in Claude.' : 'Copy my choices'; if (!ok) { say.textContent = 'Copy did not work. Press and hold the words below, then tap Select All and Copy.'; say.hidden = false; } }), say,
      h('p', { class: 'dim small' }, 'Players see the approved questions after Claude adds them to the game. Your choices stay on this phone until then.'),
      h('label', { for: 'r-text' }, 'What gets sent', box), toCheck().length > 0 && btn('Check more questions', 'quiet', () => review()));
  }
  function everyQuestion() {
    screen(back('Every question'), h('h1', {}, `${L.live(questions).length} of ${questions.length} questions are in the game`),
      h('p', { class: 'dim' }, 'To change, add or remove one that is already in the game, just ask in your MR IQ Daily project in Claude. Use its No.'),
      questions.map(q => { const c = store.review[q.id]; return h('section', { class: 'card' },
        h('span', { class: 'badge' + (q.checked && !q.problem ? ' yes' : '') }, q.problem || (q.off ? 'Not used' : q.checked ? 'In the game' : c ? 'Your choice: ' + PICKS[c.pick] : 'Needs Otis review')),
        facts(q), !q.checked && !q.off && btn(c ? 'Change my choice' : 'Check this one', 'quiet', () => review(q.id))); }));
  }

  /* ---------- Otis: Instagram post ---------- */
  const FONT = '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif';
  function wrap(c, text, width) {
    const out = []; let line = '';
    for (const w of text.split(/\s+/)) { const t = line ? line + ' ' + w : w; if (line && c.measureText(t).width > width) { out.push(line); line = w; } else line = t; }
    return out.concat(line);
  }
  // Largest size that fits the box. Returns the lines and size to draw.
  function fit(c, text, width, height, max, min, weight) {
    for (let s = max; ; s -= 2) { c.font = `${weight} ${s}px ${FONT}`; const lines = wrap(c, text, width); if (s <= min || (lines.length * s * 1.25 <= height && lines.every(l => c.measureText(l).width <= width))) return { s, lines, h: lines.length * s * 1.25, weight }; }
  }
  function put(c, f, x, y, color) { c.font = `${f.weight} ${f.s}px ${FONT}`; c.fillStyle = color; c.textBaseline = 'top'; c.textAlign = 'left'; f.lines.forEach((l, i) => c.fillText(l, x, y + i * f.s * 1.25 + f.s * .1)); }
  function box(c, x, y, w, hh, fill, line, r) { c.beginPath(); c.roundRect(x, y, w, hh, r || 26); c.fillStyle = fill; c.fill(); if (line) { c.strokeStyle = line; c.lineWidth = 4; c.stroke(); } }
  // Instagram opens a new post at 4:5, so the slides are 1080 x 1350 and nothing needs resizing.
  // Its profile grid trims about 34 off each side. EDGE keeps every word well inside that.
  const TALL = 1350, EDGE = 84, WIDE = 1080 - EDGE * 2, TOP = 202, FOOT = TALL - 84 - 100, LOW = FOOT - 40;
  function base(tag, foot) {
    const cv = document.createElement('canvas'); cv.width = 1080; cv.height = TALL; const c = cv.getContext('2d');
    c.fillStyle = '#0f1720'; c.fillRect(0, 0, 1080, TALL);
    c.font = `800 34px ${FONT}`; const w = c.measureText(tag).width + 60; box(c, EDGE, 84, w, 70, '#4fa8e0', null, 35);
    c.fillStyle = '#0f1720'; c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillText(tag, EDGE + 30, 120);
    box(c, EDGE, FOOT, WIDE, 100, '#4fa8e0', null, 26); c.fillStyle = '#08131c'; c.font = `800 36px ${FONT}`; c.fillText(foot, EDGE + 32, FOOT + 51); c.textAlign = 'right'; c.fillText('@mriq.app', 1080 - EDGE - 32, FOOT + 51);
    return [cv, c];
  }
  // Works out the four answer boxes in the room given. Call draw(y) to put them on the slide.
  function options(c, q, room) {
    const two = !!q.picture || q.options.every(o => o.length <= 22), cols = two ? 2 : 1, rows = 4 / cols, gap = 20, w = (WIDE - gap * (cols - 1)) / cols, hh = Math.min(q.picture ? 110 : 150, (room - gap * (rows - 1)) / rows);
    const size = Math.min(...q.options.map((o, i) => fit(c, `${'ABCD'[i]}. ${o}`, w - 56, hh - 20, 44, 22, 700).s));
    return { h: rows * hh + (rows - 1) * gap, draw: y => q.options.forEach((o, i) => { const x = EDGE + (i % cols) * (w + gap), yy = y + Math.floor(i / cols) * (hh + gap); box(c, x, yy, w, hh, '#161f2b', '#2a3646'); const f = fit(c, `${'ABCD'[i]}. ${o}`, w - 56, hh - 20, size, 22, 700); put(c, f, x + 28, yy + (hh - f.h) / 2, '#e6edf3'); }) };
  }
  async function slides(q) {
    let img = null;
    if (q.picture) { img = new Image(); if (/^https/i.test(q.picture)) img.crossOrigin = 'anonymous'; img.src = picture(q); await img.decode(); }
    const [one, a] = base('MR IQ Daily', 'Swipe for the answer');
    const t = fit(a, q.text, WIDE, img ? 150 : 340, img ? 60 : 76, 34, 800);
    if (img) {
      const o = options(a, q, 240), room = LOW - TOP - t.h - o.h - 60, k = Math.min(WIDE / img.width, room / img.height), w = img.width * k, hh = img.height * k;
      let y = TOP + (room - hh) / 2; put(a, t, EDGE, y, '#e6edf3'); y += t.h + 30;
      a.save(); a.beginPath(); a.roundRect(540 - w / 2, y, w, hh, 18); a.clip(); a.drawImage(img, 540 - w / 2, y, w, hh); a.restore(); o.draw(y + hh + 30);
    } else { const o = options(a, q, LOW - TOP - t.h - 48), y = TOP + (LOW - TOP - t.h - 48 - o.h) / 2; put(a, t, EDGE, y, '#e6edf3'); o.draw(y + t.h + 48); }
    const [twoC, b] = base('The answer', 'Play free, link in bio');
    const f = fit(b, `${'ABCD'[q.correct]}. ${q.options[q.correct]}`, WIDE - 72, 190, 60, 36, 800), bh = f.h + 64, head = bh + 48 + 78, w = fit(b, q.why, WIDE, LOW - TOP - head, 54, 28, 500);
    let z = TOP + Math.max(0, LOW - TOP - head - w.h) / 2;
    box(b, EDGE, z, WIDE, bh, '#12301b', '#3fb950'); put(b, f, EDGE + 36, z + 32, '#e6edf3'); z += bh + 48;
    put(b, { lines: ['Why?'], s: 54, weight: 800 }, EDGE, z, '#4fa8e0'); put(b, w, EDGE, z + 78, '#e6edf3');
    // The question gets the newer time, because phones list the newest picture first.
    const now = Date.now(), file = (cv, name, time) => new Promise((ok, no) => cv.toBlob(bl => bl ? ok(new File([bl], name, { type: 'image/jpeg', lastModified: time })) : no(new Error('picture')), 'image/jpeg', .95));
    return Promise.all([file(one, 'mriq-daily-1-question.jpg', now), file(twoC, 'mriq-daily-2-answer.jpg', now - 60000)]);
  }
  L.slides = slides; // lets the checks draw every question's slides
  let urls = [];
  function leaving() { urls.forEach(u => URL.revokeObjectURL(u)); urls = []; }
  async function post(key) {
    leaving(); const real = L.dailyQuestion(questions, key), q = real || questions.find(x => !x.off && !x.problem);
    const isToday = key === today(), move = btn(isToday ? "Show tomorrow's post" : "Back to today's post", 'quiet', () => post(isToday ? L.addDays(key, 1) : today()));
    if (!q) return screen(back('Instagram post'), h('p', {}, 'There are no questions yet.'));
    screen(back('Instagram post'), h('h1', {}, 'Making the pictures...'));
    let files; try { files = await slides(q); } catch (e) { return screen(back('Instagram post'), h('h1', {}, "The picture for this question wouldn't load."), h('p', { class: 'dim' }, `It is No. ${q.id}. Tell Claude in your MR IQ Daily project.`), move); }
    urls = files.map(f => URL.createObjectURL(f));
    const text = L.caption(q), canShare = !!(navigator.canShare && navigator.canShare({ files })), phone = matchMedia('(pointer: coarse)').matches;
    const say = h('p', { class: 'dim small', 'aria-live': 'polite' }, canShare && phone ? 'This copies the caption and opens your share menu. Tap Instagram, check that the question comes first, then paste the caption.' : 'Instagram posts are easiest from your iPhone. On a computer, save the pictures and copy the caption.');
    // Seen on Otis's iPhone 2026-12-22: sent question then answer, Instagram showed the answer first. So the answer is sent first.
    // If Instagram ever changes that, the button under Share turns the order around and the phone remembers it.
    const sending = () => store.questionSentFirst ? files : [...files].reverse();
    const turn = btn('Answer came first? Tap here', 'quiet', () => { store.questionSentFirst = !store.questionSentFirst; save(); turn.textContent = 'Order switched. Tap Share again.'; });
    const go = btn('Share to Instagram', 'main', () => {
      const copied = copy(text); // both must start from this one tap
      navigator.share({ files: sending() }).then(() => copied).then(ok => { say.textContent = ok ? 'The caption is copied. Paste it in Instagram.' : 'Tap Copy caption, then paste it in Instagram.'; }).catch(e => { if (e.name !== 'AbortError') say.textContent = 'The share menu did not open. Press and hold each picture to save it.'; });
    });
    const get = btn('Save both pictures', canShare && phone ? 'quiet' : 'main', () => [1, 0].forEach((n, i) => setTimeout(() => { const f = files[n], a = h('a', { href: urls[n], download: f.name }); document.body.append(a); a.click(); a.remove(); }, i * 400)));
    const cap = btn('Copy caption', 'quiet', async () => { cap.textContent = await copy(text) ? 'Caption copied' : 'Press and hold the caption to copy it'; });
    screen(back(pretty(key)), h('h1', {}, real ? (isToday ? "Today's post is ready" : "Tomorrow's post") : 'This is only a preview'),
      !real && h('p', { class: 'warn' }, 'No questions are in the game yet, so there is no daily question to post. Check some questions and send your choices first.'),
      h('div', { class: 'slides' }, urls.map((u, i) => h('img', { src: u, alt: 'Slide ' + (i + 1) }))),
      real && canShare && phone && go, real && say, real && !phone && get, real && cap, real && canShare && phone && turn,
      real && canShare && phone && h('p', { class: 'dim small' }, 'If Instagram only takes one slide, tap Share again and pick Save 2 Images. Then start a new post in Instagram and tap the question picture first, then the answer.'),
      h('section', { class: 'card' }, h('p', { class: 'dim small' }, 'Caption'), h('p', { class: 'caption' }, text)), move);
  }

  /* ---------- Otis: add a picture ---------- */
  function addPicture() {
    const cv = h('canvas', { id: 'cover', hidden: true }), c = cv.getContext('2d'); let img = null, boxes = [], start = null, live = null;
    const file = h('input', { type: 'file', accept: 'image/*', id: 'p-file' });
    const paint = () => { c.drawImage(img, 0, 0, cv.width, cv.height); c.fillStyle = '#000'; for (const b of boxes.concat(live || [])) c.fillRect(b.x, b.y, b.w, b.h); };
    file.addEventListener('change', async () => {
      const f = file.files[0]; if (!f) return; const u = URL.createObjectURL(f), im = new Image(); im.src = u;
      try { await im.decode(); } catch (e) { say("That file didn't open as a picture."); return; } finally { URL.revokeObjectURL(u); }
      img = im; boxes = []; const k = Math.min(1, 1000 / Math.max(im.width, im.height)); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
      cv.hidden = tools.hidden = form.hidden = false; clean.checked = false; say(''); paint();
    });
    const at = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; };
    cv.addEventListener('pointerdown', e => { start = at(e); cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', e => { if (!start) return; const p = at(e); live = { x: Math.min(p.x, start.x), y: Math.min(p.y, start.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) }; paint(); });
    const end = () => { if (live && live.w > 4 && live.h > 4) boxes.push(live); start = live = null; if (img) paint(); clean.checked = false; };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    const tools = h('div', { class: 'stack', hidden: true }, h('p', { class: 'dim small' }, 'Drag your finger over any words or numbers to cover them with a black box.'), btn('Undo last box', 'quiet', () => { boxes.pop(); paint(); }));
    const field = (id, label, el) => { el.id = id; return h('label', { for: id }, label, el); }, sel = list => h('select', {}, list.map(x => h('option', {}, x)));
    const F = { text: h('input', { value: 'What artifact is this?' }), level: sel(L.LEVELS), topic: sel(L.TOPICS), o: [0, 1, 2, 3].map(() => h('input', {})), correct: sel(['A', 'B', 'C', 'D']), why: h('textarea', { rows: 3 }) };
    F.topic.value = 'Artifacts'; const clean = h('input', { type: 'checkbox', id: 'p-clean' }), msg = h('p', { class: 'warn', 'aria-live': 'polite' }); 
    const say = t => { msg.textContent = t; msg.hidden = !t; }; say('');
    const guard = () => { if (!clean.checked) { say('First check the picture for patient information, then tick the box.'); return false; } return true; };
    const form = h('div', { class: 'stack', hidden: true },
      field('p-text', 'Question', F.text), F.o.map((el, i) => field('p-o' + i, 'Choice ' + 'ABCD'[i], el)), field('p-correct', 'Correct choice', F.correct), field('p-why', 'Why', F.why), field('p-level', 'Level', F.level), field('p-topic', 'Topic', F.topic),
      h('label', { class: 'tick', for: 'p-clean' }, clean, 'I checked the whole picture. It shows no name, date of birth, MRN, accession number, date, or site name.'),
      btn('Save on this phone', 'main', async () => {
        if (!guard()) return; const o = F.o.map(e => e.value.trim()); if (!F.text.value.trim() || o.some(x => !x) || !F.why.value.trim()) return say('Fill in the question, all four choices and the why.');
        const item = { id: 'mine-' + Date.now(), checked: true, level: F.level.value, topic: F.topic.value, text: F.text.value.trim(), options: o, correct: 'ABCD'.indexOf(F.correct.value), why: F.why.value.trim(), link: '', picture: '', data: cv.toDataURL('image/jpeg', .9) };
        try { await db('readwrite', s => s.put(item)); mine.push(item); addPicture(); } catch (e) { say("It didn't save. This phone may be out of room."); }
      }),
      btn('Share the clean picture', 'quiet', () => { if (!guard()) return; cv.toBlob(async bl => { const f = new File([bl], 'mriq-picture.jpg', { type: 'image/jpeg' }); if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch (e) { /* closed the menu */ } } else { const u = URL.createObjectURL(bl), a = h('a', { href: u, download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); } }, 'image/jpeg', .9); }));
    screen(back('Add my own picture'), h('h1', {}, 'Add my own picture'),
      h('p', { class: 'warn' }, 'Before you add it: remove all patient information. That means name, date of birth, MRN, accession number, dates and site name. Also follow your site\'s rules on using images.'),
      field('p-file', 'Pick a picture', file), cv, tools, form, msg,
      h('p', { class: 'dim small' }, 'Saved pictures show up in the image round on this phone only. To put one in the game for everyone, share the clean picture to your MR IQ Daily project and ask for it to be added.'),
      mine.length > 0 && h('h2', {}, 'On this phone'),
      mine.map(m => h('section', { class: 'card' }, h('img', { class: 'pic', src: m.data, alt: '' }), h('strong', {}, m.text), h('p', { class: 'dim small' }, m.options[m.correct]),
        (() => { let sure = false; const b = btn('Remove', 'quiet', async () => { if (!sure) { sure = true; b.textContent = 'Tap again to remove it'; return; } try { await db('readwrite', s => s.delete(m.id)); mine = mine.filter(x => x !== m); addPicture(); } catch (e) { b.textContent = "It didn't delete. Try again."; } }); return b; })())));
  }

  /* ---------- start ---------- */
  let opened = today();
  document.addEventListener('visibilitychange', async () => { if (document.hidden) return; if (today() !== opened) { opened = today(); await refresh(); home(); } });
  if ('serviceWorker' in navigator) {
    // When a newer version of the game arrives, load it right away. Not on the very first visit.
    if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); })).catch(() => {});
  }
  load().then(home);
})();
