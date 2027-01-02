// Wave AI router. No keys embedded. Paid providers are not implemented.
// 1.4.0 Echo account mode uses only Echo's Wave endpoint.
// 1.5.0 default is the free Cloudflare proxy (no sign-in, no keys).
const { echoWaveChat } = require('./echo');
const { proxyChat, proxyModeFor, RATE_LIMIT_MESSAGE, NO_PROVIDERS_MESSAGE, PROXY_DOWN_MESSAGE } = require('./proxy');
const PROVIDERS = {
  echo: { label: 'Echo Wave', defaultModel: 'Echo Wave' },
  groq: { label: 'Groq', defaultModel: 'openai/gpt-oss-120b' },
  gemini: { label: 'Gemini', defaultModel: 'gemini-2.5-flash' },
  openrouter: { label: 'OpenRouter Free', defaultModel: 'openrouter/free' },
  proxy: { label: 'Free Built-in Mode', defaultModel: 'Wave' },
};
const CODE_RE = /\b(code|coding|website|web ?site|html|css|javascript|js|python|bug|error|function|app|game|script|build|make me a|create a)\b/i;
function isCodingTask(messages) {
  const last = [...messages].reverse().find(m => m.role === 'user');
  if (!last) return false;
  return last.content.length > 600 || CODE_RE.test(last.content) || last.content.includes('```');
}
const KEY_PROVIDERS = ['groq', 'gemini', 'openrouter'];
function echoOn(config = {}) {
  return !!(config.echo?.cookie && config.echo.enabled !== false);
}
function hasOwnKeys(config = {}) {
  return KEY_PROVIDERS.some(id => !!config[id]?.key);
}
function keyOrderFor(messages, mode) {
  if (mode === 'website') return ['gemini', 'groq', 'openrouter'];
  if (mode === 'live') return ['groq', 'gemini', 'openrouter'];
  if (isCodingTask(messages)) return ['gemini', 'groq', 'openrouter'];
  return ['groq', 'gemini', 'openrouter'];
}
// Priority: Echo (if signed in) → own keys → free proxy.
// Own keys without Echo stay on the user's keys (silent auto-switch).
// No Echo and no keys → free built-in proxy only.
function orderFor(messages, mode, config = {}) {
  const keys = keyOrderFor(messages, mode);
  if (echoOn(config)) return ['echo', ...keys, 'proxy'];
  if (hasOwnKeys(config)) return keys;
  return ['proxy'];
}
function accessMode(config = {}) {
  if (echoOn(config)) return { id: 'echo', label: 'Echo Account (Higher Limits)' };
  if (hasOwnKeys(config)) return { id: 'keys', label: 'Custom Keys' };
  return { id: 'proxy', label: 'Free Built-in Mode' };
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
async function callProvider(id, key, model, messages, fetchFn, mode) {
  if (id === 'echo') return echoWaveChat(key, messages, fetchFn); // key slot holds the session cookie (main only)
  if (id === 'proxy') {
    const coding = isCodingTask(messages);
    const out = await proxyChat(messages, { mode: proxyModeFor(mode, coding) }, fetchFn);
    return out.text;
  }
  assertFreeModel(id, model);
  if (id === 'groq') return callOpenAICompat('https://api.groq.com/openai/v1/chat/completions', key, model, messages, fetchFn);
  if (id === 'openrouter') return callOpenAICompat('https://openrouter.ai/api/v1/chat/completions', key, model, messages, fetchFn,
    { 'HTTP-Referer': 'https://echochatuk.pages.dev', 'X-Title': 'Wave AI' });
  if (id === 'gemini') {
    const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
    const contents = [];
    for (const m of messages.filter(m => m.role !== 'system')) {
      const role = m.role === 'assistant' ? 'model' : 'user';
      if (contents.length && contents[contents.length-1].role === role) contents[contents.length-1].parts[0].text += '\n\n' + m.content;
      else contents.push({ role, parts: [{ text: m.content }] });
    }
    while (contents.length && contents[0].role === 'model') contents.shift();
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
async function routeChat({ messages: rawMessages, mode, config, fetchFn = fetch, timeoutMs = 60000 }) {
  const messages = sanitizeMessages(rawMessages);
  const order = orderFor(messages, mode, config);
  const attempts = [];
  for (const id of order) {
    const c = config[id];
    const credential = id === 'echo' ? c?.cookie : c?.key;
    if (id !== 'proxy' && !credential) { attempts.push({ id, skipped: id === 'echo' ? 'not signed in' : 'no key' }); continue; }
    const model = (c && c.model) || PROVIDERS[id].defaultModel;
    try {
      const timed = (u, o) => fetchFn(u, { ...o, signal: AbortSignal.timeout(timeoutMs) });
      const text = await callProvider(id, credential, model, messages, timed, mode);
      return { text, provider: id, providerLabel: PROVIDERS[id].label, model,
        switched: attempts.some(a => a.error), attempts };
    } catch (e) { attempts.push({ id, error: e.message, status: e.status || null, code: e.code || null }); }
  }
  const proxyFail = [...attempts].reverse().find(a => a.id === 'proxy' && a.error);
  if (proxyFail) {
    const err = new Error(proxyFail.code === 'RATE_LIMIT' || proxyFail.status === 429 ? RATE_LIMIT_MESSAGE
      : proxyFail.code === 'NO_PROVIDERS' || proxyFail.status === 503 ? (proxyFail.error || NO_PROVIDERS_MESSAGE)
      : (proxyFail.error || PROXY_DOWN_MESSAGE));
    err.attempts = attempts; err.status = proxyFail.status; err.code = proxyFail.code; throw err;
  }
  const configured = order.some(id => id === 'echo' ? config[id]?.cookie : config[id]?.key);
  const err = new Error(configured
    ? 'All providers failed or hit their limits. Details: ' + attempts.filter(a => a.error).map(a => friendlyError(a.id,{message:a.error,status:a.status})).join(' | ')
    : 'Sign in with Echo in Settings, or add at least one free key.');
  err.attempts = attempts; throw err;
}

function friendlyError(id,e){
  const s=e.status||0, m=String(e.message||e);
  if(id==='echo') return m.slice(0,300);
  if(id==='proxy'){
    if(e.code==='RATE_LIMIT'||s===429) return RATE_LIMIT_MESSAGE;
    if(e.code==='NO_PROVIDERS'||s===503) return m && !/groq|gemini|openrouter/i.test(m) ? m.slice(0,300) : NO_PROVIDERS_MESSAGE;
    return PROXY_DOWN_MESSAGE;
  }
  if(s===401||s===403) return PROVIDERS[id].label+' key was rejected — check you pasted the whole key (Settings → Test).';
  if(s===429) return PROVIDERS[id].label+' free limit hit for now.';
  if(s===404||/model/i.test(m)) return PROVIDERS[id].label+' model not found — reset the model box to the default in Settings.';
  if(/timeout|aborted/i.test(m)) return PROVIDERS[id].label+' timed out.';
  return PROVIDERS[id].label+': '+m.slice(0,220);
}
function sanitizeMessages(messages){
  const out=[]; let chars=0;
  for(const m of [...(messages||[])].reverse()){
    if(!m||!['system','user','assistant'].includes(m.role)) continue;
    const content=String(m.content||'').trim(); if(!content) continue;
    if(m.role==='assistant'&&content.startsWith('⚠️')) continue; // old error bubbles never re-sent
    if(m.role!=='system'){ chars+=content.length; if(chars>60000) continue; }
    out.unshift({role:m.role,content});
  }
  return out;
}
// Validate a key WITHOUT sending a chat (no quota burn): models/auth endpoints.
async function testProvider(id,key,model,fetchFn=fetch){
  if(!PROVIDERS[id] || id==='echo' || id==='proxy') return {ok:false,message:'Unknown provider'};
  if(!key) return {ok:false,message:'No key pasted/saved yet.'};
  model=model||PROVIDERS[id].defaultModel;
  try{ assertFreeModel(id,model); }catch(e){ return {ok:false,message:e.message}; }
  const timed=(u,o={})=>fetchFn(u,{...o,signal:AbortSignal.timeout(15000)});
  try{
    let r,data;
    if(id==='groq'){ r=await timed('https://api.groq.com/openai/v1/models',{headers:{Authorization:'Bearer '+key}}); data=await r.json().catch(()=>({}));
      if(r.ok){ const ids=(data.data||[]).map(x=>x.id); return {ok:true,message:ids.includes(model)?'Groq key works ✓ model found':'Groq key works ✓ (model "'+model+'" not in list — check spelling)'}; } }
    else if(id==='openrouter'){ r=await timed('https://openrouter.ai/api/v1/auth/key',{headers:{Authorization:'Bearer '+key}}); data=await r.json().catch(()=>({}));
      if(r.ok) return {ok:true,message:'OpenRouter key works ✓ free models only'}; }
    else { r=await timed('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model),{headers:{'x-goog-api-key':key}}); data=await r.json().catch(()=>({}));
      if(r.ok) return {ok:true,message:'Gemini key works ✓ model found'}; }
    const e=new Error(data?.error?.message||('HTTP '+r.status)); e.status=r.status;
    return {ok:false,message:friendlyError(id,e)};
  }catch(e){ return {ok:false,message:'Could not reach '+PROVIDERS[id].label+' — check internet. ('+String(e.message).slice(0,120)+')'}; }
}
// Wave Live fallback speech-to-text: Groq Whisper (free tier), key stays in main.
// audio: Buffer/Uint8Array. Returns transcript text.
const WHISPER_MODEL = 'whisper-large-v3-turbo';
async function transcribeGroq(key, audio, mime = 'audio/webm', fetchFn = fetch, model = WHISPER_MODEL) {
  if (!key) { const e = new Error('No Groq key saved — Live voice fallback needs a free Groq key (Settings).'); e.status = 401; throw e; }
  const buf = Buffer.isBuffer(audio) ? audio : Buffer.from(audio || []);
  if (!buf.length) throw new Error('No audio recorded — try speaking a bit louder/closer to the mic.');
  if (buf.length > 25 * 1024 * 1024) throw new Error('Recording too long (25MB limit) — keep each turn under a couple of minutes.');
  const ext = /mp4|m4a/.test(mime) ? 'm4a' : /ogg/.test(mime) ? 'ogg' : /wav/.test(mime) ? 'wav' : 'webm';
  const form = new FormData();
  form.append('file', new Blob([buf], { type: mime }), 'wave-live.' + ext);
  form.append('model', model);
  form.append('language', 'en');
  form.append('response_format', 'json');
  const r = await fetchFn('https://api.groq.com/openai/v1/audio/transcriptions',
    { method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: form });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(friendlyError('groq', { message: data?.error?.message || ('HTTP ' + r.status), status: r.status })); e.status = r.status; throw e; }
  const text = String(data?.text || '').trim();
  if (!text) throw new Error("I didn't catch that — try again a bit closer to the mic.");
  return text;
}
module.exports = { PROVIDERS, KEY_PROVIDERS, isCodingTask, orderFor, accessMode, echoOn, hasOwnKeys, assertFreeModel, routeChat, testProvider, friendlyError, sanitizeMessages, transcribeGroq, WHISPER_MODEL };
