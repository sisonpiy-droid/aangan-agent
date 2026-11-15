// Bolna webhook adapter (www.bolna.ai/docs/post-call/polling-call-status-webhooks, .../execution-payload).
// The webhook body IS the execution object, sent several times per call as `status` changes. Turns it into the
// pipeline's call shape: { id, fromNumber, createdAt, durationSec, transcript[{role,text}], collectedData, recordingUrl, summary }.

const ROLE = { AGENT: 'AGENT', ASSISTANT: 'AGENT', BOT: 'AGENT', USER: 'CALLER', CUSTOMER: 'CALLER', CALLER: 'CALLER', HUMAN: 'CALLER' };
const LINE = /^\s*(AGENT|ASSISTANT|BOT|USER|CUSTOMER|CALLER|HUMAN)\s*:\s*(.*)$/i;

// Bolna's terminal statuses; anything else means more deliveries are coming for the same call.
const TERMINAL = new Set(['completed', 'no-answer', 'busy', 'failed', 'canceled', 'stopped', 'error', 'balance-low']);
export const isFinal = body => TERMINAL.has(body?.status);

// "assistant: Hi!\nuser: Hello" → [{ role: 'AGENT', text: 'Hi!' }, { role: 'CALLER', text: 'Hello' }]
export function parseTranscript(text) {
  if (Array.isArray(text)) return text; // already structured
  const out = [];
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const m = raw.match(LINE);
    if (m) out.push({ role: ROLE[m[1].toUpperCase()], text: m[2].trim() });
    else if (raw.trim() && out.length) out.at(-1).text += ` ${raw.trim()}`; // wrapped line
  }
  return out.filter(t => t.text);
}

export const callKey = body => body?.id ?? null;
// Aangan answers enquiries; calls we place ourselves are not enquiries.
export const isOutbound = body => (body?.telephony_data?.call_type ?? body?.call_type) === 'outbound';

export function toCall(body) {
  const t = body.telephony_data ?? {};
  const durationSec = Math.round(Number(body.conversation_duration ?? t.duration ?? 0)) || 0;
  const transcript = parseTranscript(body.transcript);
  const x = body.extracted_data;
  return {
    id: body.id,
    // Inbound: the caller is `from_number`; user_number is the other party and equals it on inbound too, so either works.
    fromNumber: t.from_number ?? body.user_number ?? null,
    createdAt: body.initiated_at ? new Date(/Z|[+-]\d\d:?\d\d$/.test(body.initiated_at) ? body.initiated_at : `${body.initiated_at}Z`).toISOString()
      : body.created_at ?? new Date(Date.now() - durationSec * 1000).toISOString(),
    durationSec,
    // Nothing said by the caller = a failed or dropped call → the call-back path.
    transcript: transcript.some(l => l.role === 'CALLER') ? transcript : [],
    collectedData: x && typeof x === 'object' && !Array.isArray(x) ? x : {},
    recordingUrl: t.recording_url ?? null,
    summary: typeof body.summary === 'string' && body.summary.trim() ? body.summary.trim() : null,
  };
}
