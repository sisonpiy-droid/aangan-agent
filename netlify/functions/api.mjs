// Netlify entry for every /api/* route: same handlers as before, nothing rewritten.
import * as stats from '../../api/stats.js';
import * as lead from '../../api/lead.js';
import * as digest from '../../api/weekly-digest.js';
import * as checkLead from '../../api/check-lead.js';
import * as callEnded from '../../api/call-ended.js';
import * as retry from '../../api/retry-sync.js';
import * as calendly from '../../api/calendly-webhook.js';

const routes = { stats, lead, 'weekly-digest': digest, 'check-lead': checkLead, 'call-ended': callEnded, 'retry-sync': retry, 'calendly-webhook': calendly };

export default async (req, context) => {
  globalThis.__waitUntil = p => context.waitUntil(p); // keeps the post-call pipeline alive after the quick 200
  const name = new URL(req.url).pathname.replace(/^\/api\//, '').replace(/\/$/, '');
  const handler = routes[name]?.[req.method];
  return handler ? handler(req) : new Response('not found', { status: routes[name] ? 405 : 404 });
};

export const config = { path: '/api/*' };
