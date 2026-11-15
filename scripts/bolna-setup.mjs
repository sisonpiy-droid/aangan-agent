// Pushes prompt/agent.md, the welcome message and the webhook URL to the Aangan agent on Bolna.
//   npm run bolna:setup                 dry run: lists agents, shows what would change (no changes, no secrets printed)
//   npm run bolna:setup -- --apply      PATCH /v2/agent/{id} on the existing Aangan agent (BOLNA_AGENT_ID, else the agent named "Aangan…")
//   npm run bolna:setup -- --create     POST /v2/agent, only if no Aangan agent exists yet
//   npm run bolna:setup -- --new        POST /v2/agent even if one exists (a separate Aangan Studio agent; the old one is untouched)
// Needs BOLNA_API_KEY, BOLNA_WEBHOOK_SECRET and PUBLIC_BASE_URL in the environment (.env). Never places a call.
import { readFileSync } from 'node:fs';

const { BOLNA_API_KEY: key, BOLNA_AGENT_ID, BOLNA_WEBHOOK_SECRET: secret, PUBLIC_BASE_URL: base } = process.env;
const apply = process.argv.includes('--apply'), create = process.argv.includes('--create'), forceNew = process.argv.includes('--new');
if (!key) { console.error('Set BOLNA_API_KEY in the environment (.env).'); process.exit(1); }

const api = async (method, path, body) => {
  const r = await fetch(`https://api.bolna.ai${path}`, { method, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const t = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${t.slice(0, 300)}`);
  return t ? JSON.parse(t) : {};
};

const WELCOME = 'Hello, Aangan Studio. How can I help you today?';
const prompt = readFileSync(new URL('../prompt/agent.md', import.meta.url), 'utf8').split(/^---\s*$/m).slice(1).join('---').trim();
const webhook = secret && base ? `${base.replace(/\/$/, '')}/api/call-ended?key=${secret}` : null;

const list = await api('GET', '/v2/agent/all');
const agents = Array.isArray(list) ? list : list.agents ?? list.data ?? [];
console.log(`${agents.length} agent(s) on the account:`);
for (const a of agents) console.log(` - ${a.agent_name ?? a.name}  ${a.id ?? a.agent_id}`);
const found = agents.find(a => (a.id ?? a.agent_id) === BOLNA_AGENT_ID) ?? agents.find(a => /aangan/i.test(a.agent_name ?? a.name ?? ''));
const id = forceNew ? null : found && (found.id ?? found.agent_id); // --new: a separate agent even if one exists
console.log(id ? `Aangan agent: ${found.agent_name ?? found.name} (${id})` : 'No Aangan agent found.');
if (!webhook) console.log('Note: BOLNA_WEBHOOK_SECRET / PUBLIC_BASE_URL not set, so webhook_url would be left unchanged.');
console.log(`Prompt: ${prompt.length} chars. Welcome: "${WELCOME}".`);

if (id && apply) {
  await api('PATCH', `/v2/agent/${id}`, { agent_config: { agent_welcome_message: WELCOME, ...(webhook && { webhook_url: webhook }) }, agent_prompts: { task_1: { system_prompt: prompt } } });
  console.log(`Updated ${id}. Set BOLNA_AGENT_ID=${id} in .env.`);
} else if (!id && (create || forceNew)) {
  const out = await api('POST', '/v2/agent', {
    agent_config: { agent_name: 'Aangan Studio', agent_welcome_message: WELCOME, ...(webhook && { webhook_url: webhook }), tasks: [{ task_type: 'conversation',
      toolchain: { execution: 'sequential', pipelines: [['transcriber', 'llm', 'synthesizer']] },
      tools_config: { llm_agent: { agent_type: 'simple_llm_agent', agent_flow_type: 'streaming', llm_config: { provider: 'openai', model: 'gpt-4.1-mini', max_tokens: 150, temperature: 0.2 } },
        synthesizer: { provider: 'elevenlabs', provider_config: { voice: 'Nila', voice_id: 'V9LCAAi4tTlqe9JadbCo', model: 'eleven_turbo_v2_5' }, stream: true, buffer_size: 250, audio_format: 'wav' },
        transcriber: { provider: 'deepgram', model: 'nova-3', language: 'hi', stream: true, encoding: 'linear16', sampling_rate: 16000, endpointing: 250 },
        input: { provider: 'plivo', format: 'wav' }, output: { provider: 'plivo', format: 'wav' } },
      task_config: { call_terminate: 600, hangup_after_silence: 10 } }] },
    agent_prompts: { task_1: { system_prompt: prompt } } });
  console.log(`Created agent ${out.agent_id}. Set BOLNA_AGENT_ID=${out.agent_id} in .env.`);
} else console.log(id ? 'Dry run. Re-run with --apply to update it.' : 'Dry run. Re-run with --create to create one.');
