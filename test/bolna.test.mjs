// Bolna adapter, using the execution payload from www.bolna.ai/docs/post-call/execution-payload.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

for (const k of ['SUPABASE_URL', 'HUBSPOT_SERVICE_KEY', 'TELEGRAM_BOT_TOKEN', 'CALENDLY_EVENT_URL_RESIDENTIAL']) delete process.env[k];
Object.assign(process.env, { QUIET: '1', BOLNA_WEBHOOK_SECRET: 'bolna-test-secret' });

const { parseTranscript, toCall, isOutbound, isFinal } = await import('../lib/bolna.js');
const { handleBolnaEvent, POST } = await import('../api/call-ended.js');
const { normalize } = await import('../lib/extract.js');
const store = await import('../lib/store.js');

const fixtures = Object.fromEntries(JSON.parse(readFileSync(new URL('./leads.json', import.meta.url))).map(c => [c.id, c.lead]));
const as = id => ({ extractFn: async () => ({ lead: normalize(fixtures[id]), tokens: { in: 0, out: 0 } }) });

// The T01 call as Bolna sends it ("assistant:" / "user:" lines).
const T01_TEXT = `assistant: Hello, Aangan Studio. How can I help you today?
user: Hi, I'm Priya. We have a 3BHK in Kothrud — Dahanukar Colony. We want to redo the whole thing — kitchen, living room, both bedrooms.
assistant: That sounds like a complete redesign. How big is the apartment?
user: About 1,400 sq ft carpet.
assistant: When would you need the project complete?
user: We'd like to be done by March. We're in no rush.`;
const exec = (id, transcript, extra = {}) => ({
  id, agent_id: 'a1', status: 'completed', termination_reason: 'user_hangup', conversation_duration: 252, user_number: '+919000000001',
  created_at: '2026-09-02T04:52:50+00:00', initiated_at: '2026-09-02T04:53:00', transcript, summary: 'Enquiry.',
  extracted_data: { name: 'Priya', preferred_time: 'weekday evenings' },
  telephony_data: { from_number: '+919000000001', to_number: '+918000000000', call_type: 'inbound', recording_url: `https://api.bolna.ai/recordings/call/${id}` }, ...extra });
const req = (body, key) => new Request(`http://x/api/call-ended${key ? `?key=${key}` : ''}`, { method: 'POST', body: JSON.stringify(body) });

test('transcript text → AGENT/CALLER lines (user → CALLER, wrapped lines joined)', () => {
  const t = parseTranscript(T01_TEXT);
  assert.equal(t.length, 6);
  assert.deepEqual(t[0], { role: 'AGENT', text: 'Hello, Aangan Studio. How can I help you today?' });
  assert.equal(t[1].role, 'CALLER');
  assert.equal(t[3].text, 'About 1,400 sq ft carpet.');
  assert.deepEqual(parseTranscript('assistant: Hi\n user: Hello there\ncontinued'), [{ role: 'AGENT', text: 'Hi' }, { role: 'CALLER', text: 'Hello there continued' }]);
  assert.deepEqual(parseTranscript(null), []);
});

test('toCall: seconds, extracted_data → collectedData, caller ID, recording, naive initiated_at read as UTC', () => {
  const c = toCall(exec('b1', T01_TEXT));
  assert.deepEqual([c.id, c.fromNumber, c.durationSec, c.createdAt], ['b1', '+919000000001', 252, '2026-09-02T04:53:00.000Z']);
  assert.equal(c.collectedData.preferred_time, 'weekday evenings');
  assert.match(c.recordingUrl, /b1$/);
  assert.equal(c.summary, 'Enquiry.');
  // Agent-only transcript = a failed/dropped call.
  assert.deepEqual(toCall(exec('b2', 'assistant: Hello, Aangan Studio.')).transcript, []);
});

test('only terminal statuses run the pipeline; outbound is ignored', () => {
  assert.equal(isFinal({ status: 'completed' }), true);
  assert.equal(isFinal({ status: 'in-progress' }), false);
  assert.equal(isOutbound({ telephony_data: { call_type: 'outbound' } }), true);
  assert.equal(isOutbound(exec('x', '')), false);
});

test('webhook URL key: missing or wrong → 401; right → accepted', async () => {
  const ev = exec('k1', T01_TEXT, { status: 'ringing' });
  assert.equal((await POST(req(ev))).status, 401);
  assert.equal((await POST(req(ev, 'wrong'))).status, 401);
  const ok = await POST(req(ev, 'bolna-test-secret'));
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { logged: 'ringing' });
});

test('completed call → qualified lead with the caller ID and Bolna extractions', async () => {
  const r = await handleBolnaEvent(exec('b100', T01_TEXT, { user_number: '+919000000100', telephony_data: { from_number: '+919000000100', call_type: 'inbound' } }), as('T01'));
  assert.equal(r.status, 'QUALIFIED');
  const row = await store.findLead({ id: r.lead });
  assert.deepEqual([row.phone, row.duration_sec, row.call_ids[0]], ['+919000000100', 252, 'b100']);
  assert.equal(row.lead.preferred_slot, 'weekday evenings'); // from Bolna's extractions when Gemini found none
  assert.equal(row.transcript[1].role, 'CALLER');
});

test('non-final deliveries are only logged; duplicate completed → processed once', async () => {
  const mid = await handleBolnaEvent(exec('b101', '', { status: 'in-progress', user_number: '+919000000101', telephony_data: { from_number: '+919000000101', call_type: 'inbound' } }));
  assert.deepEqual(mid, { logged: 'in-progress' });
  const ev = exec('b101', T01_TEXT, { user_number: '+919000000101', telephony_data: { from_number: '+919000000101', call_type: 'inbound' } });
  const a = await handleBolnaEvent(ev, as('T01'));
  const b = await handleBolnaEvent(ev, as('T01'));
  assert.ok(a.lead);
  assert.deepEqual(b, { lead: null, status: 'duplicate' });
});

test('dropped inbound call (caller said nothing) with caller ID → call-back review', async () => {
  const r = await handleBolnaEvent(exec('b102', 'assistant: Hello, Aangan Studio. How can I help you today?', { conversation_duration: 4, user_number: '+919000000102', telephony_data: { from_number: '+919000000102', call_type: 'inbound' } }));
  const row = await store.findLead({ id: r.lead });
  assert.deepEqual([row.status, row.reasons, row.phone], ['NEEDS_REVIEW', ['CALL_FAILED_CALL_BACK'], '+919000000102']);
});

test('outbound calls are not treated as enquiries', async () => {
  assert.deepEqual(await handleBolnaEvent(exec('o1', T01_TEXT, { telephony_data: { call_type: 'outbound' } })), { ignored: 'outbound' });
});
