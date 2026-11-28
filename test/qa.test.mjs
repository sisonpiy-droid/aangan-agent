import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStream, cleanSplit, verdict, scorecard, decide } from '../lib/qa.js';

const L = parseStream(`[10:00:00] Hi, I want to know about hair fall.
[10:01:30] Hello, welcome to Kesh.
[10:01:35] Is this your first time with us?
[10:01:40] Yes.
[10:01:45] Okay, thank you for coming in.`);
const A = { speakers: ['C', 'R', 'R', 'C', 'R'], customer_type: 'new', asked_about_customer: 'Is this your first time with us?', scalp_test_quote: null, rude_quotes: [] };

test('wait time is computed by code from timestamps, not by the model', () => {
  assert.equal(verdict(L, A).wait_sec, 90);
  assert.equal(verdict(L, A).wait, 'fail'); // standard is 60s
});
test('a quote only counts if the receptionist said it word for word', () => {
  assert.equal(verdict(L, A).attended, 'pass');
  assert.equal(verdict(L, { ...A, asked_about_customer: 'Have you had any treatment before?' }).attended, 'fail'); // invented quote
  assert.equal(verdict(L, { ...A, asked_about_customer: 'Yes.' }).attended, 'fail'); // said by the customer
});
test('scalp test is required for new and repeat, not for unclear', () => {
  assert.equal(verdict(L, A).scalp_test, 'fail');
  assert.equal(verdict(L, { ...A, customer_type: 'repeat' }).scalp_test, 'fail');
  assert.equal(verdict(L, { ...A, customer_type: 'unclear' }).scalp_test, 'na');
  assert.equal(verdict(L, { ...A, scalp_test_quote: 'Hello, welcome to Kesh.' }).scalp_test, 'pass');
});
test('tone fails only on a verified rude line', () => {
  assert.equal(verdict(L, A).tone, 'pass');
  assert.equal(verdict(L, { ...A, rude_quotes: ['Go away'] }).tone, 'pass'); // not in the recording, ignored
  assert.equal(verdict(L, { ...A, rude_quotes: ['Okay, thank you for coming in.'] }).tone, 'fail');
});
test('bad speaker labels give no verdicts instead of guesses', () => {
  const v = verdict(L, { ...A, speakers: ['C', 'R'] });
  assert.deepEqual([v.wait, v.tone], ['na', 'na']);
});
test('the split must tile the stream exactly', () => {
  assert.deepEqual(cleanSplit([{ start: 0, end: 1 }, { start: 2, end: 4, is_phone_call: true }], 5).map(x => [x.start, x.end, x.is_phone_call]), [[0, 1, false], [2, 4, true]]);
  assert.equal(cleanSplit([{ start: 0, end: 1 }, { start: 3, end: 4 }], 5).at(-1).unsplit, true); // a gap is never silently dropped
});
test('scorecard ranks the most-failed standard first and carries verbatims', () => {
  const card = scorecard([{ id: 'a', verdict: verdict(L, A) }, { id: 'b', verdict: verdict(L, { ...A, scalp_test_quote: 'Hello, welcome to Kesh.' }) }]);
  assert.equal(card.standards[0].failed >= card.standards.at(-1).failed, true);
  assert.ok(card.standards.find(s => s.key === 'wait').verbatims[0].text.includes('90s'));
});

test('decisions come from verdicts: tone first, then missed scalp test, then coaching, else all good', () => {
  const good = verdict(L, { ...A, scalp_test_quote: 'Hello, welcome to Kesh.' });
  assert.equal(decide({ ...good, wait: 'pass', wait_sec: 5 }).decision, 'ALL_GOOD');
  assert.equal(decide({ ...good, wait: 'pass', tone: 'fail' }).decision, 'MANAGER_REVIEW');
  assert.equal(decide({ ...good, wait: 'pass', scalp_test: 'fail', attended: 'fail' }).decision, 'CALL_BACK');
  assert.equal(decide({ ...good, wait: 'fail' }).decision, 'COACH');
  assert.deepEqual(decide({ ...good, wait: 'fail', wait_sec: 90 }).why, ['waited 90s']);
});
