# Wave AI 1.5.0

AI chat for Windows that works **straight away** — no sign-in, no API key
and **no Groq account required**. Out of the box Wave uses free built-in
mode: a small Cloudflare Worker proxy
(`wave-ai-proxy.echochatuk.workers.dev`) that auto-switches between
**Cloudflare Workers AI, Google Gemini and OpenRouter Free**. Keys live as
secrets on the proxy, never in the app. For higher limits you can sign in
with Echo, or add your own free keys.

Download: **Wave-AI-Setup-1.5.0.exe** from
[GitHub Releases](https://github.com/ethancoulthard4-code/Wave-AI/releases/latest)
(SmartScreen may warn because it isn't code-signed — More info → Run anyway).

## How routing works
- **Free built-in mode (default):** quick chat → Workers AI → Gemini →
  OpenRouter Free; coding / website-help → Gemini → Workers AI →
  OpenRouter Free. Switching is silent, chat history carries over, and no
  provider label is shown after messages.
- **Signed in to Echo:** Echo's Wave endpoint first (caps: 50 messages/day,
  200 admin, 450/day global, 6/minute), then free built-in / own keys.
  Wave only calls Echo login + Wave chat — never your Echo chats, friends
  or profile. Password is never stored, only the encrypted session cookie.
- **Your own free keys (optional):** Gemini and/or OpenRouter keys saved in
  Settings are encrypted on your PC only (Windows DPAPI) and used with the
  same silent auto-switching. A Groq key is still accepted if you already
  have one, but it is **not required** for anything except the Live
  transcription fallback below.
- Paid providers are not built in. OpenRouter models must be
  `openrouter/free` or end in `:free` — paid models are blocked in code.
  When every free limit runs out, Wave stops. It cannot charge you.

## Free built-in limits
The proxy is rate-limited so nobody can burn it out: **12 requests/minute
and 60/day per IP, 1,000/day globally**. Workers AI is hard-capped at
**4,000 estimated Neurons/day** in the proxy — well under Cloudflare's
10,000/day free allocation, which is shared with Echo's voice-note
transcripts — so Wave stops using Workers AI before any paid usage and
falls through to Gemini/OpenRouter. If you hit the anonymous cap, sign in
with Echo or add your own free key in Settings.

## Setup
1. Install **Wave-AI-Setup-1.5.0.exe** and open Wave. Chat works
   immediately in free built-in mode.
2. Optional, for higher limits: Settings → **Sign in with Echo** (2FA
   supported), or paste your own free key:
   - Gemini: https://aistudio.google.com/apikey → Create API key (use a
     **new project**, not Echo's)
   - OpenRouter: https://openrouter.ai/keys → Create Key
3. Tap **Test** next to a key to check it works, then Save.

## Wave Live voice mode
Tap **🎙 Wave Live** → Start talking. Animated orb/waveform, mute,
interrupt (talk over Wave or tap Interrupt), End (or Esc). Wave answers
with instant varied filler — "One moment, let me check that for you",
"Hang on a sec…", "Hmm, let me think…" — while the real reply loads, then
speaks it sentence-by-sentence in a female en-GB voice by default. The
transcript is saved into the chat, and live local date/time is injected
into every message so Wave knows what time it is.

Honest limits: Live is turn-based, not a real-time audio model like
Gemini Live, so there's a short thinking pause the filler covers.
Speech recognition uses the browser voice if available; otherwise it
records and transcribes with Groq Whisper, which needs your own Groq key
— without one, use typed chat. Headphones help stop Wave hearing herself.

## Features
Chats + projects, Website-help mode (beginner step-by-step, complete
files), HTML Preview + Export `index.html`, code copy buttons, attach
text/code files, live clock in the header, Settings with active mode
(Free Built-in / Echo Account / Custom Keys) and key test buttons.

## Auto-update
The installed (NSIS Setup) version updates itself silently in the
background from GitHub Releases and only asks you to restart when the new
version is ready. The portable zip does **not** auto-update — install the
Setup exe if you want updates.

## Honest limits
- Free quotas change without notice and are per-IP / per-account; when
  they run out Wave stops rather than charging you.
- Free built-in mode is shared and capped (see above) — it's for trying
  Wave and light use, not unlimited chat.
- Not code-signed (that needs a paid certificate), so SmartScreen warns
  on first install.
- Live voice is turn-based with a thinking pause, not true real-time
  audio, and transcription fallback needs a Groq key.
- Model names in Settings may need updating if a provider renames them.
