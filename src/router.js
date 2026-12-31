// Wave AI free-only router. No keys embedded. Paid providers are not implemented.
const PROVIDERS = {
  groq: { label: 'Groq', defaultModel: 'openai/gpt-oss-120b' },
  gemini: { label: 'Gemini', defaultModel: 'gemini-2.5-flash' },
  openrouter: { label: 'OpenRouter Free', defaultModel: 'openrouter/free' },
};
const CODE_RE = /\b(code|coding|website|web ?site|html|css|javascript|js|python|bug|error|function|app|game|script|build|make me a|create a)\b/i;
function isCodingTask(messages) {
  const last = [...messages].reverse().find(m => m.role === 'user');
  if (!last) return false;
  return last.content.length > 600 || CODE_RE.test(last.content) || last.content.includes('```');
}
function orderFor(messages, mode) {
  if (mode === 'website') return ['gemini', 'groq', 'openrouter'];
  return isCodingTask(messages) ? ['gemini', 'groq', 'openrouter'] : ['groq', 'gemini', 'openrouter'];
}
function assertFreeModel(provider, model) {
  if (provider === 'openrouter' && !(model === 'openrouter/free' || model.endsWith(':free')))
    throw new Error('Wave AI is free-only: OpenRouter model must be openrouter/free or end in :free');
}
async function callOpenAICompat(url, key, model, messages, fetchFn, extraHeaders = {}) {
  const r = await fetchFn(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key, ...extraHeaders },
    body: JSON.stringify({ model, messages, temperature: 0.7 }) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(data?.error?.message || ('HTTP ' + r.status)); e.status = r.status; throw e; }
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new Error('Empty reply');
  return text;
}
async function callProvider(id, key, model, messages, fetchFn) {
  assertFreeModel(id, model);
  if (id === 'groq') return callOpenAICompat('https://api.groq.com/openai/v1/chat/completions', key, model, messages, fetchFn);
  if (id === 'openrouter') return callOpenAICompat('https://openrouter.ai/api/v1/chat/completions', key, model, messages, fetchFn,
    { 'HTTP-Referer': 'https://echochatuk.pages.dev', 'X-Title': 'Wave AI' });
  if (id === 'gemini') {
    const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
    const contents = messages.filter(m => m.role !== 'system').map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
    const r = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents, ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}) }) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(data?.error?.message || ('HTTP ' + r.status)); e.status = r.status; throw e; }
    const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('');
    if (!text) throw new Error('Empty reply (may have been safety-blocked)');
    return text;
  }
  throw new Error('Unknown provider');
}
// keys/models: {groq:{key,model},...}; seamless handoff: same history to next provider on any failure.
async function routeChat({ messages, mode, config, fetchFn = fetch, timeoutMs = 60000 }) {
  const order = orderFor(messages, mode);
  const attempts = [];
  for (const id of order) {
    const c = config[id];
    if (!c?.key) { attempts.push({ id, skipped: 'no key' }); continue; }
    const model = c.model || PROVIDERS[id].defaultModel;
    try {
      const timed = (u, o) => fetchFn(u, { ...o, signal: AbortSignal.timeout(timeoutMs) });
      const text = await callProvider(id, c.key, model, messages, timed);
      return { text, provider: id, providerLabel: PROVIDERS[id].label, model,
        switched: attempts.some(a => a.error), attempts };
    } catch (e) { attempts.push({ id, error: e.message, status: e.status || null }); }
  }
  const configured = order.some(id => config[id]?.key);
  const err = new Error(configured
    ? 'All free providers failed or hit their free limits. Details: ' + attempts.filter(a => a.error).map(a => `${PROVIDERS[a.id].label}: ${a.error}`).join(' | ')
    : 'No API keys added yet. Open Settings and add at least one free key (Groq or Gemini).');
  err.attempts = attempts; throw err;
}
module.exports = { PROVIDERS, isCodingTask, orderFor, assertFreeModel, routeChat };
