// Applies the choices Otis pasted from the game to daily/questions.json.
//   node checks/daily-review.cjs choices.txt          shows what would change
//   node checks/daily-review.cjs choices.txt --save   writes it
// The check code must match, which proves Otis approved the exact words that are in the list now.
const fs = require('fs'), path = require('path'), L = require('../daily/logic.js');
const file = path.join(__dirname, '../daily/questions.json'), text = fs.readFileSync(process.argv[2], 'utf8').replace(/[\u2018\u2019]/g, "'");
const rows = JSON.parse(fs.readFileSync(file)), qs = L.toQuestions(rows), picks = {};
const list = re => { const m = text.match(re); return m ? m[1].split(',').map(s => s.trim()).filter(Boolean) : []; };
for (const id of list(/^\s*RIGHT, USE IT:\s*([\d, ]+)/m)) picks[id] = { pick: 'yes', note: '' };
for (const id of list(/^\s*DON'T USE:\s*([\d, ]+)/m)) picks[id] = { pick: 'no', note: '' };
for (const m of text.matchAll(/^\s*No\. (\d+): (.+)$/gm)) picks[m[1]] = { pick: 'change', note: m[2].trim() };
const code = (text.match(/Check code: (\w+)/) || [])[1], mine = (L.reviewText(qs, picks).match(/Check code: (\w+)/) || [])[1];
if (!code || code !== mine) { console.error(`STOP: check code is ${code}, expected ${mine}. The list changed since Otis read it, or part of the message is missing. Nothing was saved.`); process.exit(1); }
// New questions can change which one comes up today. Players may have seen today's already, so it stays the same.
const today = process.env.TODAY || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Phoenix' }).format(new Date()), before = L.dailyQuestion(qs, today);
const count = { yes: 0, no: 0, change: 0 };
for (const r of rows) { const p = picks[r['No.']]; if (!p) continue; count[p.pick]++; if (p.pick === 'yes') r['Checked?'] = 'Yes'; if (p.pick === 'no') r['Checked?'] = "Don't use"; if (p.pick === 'change') console.log(`Change No. ${r['No.']}: ${p.note}`); }
const after = L.dailyQuestion(L.toQuestions(rows), today);
if (before && after && before.id !== after.id) { const [y, m, d] = today.split('-').map(Number); rows.find(r => r['No.'] === before.id)['Daily date'] = `${m}/${d}/${y}`; console.log(`Question ${before.id} stays as today's daily question (${today}).`); }
console.log(count);
if (process.argv.includes('--save')) { fs.writeFileSync(file, JSON.stringify(rows, null, 0).replace(/^\[\{/, '[\n{').replace(/\},\{/g, '},\n{').replace(/\}\]$/, '}\n]\n')); console.log('Saved. Questions that need a change are still hidden from players.'); }
