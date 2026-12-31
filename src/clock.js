// Live local date/time context, generated fresh for every message.
function liveContext(now = new Date(), timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });
  return `Current local date and time: ${fmt.format(now)} (${timeZone}). ` +
    'Use this as the current date/time for time-sensitive answers; do not rely on your training cutoff for what today is.';
}
// Returns a copy of messages with the live context merged into the system
// message (inserted first if there is none). Original array is untouched,
// so stored chat history never accumulates stale timestamps.
function withLiveContext(messages, now = new Date(), timeZone) {
  const ctx = liveContext(now, timeZone);
  const out = messages.map(m => ({ ...m }));
  const sys = out.find(m => m.role === 'system');
  if (sys) sys.content = `${sys.content}\n\n${ctx}`;
  else out.unshift({ role: 'system', content: ctx });
  return out;
}
module.exports = { liveContext, withLiveContext };
