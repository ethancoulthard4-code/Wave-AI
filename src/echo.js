// Wave AI <-> Echo account mode (1.4.0).
// Scope is deliberately narrow: this module ONLY calls Echo's login,
// login/2fa, wave/chat and logout endpoints. It never touches Echo chats,
// friends, profile or any other Echo data. The Gemini key stays server-side
// in Cloudflare; nothing secret is embedded in the app. Echo's own caps
// apply server-side: 50 Wave messages/day per user (200 admin), 450/day
// global, 6/minute.
const ECHO_BASE = 'https://echochatuk.pages.dev';
const ECHO_CAPS = { userDaily: 50, adminDaily: 200, globalDaily: 450, perMinute: 6 };

function parseSessionCookie(headers) {
  let raw = [];
  try { if (headers?.getSetCookie) raw = headers.getSetCookie(); } catch {}
  if (!raw.length) { const one = headers?.get?.('set-cookie'); if (one) raw = [one]; }
  for (const line of raw) {
    const m = String(line).match(/(?:^|,\s*)echo_session=([^;,]+)/);
    if (m && m[1]) return 'echo_session=' + m[1];
  }
  return '';
}

async function echoRequest(path, { method = 'POST', cookie = '', body } = {}, fetchFn = fetch) {
  const r = await fetchFn(ECHO_BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await r.json().catch(() => ({}));
  return { status: r.status, ok: r.ok, data, cookie: parseSessionCookie(r.headers) };
}

function loginResult(res) {
  if (res.data?.twoFactorRequired)
    return { ok: false, twoFactorRequired: true, challengeToken: res.data.challengeToken || '' };
  if (!res.ok || !res.cookie) {
    const e = new Error(res.data?.error || 'Echo sign-in failed (HTTP ' + res.status + ').');
    e.status = res.status; throw e;
  }
  const u = res.data.user || {};
  return { ok: true, cookie: res.cookie,
    user: { username: u.username || '', displayName: u.displayName || u.display_name || '' } };
}

async function echoLogin(username, password, fetchFn = fetch) {
  return loginResult(await echoRequest('/api/login',
    { body: { username: String(username || '').trim(), password: String(password || '') } }, fetchFn));
}
async function echoLogin2fa(challengeToken, code, fetchFn = fetch) {
  return loginResult(await echoRequest('/api/login/2fa',
    { body: { challengeToken: String(challengeToken || ''), code: String(code || '').trim() } }, fetchFn));
}
async function echoLogout(cookie, fetchFn = fetch) {
  if (!cookie) return { ok: true };
  try { await echoRequest('/api/logout', { cookie, body: {} }, fetchFn); } catch {}
  return { ok: true };
}

// Convert Wave's OpenAI-style history to Echo Wave's {message, history:[{me,text}]}.
function toEchoPayload(messages, now = new Date()) {
  const list = (messages || []).filter(m => m && m.content);
  const lastUserIdx = list.map(m => m.role).lastIndexOf('user');
  if (lastUserIdx < 0) throw new Error('Nothing to ask Wave.');
  let message = String(list[lastUserIdx].content).trim();
  // Echo Wave caps a message at 2000 chars; longer asks belong on own keys.
  if (message.length > 2000) {
    const e = new Error('That message is too long for Echo Wave (2000 characters) — own keys handle long/coding asks.');
    e.status = 413; throw e;
  }
  const system = list.filter(m => m.role === 'system').map(m => String(m.content)).join('\n')
    .split('\n\nCurrent local date and time:')[0].trim();
  if (system && system.length < 600 && !/^You are Wave, a friendly AI assistant/.test(system))
    message = ('[Instructions: ' + system + ']\n\n' + message).slice(0, 2000);
  const history = list.slice(0, lastUserIdx)
    .filter(m => m.role === 'user' || m.role === 'assistant')
    .slice(-10)
    .map(m => ({ me: m.role === 'user', text: String(m.content).slice(0, 1000) }));
  return { message, history, clientTime: now.toISOString(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/London' };
}

const OFFLINE_REASONS = {
  user_quota: 'Echo Wave daily limit reached for this account (50/day, 200 for admin) — it resets at midnight Pacific time.',
  global_quota: 'Echo Wave has hit its global daily limit (450/day) — try own keys or tomorrow.',
  throttled: 'Echo Wave rate limit (6 messages/minute) — slow down a touch.',
  not_configured: 'Echo Wave is not configured on the server right now.',
  upstream: 'Echo Wave had an upstream error.',
  empty: 'Ask Wave something first.',
};

async function echoWaveChat(cookie, messages, fetchFn = fetch) {
  if (!cookie) { const e = new Error('Not signed in to Echo.'); e.status = 401; throw e; }
  const res = await echoRequest('/api/wave/chat', { cookie, body: toEchoPayload(messages) }, fetchFn);
  if (res.status === 401) {
    const e = new Error('Echo session expired — sign in to Echo again in Settings.');
    e.status = 401; throw e;
  }
  if (!res.ok) {
    const e = new Error(res.data?.error || ('Echo Wave failed (HTTP ' + res.status + ').'));
    e.status = res.status; throw e;
  }
  const d = res.data || {};
  if (d.reply) return String(d.reply); // includes safety/support replies: never bypass via fallback
  const e = new Error(OFFLINE_REASONS[d.reason] || 'Echo Wave is offline right now.');
  e.status = d.reason === 'user_quota' || d.reason === 'global_quota' || d.reason === 'throttled' ? 429 : 503;
  e.reason = d.reason || 'offline';
  throw e;
}

module.exports = { ECHO_BASE, ECHO_CAPS, parseSessionCookie, echoLogin, echoLogin2fa,
  echoLogout, echoWaveChat, toEchoPayload };
