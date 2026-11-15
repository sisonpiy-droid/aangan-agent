// Run work after the response is sent. Netlify's wrapper sets globalThis.__waitUntil per request;
// Vercel (and local) fall back to @vercel/functions, then to a plain fire-and-forget.
export async function waitUntil(p) {
  if (globalThis.__waitUntil) return globalThis.__waitUntil(p);
  try { (await import('@vercel/functions')).waitUntil(p); } catch { /* local: promise just runs */ }
}
