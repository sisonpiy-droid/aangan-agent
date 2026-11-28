// npm run qa: raw recording -> split -> audit -> scorecard, then checks it against the manual-audit answer key.
// Writes public/qa-result.json, which the /qa.html page shows. (Synthetic demo data, see data/qa/.)
import { readFileSync, writeFileSync } from 'node:fs';
import { parseStream, splitStream, auditOne, verdict, scorecard, decide } from '../lib/qa.js';

const rd = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const lines = parseStream(rd('../data/qa/raw-transcript.txt'));
const key = JSON.parse(rd('../data/qa/manual-audit.json'));
const roster = JSON.parse(rd('../data/qa/roster.json')).shifts;
const whoWas = ts => roster.find(s => ts >= s.from && ts < s.to)?.name ?? null; // from the shift roster, not from the audio

const blocks = await splitStream(lines);
const pool = async (xs, n, f) => { const out = new Array(xs.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < xs.length) { const k = i++; out[k] = await f(xs[k], k); } })); return out; };

const items = await pool(blocks, 5, async (b, k) => {
  const ls = lines.slice(b.start, b.end + 1);
  const base = { id: `P${String(k + 1).padStart(2, '0')}`, start: b.start, end: b.end, phone_call: b.is_phone_call, receptionist: whoWas(ls[0].ts), lines: ls.map(l => ({ ts: l.ts, text: l.text })) };
  if (b.is_phone_call) return base;
  const v = verdict(ls, await auditOne(ls));
  return { ...base, verdict: v, ...decide(v) };
});

const audited = items.filter(i => !i.phone_call && i.verdict);
const card = scorecard(audited);

// ---- compare with the manual audit ----
const truthOf = new Map(key.interactions.map(t => [t.id, t]));
const lineTruth = key.lines;
const majority = (b) => { const c = {}; for (let n = b.start; n <= b.end; n++) c[lineTruth[n].id] = (c[lineTruth[n].id] ?? 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1])[0][0]; };
const trueBounds = new Set(key.interactions.map(t => { const ns = lineTruth.map((l, n) => (l.id === t.id ? n : -1)).filter(n => n >= 0); return `${ns[0]}-${ns.at(-1)}`; }));
const splitOk = items.filter(i => trueBounds.has(`${i.start}-${i.end}`)).length;
let spkOk = 0, spkAll = 0;
const m = { wait: [0, 0], attended: [0, 0], scalp_test: [0, 0], tone: [0, 0], type: [0, 0] };
const phoneOk = items.filter(i => i.phone_call === (truthOf.get(majority(i))?.kind === 'phone_call')).length;
for (const it of audited) {
  const t = truthOf.get(majority(it));
  if (!t || t.kind === 'phone_call') continue;
  it.verdict.speakers?.forEach((s, j) => { spkAll++; if (s === (lineTruth[it.start + j].who === 'RECEPTIONIST' ? 'R' : 'C')) spkOk++; });
  const want = { wait: t.wait_sec <= 60 ? 'pass' : 'fail', attended: t.kind === 'new' ? (t.attended_properly ? 'pass' : 'fail') : 'na', scalp_test: t.scalp_test_pushed ? 'pass' : 'fail', tone: t.rude_line ? 'fail' : 'pass' };
  for (const k of Object.keys(want)) { m[k][1]++; if (it.verdict[k] === want[k]) m[k][0]++; }
  m.type[1]++; if (it.verdict.customer_type === t.kind) m.type[0]++;
}
const pct = ([a, b]) => (b ? +((a / b) * 100).toFixed(1) : null);
const agreement = {
  note: 'Answer key is synthetic, generated with the recording (scripts/qa-generate.mjs). It shows the pipeline works; it is not a claim about real store data.',
  conversations: audited.length,
  interactions_split: { correct: splitOk, of: key.interactions.length },
  phone_calls_set_aside: { correct: phoneOk, of: items.length },
  speaker_labels: pct([spkOk, spkAll]),
  verdicts: Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { agree: v[0], of: v[1], pct: pct(v) }])),
};
const out = { roster, generated: new Date().toISOString(), model: process.env.GEMINI_MODEL || 'gemini-3.6-flash', scorecard: card, agreement, interactions: items };
writeFileSync(new URL('../public/qa-result.json', import.meta.url), JSON.stringify(out));
console.log(JSON.stringify({ scorecard: card.standards.map(s => [s.key, s.failed + '/' + s.checked]), agreement }, null, 1));
