// Reception QA: a raw, unlabelled store recording -> separate interactions -> who said what ->
// audit verdicts -> store scorecard. Same split of duties as the Aangan front desk:
// the model only READS (segments, labels speakers, quotes evidence); code DECIDES every verdict,
// and a quote only counts as evidence if it appears word for word in a line the receptionist said.

export const STANDARDS = { // ASSUMED stand-ins for a store's reception standards: swap in the real ones.
  maxWaitSec: 60, // a customer is acknowledged within a minute
};

const norm = s => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
const secs = hms => { const [h, m, s] = hms.split(':').map(Number); return h * 3600 + m * 60 + s; };

export function parseStream(raw) {
  return raw.split('\n').map(l => l.trim()).filter(Boolean).map((l, i) => {
    const m = l.match(/^\[(\d\d:\d\d:\d\d)\]\s*(.*)$/);
    return { n: i, ts: m ? m[1] : null, sec: m ? secs(m[1]) : null, text: m ? m[2] : l };
  });
}

// ---- model calls (reads only) ----
async function gemini(prompt) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set');
  const model = process.env.GEMINI_MODEL || 'gemini-3.6-flash';
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } }),
    });
    if (res.status === 429 || res.status >= 500) { if (attempt < 4) { await new Promise(r => setTimeout(r, 1500 * (attempt + 1))); continue; } }
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    return JSON.parse(data.candidates?.[0]?.content?.parts?.map(p => p.text ?? '').join('') ?? '{}');
  }
}

const SPLIT = `Below is ONE continuous recording of a hair-treatment store's reception desk, one line per utterance, numbered, with timestamps and NO speaker labels. It contains many separate customer interactions back to back, plus some phone calls the receptionist took (only the receptionist is heard, one side of a call).
Split it into separate interactions. Every line belongs to exactly one interaction, in order, no gaps. A new interaction starts when a different person starts talking to the receptionist. Mark is_phone_call true when only the receptionist is heard talking to someone who is not in the store.
Return JSON: {"interactions":[{"start":<first line number>,"end":<last line number>,"is_phone_call":<bool>}]}`;

const AUDIT = `Below is ONE interaction at a hair-treatment store reception, numbered lines, no speaker labels. Roles: the RECEPTIONIST works at the store; the CUSTOMER is the visitor.
Return JSON with exactly:
"speakers": array with one entry per line, in order, "R" (receptionist) or "C" (customer)
"customer_type": "new" (first visit) | "repeat" (has visited or is on a treatment already) | "unclear"
"asked_about_customer": the receptionist's line that asked the customer what they need, their problem or their history, copied EXACTLY, or null
"scalp_test_quote": the receptionist's line that offers, recommends or pushes the scalp test (or the repeat scalp test), copied EXACTLY, or null
"rude_quotes": array of receptionist lines that are dismissive, impatient or rude, copied EXACTLY ([] if none)
"customer_ask": what the customer came for, in one short plain sentence of at most 14 words
Never paraphrase a quote. Use null or [] if nothing fits.`;

export const splitStream = async (lines, ask = gemini) => {
  const out = await ask(`${SPLIT}\n\n${lines.map(l => `${l.n} [${l.ts}] ${l.text}`).join('\n')}`);
  return cleanSplit(out.interactions, lines.length);
};

export const auditOne = async (lines, ask = gemini) =>
  ask(`${AUDIT}\n\n${lines.map((l, i) => `${i} ${l.text}`).join('\n')}`);

// the trust boundary for the split: must tile the stream exactly, else fall back to one block per gap
export function cleanSplit(list, total) {
  const out = []; let at = 0;
  for (const x of [...(Array.isArray(list) ? list : [])].sort((a, b) => a.start - b.start)) {
    const s = Number(x.start), e = Number(x.end);
    if (!Number.isInteger(s) || !Number.isInteger(e) || s !== at || e < s || e >= total) continue;
    out.push({ start: s, end: e, is_phone_call: x.is_phone_call === true });
    at = e + 1;
  }
  if (at < total) out.push({ start: at, end: total - 1, is_phone_call: false, unsplit: true });
  return out;
}

// ---- code decides ----
export function verdict(lines, a) {
  const sp = Array.isArray(a?.speakers) && a.speakers.length === lines.length ? a.speakers.map(x => (x === 'R' ? 'R' : 'C')) : null;
  const spoken = who => (sp ? lines.filter((_, i) => sp[i] === who) : []);
  const staff = spoken('R'), cust = spoken('C');
  // a quote counts only if it is, word for word, a line the receptionist said
  const proof = q => (typeof q === 'string' && q.trim() ? staff.find(l => norm(l.text) === norm(q) || norm(l.text).includes(norm(q))) ?? null : null);
  const type = ['new', 'repeat'].includes(a?.customer_type) ? a.customer_type : 'unclear';

  const firstC = cust[0], firstR = staff[0];
  const wait = firstC && firstR && firstC.sec != null && firstR.sec != null ? Math.max(0, firstR.sec - firstC.sec) : null;
  const asked = proof(a?.asked_about_customer), pushed = proof(a?.scalp_test_quote);
  const rude = (Array.isArray(a?.rude_quotes) ? a.rude_quotes : []).map(proof).filter(Boolean);
  const pf = ok => (ok === null ? 'na' : ok ? 'pass' : 'fail');
  return {
    customer_type: type, speakers: sp, wait_sec: wait,
    wait: pf(wait == null ? null : wait <= STANDARDS.maxWaitSec),
    attended: pf(type === 'new' ? !!asked : null),
    scalp_test: pf(type === 'unclear' ? null : !!pushed),
    tone: pf(sp ? rude.length === 0 : null),
    evidence: {
      opening: firstC?.text ?? null, first_reply: firstR?.text ?? null,
      asked: asked?.text ?? null, scalp_test: pushed?.text ?? null, rude: rude.map(l => l.text),
      closing: staff.at(-1)?.text ?? null,
      ask: typeof a?.customer_ask === 'string' ? a.customer_ask.trim().slice(0, 140) : null,
    },
  };
}

// What we decide about each in-store enquiry, from the verdicts only (code, never the model).
// Like Aangan's statuses: one decision, the reasons, and who does what next.
export function decide(v) {
  const why = [];
  if (v.tone === 'fail') why.push('dismissive tone');
  if (v.scalp_test === 'fail') why.push('scalp test not pushed');
  if (v.attended === 'fail') why.push('new customer not asked what they need');
  if (v.wait === 'fail') why.push(`waited ${v.wait_sec}s`);
  if (v.tone === 'fail') return { decision: 'MANAGER_REVIEW', next: 'Store manager listens to this interaction and speaks to the receptionist', why };
  if (v.scalp_test === 'fail') return { decision: 'CALL_BACK', next: 'Hair coach calls the customer to offer the scalp test they were not offered', why };
  if (why.length) return { decision: 'COACH', next: 'Receptionist coaching note: ' + (v.attended === 'fail' ? 'ask a new customer what they need before anything else' : 'acknowledge customers within a minute'), why };
  return { decision: 'ALL_GOOD', next: 'No action. Meets every reception standard', why };
}

export function scorecard(items) { // items: [{id, verdict}]
  const std = {
    wait: 'Customer attended within a minute', attended: 'New customer attended to properly',
    scalp_test: 'Scalp test pushed (new and repeat)', tone: 'Tone: no dismissive or rude lines',
  };
  const rows = Object.entries(std).map(([k, label]) => {
    const app = items.filter(i => i.verdict[k] !== 'na'), fails = app.filter(i => i.verdict[k] === 'fail');
    const quote = i => k === 'wait' ? `${i.verdict.evidence.opening} → (${i.verdict.wait_sec}s later) ${i.verdict.evidence.first_reply}`
      : k === 'attended' ? i.verdict.evidence.first_reply : k === 'tone' ? i.verdict.evidence.rude[0] : i.verdict.evidence.closing;
    return { key: k, label, checked: app.length, failed: fails.length, passRate: app.length ? +((1 - fails.length / app.length) * 100).toFixed(1) : null,
      verbatims: fails.slice(0, 3).map(i => ({ interaction: i.id, text: quote(i) })) };
  });
  return { interactions: items.length, standards: rows.sort((a, b) => b.failed - a.failed) };
}
