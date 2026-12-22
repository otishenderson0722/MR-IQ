/* MR IQ Daily: rules with no screen code, so they can be checked on their own.
   Used by app.js and by checks/daily-checks.cjs. */
(function (root) {
  'use strict';
  const LEVELS = ['Student', 'New tech', 'Seasoned'];
  const TOPICS = ['Safety', 'Artifacts', 'Sequences and contrast', 'Physics', 'Anatomy', 'Protocols'];

  // "12/25/2026", "12/25/26" or "2026-12-25" become "2026-12-25". Anything else is ignored.
  function readDate(s) {
    s = String(s || '').trim();
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/), y, mo, d;
    if (m) [, y, mo, d] = m;
    else if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/))) { [, mo, d, y] = m; if (y.length === 2) y = '20' + y; }
    else return '';
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  // One row of questions.json becomes one question. A row with a missing piece gets a "problem" and is never shown to players.
  function toQuestion(r) {
    const find = (list, v) => list.find(x => x.toLowerCase() === String(v || '').trim().toLowerCase()) || '';
    const mark = String(r['Checked?'] || '').trim().toLowerCase();
    const q = {
      id: String(r['No.'] || '').trim(), checked: mark === 'yes', off: /^don.?t use$/.test(mark),
      level: find(LEVELS, r.Level), topic: find(TOPICS, r.Topic), text: r.Question || '',
      options: [r.A, r.B, r.C, r.D].map(x => String(x || '').trim()),
      correct: 'ABCD'.indexOf(String(r.Correct || '').trim().toUpperCase() || '?'),
      why: r.Why || '', link: r.Link || '', picture: r.Picture || '', date: readDate(r['Daily date']), note: r['Note for Otis'] || ''
    };
    const missing = [];
    if (!q.id) missing.push('No.'); if (!q.level) missing.push('Level'); if (!q.topic) missing.push('Topic');
    if (!q.text) missing.push('Question'); if (q.options.some(o => !o)) missing.push('A, B, C or D');
    if (q.correct < 0) missing.push('Correct'); if (!q.why) missing.push('Why');
    q.problem = missing.length ? 'Missing: ' + missing.join(', ') : '';
    return q;
  }
  function toQuestions(rows) {
    const seen = new Set();
    return rows.filter(r => r.Question || r['No.']).map(toQuestion).map(q => {
      if (q.id && seen.has(q.id)) q.problem = 'The No. is used twice';
      seen.add(q.id); return q;
    });
  }
  const live = qs => qs.filter(q => q.checked && !q.off && !q.problem);

  const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function addDays(key, n) { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n, 12)); }

  function hash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }
  // The same day and the same list always give the same question, on every phone.
  // A date typed in Daily date wins. Otherwise the game walks from the first day to this one. Each day every
  // question gets a score, and the top one that was not used in the last few weeks is picked.
  const FIRST_DAY = '2026-12-20';
  function dailyQuestion(qs, key) {
    const list = live(qs); if (!list.length) return null;
    const pinned = list.find(q => q.date === key); if (pinned) return pinned;
    const free = list.filter(q => !q.date), pool = free.length ? free : list;
    const rest = Math.min(30, Math.floor(pool.length / 2)), used = [];
    let day = key < FIRST_DAY ? key : FIRST_DAY, pick;
    for (;; day = addDays(day, 1)) {
      const recent = new Set(rest ? used.slice(-rest) : []); let top = -1;
      for (const q of pool) {
        if (recent.has(q.id)) continue;
        const n = hash(day + '|' + q.id);
        if (n > top || (n === top && q.id < pick.id)) { top = n; pick = q; }
      }
      if (day === key) return pick;
      used.push(pick.id);
    }
  }

  // Streak counts days played, right or wrong. days = { "2026-12-22": {...} }
  function streak(days, today) {
    let k = days[today] ? today : addDays(today, -1), now = 0;
    while (days[k]) { now++; k = addDays(k, -1); }
    let best = 0, run = 0, prev = '';
    for (const d of Object.keys(days).sort()) { run = prev && addDays(prev, 1) === d ? run + 1 : 1; best = Math.max(best, run); prev = d; }
    return { now, best };
  }

  // Changes when the words, answer or picture change, so an approval only ever counts for what Otis actually read.
  const stamp = q => hash(JSON.stringify([q.level, q.topic, q.text, q.options, q.correct, q.why, q.picture])).toString(36);
  function reviewText(qs, picks) {
    const of = p => qs.filter(q => !q.checked && !q.off && picks[q.id] && picks[q.id].pick === p), ids = p => of(p).map(q => q.id).join(', ');
    const out = ['MR IQ Daily: my question choices'];
    if (ids('yes')) out.push('', 'RIGHT, USE IT: ' + ids('yes'));
    if (ids('no')) out.push('', "DON'T USE: " + ids('no'));
    if (ids('change')) out.push('', 'NEEDS A CHANGE:', ...of('change').map(q => `No. ${q.id}: ${picks[q.id].note.replace(/\s+/g, ' ')}`));
    const all = qs.filter(q => !q.checked && !q.off && picks[q.id]).map(q => q.id + stamp(q)).join('|');
    return out.concat('', 'Check code: ' + hash(all).toString(36)).join('\n');
  }

  const APP = '../';
  const practice = (preset, extra) => APP + '#practice&preset=' + encodeURIComponent(preset) + (extra || '');
  const LINKS = {
    'mr iq': ['Open MR IQ', APP], 'te guide': ['See what TE does', APP + 'te-guide.html'], 'tr guide': ['See the TR cheat sheet', APP + 'tr-cheat-sheet.html'],
    'practice t1': [0, practice('T1 SE')], 'practice t2': [0, practice('T2 FSE')], 'practice t2 long te': [0, practice('T2 FSE', '&TE=120')],
    'practice pd': [0, practice('PD FSE')], 'practice flair': [0, practice('T2 FLAIR')], 'practice stir': [0, practice('STIR')], 'practice gre': [0, practice('T2* GRE')]
  };
  for (const [k, v] of Object.entries({ wrap: 'wrap', motion: 'motion', metal: 'metal', 'chemical shift': 'chem', gibbs: 'gibbs', zipper: 'zipper', flow: 'flow', 'fat sat': 'fatsat' }))
    LINKS['artifact ' + k] = ['See the artifact fix', APP + 'artifact-fixes.html#' + v];
  function linkFor(q) {
    const s = String(q.link || '').trim();
    if (/^https:\/\//i.test(s)) return { label: 'Learn more', url: s };
    const hit = LINKS[s.toLowerCase()] || LINKS['mr iq'];
    return { label: hit[0] || 'Try it in the practice console', url: hit[1] };
  }

  const TAGS = { Safety: '#MRISafety', Artifacts: '#MRIArtifacts', 'Sequences and contrast': '#MRISequences', Physics: '#MRIPhysics', Anatomy: '#MRIAnatomy', Protocols: '#MRIProtocols' };
  function caption(q) {
    return `MR IQ Daily: ${q.text}\n\n${q.options.map((o, i) => 'ABCD'[i] + '. ' + o).join('\n')}\n\nComment your answer, then swipe to see if you got it.\n\nPlay a new MRI question every day, free. Link in bio.\n\n#MRI #MRITech #RadTech #MRIStudent #RadiologicTechnologist #Radiology ${TAGS[q.topic] || ''} #MRIQ`;
  }
  const api = { LEVELS, TOPICS, stamp, reviewText, readDate, toQuestions, live, dayKey, addDays, dailyQuestion, streak, linkFor, LINKS, caption };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MRIQDaily = api;
})(this);
