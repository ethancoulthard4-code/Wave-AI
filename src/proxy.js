// Wave AI free built-in mode (1.5.0). Anonymous Cloudflare Worker proxy —
// no sign-in, no user keys. Upstream provider names stay on the server;
// this client never surfaces Groq / Gemini / OpenRouter to the UI.
const PROXY_BASE = 'https://wave-ai-proxy.echochatuk.workers.dev';
const PROXY_CHAT_PATH = '/v1/chat/completions';
const PROXY_HEALTH_PATH = '/health';

const RATE_LIMIT_MESSAGE =
  'You\'ve reached the free built-in limit for now. Sign in with Echo in Settings for higher limits, or paste your own free key there.';
const NO_PROVIDERS_MESSAGE =
  'Free built-in mode isn\'t ready yet. Sign in with Echo in Settings, or paste your own free key there.';
const PROXY_DOWN_MESSAGE =
  'Free built-in mode couldn\'t be reached. Check your internet, or sign in with Echo / add your own key in Settings.';

function proxyModeFor(mode, coding) {
  if (mode === 'live') return 'live';
  if (mode === 'website' || mode === 'coding' || coding) return 'coding';
  return 'quick';
}

async function proxyHealth(fetchFn = fetch) {
  const r = await fetchFn(PROXY_BASE + PROXY_HEALTH_PATH, { method: 'GET' });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data?.ok !== true) {
    const e = new Error(data?.error || PROXY_DOWN_MESSAGE);
    e.status = r.status; throw e;
  }
  return {
    ok: true,
    limits: data.limits || {},
  };
}

async function proxyChat(messages, { mode = 'quick', temperature, max_tokens } = {}, fetchFn = fetch) {
  const mapped = ['quick', 'coding', 'live'].includes(mode) ? mode : proxyModeFor(mode, false);
  const body = { messages, mode: mapped };
  if (typeof temperature === 'number') body.temperature = temperature;
  if (typeof max_tokens === 'number') body.max_tokens = max_tokens;
  let r;
  try {
    r = await fetchFn(PROXY_BASE + PROXY_CHAT_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (err) {
    const e = new Error(PROXY_DOWN_MESSAGE);
    e.status = 0; e.cause = err; throw e;
  }
  const data = await r.json().catch(() => ({}));
  if (r.status === 429 || data?.code === 'RATE_LIMIT') {
    const e = new Error(RATE_LIMIT_MESSAGE);
    e.status = 429; e.code = 'RATE_LIMIT'; throw e;
  }
  if (r.status === 503 || data?.code === 'NO_PROVIDERS') {
    const e = new Error(data?.error && !/groq|gemini|openrouter/i.test(data.error)
      ? String(data.error) : NO_PROVIDERS_MESSAGE);
    e.status = 503; e.code = 'NO_PROVIDERS'; throw e;
  }
  if (!r.ok) {
    const raw = data?.error?.message || data?.error || ('HTTP ' + r.status);
    const e = new Error(/groq|gemini|openrouter/i.test(String(raw)) ? PROXY_DOWN_MESSAGE : String(raw).slice(0, 220));
    e.status = r.status; throw e;
  }
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('Empty reply');
  return { text: String(text), usage: data.usage || null };
}

module.exports = {
  PROXY_BASE, PROXY_CHAT_PATH, PROXY_HEALTH_PATH,
  RATE_LIMIT_MESSAGE, NO_PROVIDERS_MESSAGE, PROXY_DOWN_MESSAGE,
  proxyModeFor, proxyHealth, proxyChat,
};
