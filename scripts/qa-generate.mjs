// Builds a SYNTHETIC store recording for the Reception QA demo: one continuous stream with timestamps
// and no speaker labels (like a real store recording), plus the manual-audit answer key it was built from.
// Not real store data. Seeded, so the same files come out every time.
import { writeFileSync, mkdirSync } from 'node:fs';

let seed = 20261129;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = a => a[Math.floor(rnd() * a.length)];
const chance = p => rnd() < p;

const OPEN_NEW = ['Hi, I saw your board outside. What is this about?', 'Hello, my friend told me you treat hair fall. Can I ask something?', "I'm losing a lot of hair these days, is this the Kesh store?", 'Hi, I want to know about your hair treatment.'];
const OPEN_REPEAT = ["Hi, I'm here for my follow-up. I started the kit three months ago.", 'Hello, I was here in August, I came to show my progress.', "Hi, I've been using the medicines for two months, wanted to check how it is going."];
const GREET = ['Good afternoon, welcome to Kesh.', 'Hello, welcome to Kesh.', 'Hi, welcome, please come in.'];
const ASK_NEW = ['Is this your first time with us?', 'Have you taken any hair treatment before?', 'May I know what hair problem you are facing?'];
const ANSWER_NEW = ['No, first time. Hair fall has been bad since the summer.', "First time. My hair is thinning at the front and it worries me.", 'Not with Kesh. I tried oils and shampoos but nothing helped.'];
const PUSH_NEW = ['The best first step is our scalp test. It takes ten minutes and tells us your hair stage. Shall I book it now?', 'We start with a free scalp test, it shows the cause of your hair fall. Can I take you through it right now?', 'Before any plan we do a scalp test here in the store. Please come, let me start it for you.'];
const PUSH_REPEAT = ['Since it has been a while, please take your repeat scalp test today so the coach can see your progress.', 'You are due for the repeat scalp test. It takes ten minutes, shall we do it now?', 'Let us do your repeat scalp test now, then the doctor can adjust your plan.'];
const NO_PUSH_REPLY = ['Alright, the coach number is printed on the box if you need it.', 'Sure, you can pick the products up at the counter.', 'Okay, noted. Thank you for coming in.', 'Fine, the details are on our website whenever you want to read them.'];
const CUST_THANKS = ['Okay, thanks.', 'Sure, let me think about it.', 'Yes please, let us do it.', 'Okay, I will do the test now.', 'Alright, thank you.'];
const RUDE = ["I already told you, read the board. Why are you asking me again?", "Don't waste my time, I'm busy. Ask somebody else.", "Everyone asks the same silly thing. Just look at the website.", "I have no time for this, come back later."];
const PHONE_STAFF = [
  ['Hello, Kesh store. Yes madam, I am the receptionist.', 'Your appointment is at four o clock today, yes.', 'Please come ten minutes early. Thank you, bye.'],
  ['Hello, Kesh. Yes sir, the coach will call you back.', 'No, I cannot say that on the phone, please visit the store.', 'Okay, thank you, bye.'],
  ['Kesh store, good evening. Yes, the courier was sent yesterday.', 'It should reach you in two days. Anything else? Thank you.'],
];

const lines = [];     // {t, who, text, id}
const truth = [];     // answer key per interaction
let clock = 10 * 3600 + 5 * 60; // 10:05:00
const stamp = s => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`; };
const say = (who, text, id) => { clock += 4 + Math.floor(rnd() * 9); lines.push({ t: clock, who, text, id }); };

const N = 46;
for (let i = 1; i <= N; i++) {
  const id = `I${String(i).padStart(2, '0')}`;
  clock += 20 + Math.floor(rnd() * 120); // quiet gap between interactions
  if (chance(0.13)) { // a phone call: only the receptionist is heard
    for (const l of pick(PHONE_STAFF)) say('RECEPTIONIST', l, id);
    truth.push({ id, kind: 'phone_call' });
    continue;
  }
  const repeat = chance(0.35);
  const wait = chance(0.3) ? 70 + Math.floor(rnd() * 120) : Math.floor(rnd() * 45); // seconds before staff reply
  const asked = chance(0.8), pushed = chance(0.65), rude = chance(0.18);
  say('CUSTOMER', pick(repeat ? OPEN_REPEAT : OPEN_NEW), id);
  clock += wait;
  const firstStaffAt = clock;
  lines.push({ t: clock, who: 'RECEPTIONIST', text: pick(GREET), id });
  const row = { id, kind: repeat ? 'repeat' : 'new', speakers: {}, wait_sec: firstStaffAt - lines.find(l => l.id === id).t, scalp_test_pushed: pushed, rude_line: null };
  if (!repeat) {
    if (asked) { say('RECEPTIONIST', pick(ASK_NEW), id); say('CUSTOMER', pick(ANSWER_NEW), id); }
    row.attended_properly = asked;
  }
  if (rude) { const r = pick(RUDE); say('RECEPTIONIST', r, id); row.rude_line = r; }
  say('RECEPTIONIST', pushed ? pick(repeat ? PUSH_REPEAT : PUSH_NEW) : pick(NO_PUSH_REPLY), id);
  say('CUSTOMER', pushed ? pick(CUST_THANKS.slice(2)) : pick(CUST_THANKS.slice(0, 2).concat(CUST_THANKS[4])), id);
  truth.push(row);
}

const raw = lines.map(l => `[${stamp(l.t)}] ${l.text}`).join('\n') + '\n';
mkdirSync(new URL('../data/qa/', import.meta.url), { recursive: true });
writeFileSync(new URL('../data/qa/raw-transcript.txt', import.meta.url), raw);
const answer = lines.map(l => ({ t: stamp(l.t), who: l.who, id: l.id }));
writeFileSync(new URL('../data/qa/manual-audit.json', import.meta.url), JSON.stringify({
  _note: 'SYNTHETIC. Answer key generated together with raw-transcript.txt (not real store data). lines[] gives the true speaker and interaction of every line.',
  interactions: truth, lines: answer,
}, null, 1));
console.log(`${N} interactions, ${lines.length} lines, ${truth.filter(t => t.kind === 'phone_call').length} phone calls`);
