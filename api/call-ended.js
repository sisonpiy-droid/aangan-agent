// Bolna webhook (agent → Extractions tab → Webhook URL): https://<app>/api/call-ended?key=<BOLNA_WEBHOOK_SECRET>
// Bolna documents no signature, so the secret rides in the URL and every request without it is rejected.
// Bolna posts the execution object on every status change; only a terminal status (completed, …) runs the pipeline,
// the rest are logged. Repeats of the same call are dropped by the pipeline (hasCall).
import { waitUntil } from '@vercel/functions';
import { secretOk } from '../lib/auth.js';
import { callKey, isFinal, isOutbound, toCall } from '../lib/bolna.js';
import { processCall } from '../lib/pipeline.js';
import { notify } from '../lib/notify.js';
import * as store from '../lib/store.js';

export async function handleBolnaEvent(body, opts = {}) {
  const key = callKey(body);
  if (isOutbound(body)) return { ignored: 'outbound' };
  if (!isFinal(body)) {
    await store.logEvent('bolna', body.status ?? 'unknown', { externalId: key, payload: body });
    return { logged: body.status ?? 'unknown' };
  }
  const call = toCall(body);
  try {
    const row = await processCall(call, { event: body.status, ...opts });
    return { lead: row?.id ?? null, status: row?.status ?? 'duplicate' };
  } catch (err) {
    // Last line of defence against losing a caller: log the payload and ping the designers.
    console.error('processCall failed', err, JSON.stringify(body).slice(0, 4000));
    await notify({ status: 'NEEDS_REVIEW', reasons: ['PIPELINE_FAILED'], notes: [], flags: [], lead: {},
      phone: call.fromNumber, duration_sec: call.durationSec, call_started_at: call.createdAt }).catch(() => {});
    throw err;
  }
}

export async function POST(request) {
  const given = new URL(request.url).searchParams.get('key') ?? request.headers.get('x-bolna-secret');
  if (!secretOk(given, process.env.BOLNA_WEBHOOK_SECRET)) return new Response('unauthorised', { status: 401 });
  let body;
  try { body = await request.json(); } catch { return new Response('bad json', { status: 400 }); }

  if (isFinal(body) && !isOutbound(body)) {
    waitUntil(handleBolnaEvent(body).catch(() => {})); // reply at once; the work finishes in the background
    return Response.json({ ok: true, queued: true });
  }
  return Response.json(await handleBolnaEvent(body));
}
