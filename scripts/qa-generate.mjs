// Builds a SYNTHETIC store recording for the reception QA demo: one continuous stream with timestamps
// and no speaker labels (like a real store recording), the manual-audit answer key it was built from,
// and a made-up shift roster. Not real store data. Seeded, so the same files come out every time.
import { writeFileSync, mkdirSync } from 'node:fs';

let seed = 20261129;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = a => a[Math.floor(rnd() * a.length)];
const chance = p => rnd() < p;

const OPEN_NEW = [
  'Hi, I saw your board outside. What is this about?', 'Hello, my friend told me you treat hair fall. Can I ask something?',
  "I'm losing a lot of hair these days, is this the Kesh store?", 'Hi, I want to know about your hair treatment.',
  'Hi, mera hair fall bahut badh gaya hai, aap log kya karte ho?', 'Namaste, ek dost ne bataya tha ki yahan hair treatment hota hai.',
  'Excuse me, I saw an ad on Instagram for hair fall. Is this the place?', 'Hello, my hairline is going back. Can someone tell me what to do?',
  'Hi, I was passing by and wanted to check what you offer for dandruff and hair fall.', 'Is the doctor here? I have a hair thinning problem.',
];
const OPEN_REPEAT = [
  "Hi, I'm here for my follow-up. I started the kit three months ago.", 'Hello, I was here in August, I came to show my progress.',
  "Hi, I've been using the medicines for two months, wanted to check how it is going.", 'Hi, meri treatment chal rahi hai, do mahine ho gaye. Progress dekhni thi.',
  'Hello, my kit is almost over and I wanted to know what next.', 'Hi, I did the scalp test here earlier. Is it time for the next one?',
];
const GREET = ['Good afternoon, welcome to Kesh.', 'Hello, welcome to Kesh.', 'Hi, welcome, please come in.', 'Namaste, welcome to Kesh.', 'Good morning, welcome.', 'Hi, welcome to Kesh, please have a seat.'];
const ASK_NEW = ['Is this your first time with us?', 'Have you taken any hair treatment before?', 'May I know what hair problem you are facing?', 'What brings you in today, hair fall or something else?', 'Kab se hair fall ho raha hai, aur kya aapne kuch try kiya hai?'];
const ANSWER_NEW = [
  'No, first time. Hair fall has been bad since the summer.', 'First time. My hair is thinning at the front and it worries me.', 'Not with you. I tried oils and shampoos but nothing helped.',
  'About six months now. I tried an onion oil, it did nothing.', 'Haan, pichle teen mahine se bahut girta hai.', 'Mostly at the crown. My father was bald early, so I am scared.',
];
const ASK_REPEAT = ['May I have your phone number to pull up your file?', 'Sure, can you tell me your registered mobile number?'];
const REPEAT_UPDATE = ['It is 98200 12345.', 'The number ends with 4821.', 'Hair fall has reduced a lot but I still have thin patches.', 'I think it is working but slowly.', 'Mujhe thoda fark dikh raha hai, par poora nahi.'];
const CONCERNS = [
  ['How much does the treatment cost?', 'It depends on the plan the doctor recommends, there is no single price.'],
  ['How long before I see results?', 'Most people start seeing less hair fall in three to four months.'],
  ['Are the medicines ayurvedic? Any side effects?', 'Yes, they are ayurvedic and doctor approved. Side effects are rare.'],
  ['Can I speak to the doctor?', 'The doctor takes video calls. Your hair coach sets that up.'],
  ['Does it work for women too?', 'Yes, we treat both men and women.'],
  ['Kya diet bhi badalni padegi?', 'Haan, coach aapko diet ke baare mein batayega.'],
];
const PUSH_NEW = [
  'The best first step is our scalp test. It takes ten minutes and tells us your hair stage. Shall I book it now?',
  'We start with a free scalp test, it shows the cause of your hair fall. Can I take you through it right now?',
  'Before any plan we do a scalp test here in the store. Please come, let me start it for you.',
  'I would suggest taking the scalp test today, it is quick and the coach can then explain everything properly.',
  'Why not do the scalp test right now? It is free, and then you will know your exact hair stage.',
  'Aap pehle scalp test kara lijiye, sirf das minute lagte hain. Main abhi shuru kar deti hoon.',
  'Our scalp test will show what is really causing this. Can I take you to the test room now?',
];
const PUSH_REPEAT = [
  'Since it has been a while, please take your repeat scalp test today so the coach can see your progress.',
  'You are due for the repeat scalp test. It takes ten minutes, shall we do it now?',
  'Let us do your repeat scalp test now, then the doctor can adjust your plan.',
  'The repeat scalp test is how we track progress. Can I start it for you right away?',
  'Aapka repeat scalp test due hai, abhi kara lete hain taaki plan update ho sake.',
  'Before your next kit, we need a repeat scalp test. Please come this way.',
];
const NO_PUSH_REPLY = [
  'Alright, the coach number is printed on the box if you need it.', 'Sure, you can pick the products up at the counter.', 'Okay, noted. Thank you for coming in.',
  'Fine, the details are on our website whenever you want to read them.', 'Okay, our coach will be in touch if you leave your number.', 'Right, feel free to look at the brochure on the table.',
  'Theek hai, koi sawaal ho toh phone kar lijiye.', 'Sure, drop by whenever you are free.',
];
const CUST_YES = ['Yes please, let us do it.', 'Okay, I will do the test now.', 'Sure, how long will it take?', 'Alright, show me where.', 'Haan, theek hai, kara deta hoon.'];
const CUST_NO = ['Okay, thanks.', 'Sure, let me think about it.', 'Alright, thank you.', 'Okay, I will come back some other day.', 'Theek hai, dhanyavaad.'];
const RUDE = [
  'I already told you, read the board. Why are you asking me again?', "Don't waste my time, I'm busy. Ask somebody else.", 'Everyone asks the same silly thing. Just look at the website.',
  'I have no time for this, come back later.', 'Mujhe time nahi hai, yeh sab website par hai, wahan dekh lo.', 'Why are you asking so many questions? Just buy something or leave.',
  'Look, I cannot explain everything to everybody. Wait over there.', 'You people never read anything and then ask me. Honestly.',
];
const PHONE_STAFF = [
  ['Hello, Kesh store. Yes madam, I am the receptionist.', 'Your appointment is at four o clock today, yes.', 'Please come ten minutes early. Thank you, bye.'],
  ['Hello, Kesh. Yes sir, the coach will call you back.', 'No, I cannot say that on the phone, please visit the store.', 'Okay, thank you, bye.'],
  ['Kesh store, good evening. Yes, the courier was sent yesterday.', 'It should reach you in two days. Anything else? Thank you.'],
  ['Hello, Kesh. One minute please, let me check.', 'Yes, your repeat scalp test is booked for Saturday at eleven.', 'Okay, see you then. Bye.'],
];

const lines = [];     // {t, who, text, id}
const truth = [];     // answer key per interaction
const start = 10 * 3600 + 5 * 60; // 10:05:00
let clock = start;
const stamp = s => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`; };
const say = (who, text, id) => { clock += 4 + Math.floor(rnd() * 9); lines.push({ t: clock, who, text, id }); };

const N = 60;
for (let i = 1; i <= N; i++) {
  const id = `I${String(i).padStart(2, '0')}`;
  clock += 20 + Math.floor(rnd() * 140); // quiet gap between interactions
  if (chance(0.12)) { // a phone call: only the receptionist is heard
    for (const l of pick(PHONE_STAFF)) say('RECEPTIONIST', l, id);
    truth.push({ id, kind: 'phone_call' });
    continue;
  }
  const repeat = chance(0.35);
  const wait = chance(0.3) ? 70 + Math.floor(rnd() * 120) : Math.floor(rnd() * 45); // seconds before staff reply
  const asked = chance(0.8), pushed = chance(0.65), rude = chance(0.17);
  say('CUSTOMER', pick(repeat ? OPEN_REPEAT : OPEN_NEW), id);
  clock += wait;
  lines.push({ t: clock, who: 'RECEPTIONIST', text: pick(GREET), id });
  const row = { id, kind: repeat ? 'repeat' : 'new', wait_sec: clock - lines.find(l => l.id === id).t, scalp_test_pushed: pushed, rude_line: null };
  if (repeat) {
    say('RECEPTIONIST', pick(ASK_REPEAT), id); say('CUSTOMER', pick(REPEAT_UPDATE), id);
  } else {
    if (asked) { say('RECEPTIONIST', pick(ASK_NEW), id); say('CUSTOMER', pick(ANSWER_NEW), id); }
    row.attended_properly = asked;
  }
  if (chance(0.45)) { const [q, ans] = pick(CONCERNS); say('CUSTOMER', q, id); say('RECEPTIONIST', ans, id); } // a real question, answered politely
  if (rude) { const r = pick(RUDE); say('RECEPTIONIST', r, id); row.rude_line = r; }
  say('RECEPTIONIST', pushed ? pick(repeat ? PUSH_REPEAT : PUSH_NEW) : pick(NO_PUSH_REPLY), id);
  say('CUSTOMER', pick(pushed ? CUST_YES : CUST_NO), id);
  truth.push(row);
}

const raw = lines.map(l => `[${stamp(l.t)}] ${l.text}`).join('\n') + '\n';
mkdirSync(new URL('../data/qa/', import.meta.url), { recursive: true });
writeFileSync(new URL('../data/qa/raw-transcript.txt', import.meta.url), raw);
writeFileSync(new URL('../data/qa/manual-audit.json', import.meta.url), JSON.stringify({
  _note: 'SYNTHETIC. Answer key generated together with raw-transcript.txt (not real store data). lines[] gives the true speaker and interaction of every line.',
  interactions: truth, lines: lines.map(l => ({ t: stamp(l.t), who: l.who, id: l.id })),
}, null, 1));
// three shifts across the recording, round to the minute
const third = Math.round((clock - start) / 3 / 60) * 60;
writeFileSync(new URL('../data/qa/roster.json', import.meta.url), JSON.stringify({
  _note: 'SYNTHETIC shift roster (made-up names). Real stores have a roster; the recording does not say who is at the desk.',
  shifts: [{ name: 'Asha', from: '10:00:00', to: stamp(start + third) }, { name: 'Rohan', from: stamp(start + third), to: stamp(start + 2 * third) }, { name: 'Meera', from: stamp(start + 2 * third), to: '23:59:59' }],
}, null, 1));
console.log(`${N} interactions, ${lines.length} lines, ${truth.filter(t => t.kind === 'phone_call').length} phone calls, ends ${stamp(clock)}`);
