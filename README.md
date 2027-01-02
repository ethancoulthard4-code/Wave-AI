# Wave AI 1.5.0

AI chat for Windows that works **immediately** — no sign-in and no API key
required. Out of the box, Wave uses free built-in mode (a Cloudflare proxy).
**Sign in with Echo** for higher per-user limits, or add **your own free
keys**. Wave auto-switches when a limit hits. No secret is embedded in the
app, and Wave never shows upstream provider names in chat replies.

## How routing works
1. Signed in to Echo → **Echo Wave** first (caps: 50 messages/day, 200 admin,
   450/day global, 6/minute), then your own keys if you saved any, then free
   built-in mode if needed.
2. Not signed in, but you added your own keys → those keys, with silent
   auto-switching (quick chat prefers the fast key; coding / website-help
   prefers the coding key).
3. Default (no Echo, no keys) → free built-in mode at
   `https://wave-ai-proxy.echochatuk.workers.dev`.

If free built-in mode hits its anonymous cap (HTTP 429), Wave asks you to
sign in with Echo or paste your own free key in Settings. Paid providers are
not built in. OpenRouter models must be `openrouter/free` or end in `:free`
— paid models are blocked in code. When limits run out, Wave stops. It
cannot charge you.

Settings shows the active mode: **Free Built-in Mode**, **Echo Account
(Higher Limits)**, or **Custom Keys**.

## Setup
Install and open Wave — chat and Wave Live work straight away in free
built-in mode.

For higher limits: open Settings and **sign in with your Echo account**
(2FA supported). Password is never stored, only the encrypted session
cookie. Sign out any time in Settings.

Or add your own free keys (no card):
1. Unzip and run **Wave AI.exe** (SmartScreen may warn because it isn't code-signed — More info → Run anyway).
2. Open Settings and add a key:
   - Groq: https://console.groq.com/keys → Create API Key
   - Gemini: https://aistudio.google.com/apikey → Create API key (use a **new project**)
   - OpenRouter: https://openrouter.ai/keys → Create Key
3. Paste keys, Save. Keys are encrypted on your PC only (Windows DPAPI).

## Wave Live voice mode
Tap **🎙 Wave Live** → Start talking. Animated orb/waveform, mute, interrupt
(talk over Wave or tap Interrupt), End (or Esc). Speech recognition uses the
browser voice if available, otherwise records and transcribes with free
Whisper when a Groq key is saved. Replies come through the same router
(Echo when signed in, otherwise own keys, otherwise free built-in mode) and
are spoken sentence-by-sentence in a female en-GB voice by default. The
transcript is saved into the chat.
Honest limit: turn-based, not a real-time audio model — expect a short
thinking pause, and headphones help stop Wave hearing herself.

## Features
Chats + projects, Website-help mode (beginner step-by-step, complete files), HTML Preview + Export index.html, code copy buttons, attach text/code files, settings with active mode and provider status.

## Honest limits
Free quotas change and are per-account / per-IP; model names in Settings can be updated if a provider renames them. Not code-signed (paid certificate). Auto-update is built in (electron-updater + GitHub Releases, like Velo) but needs the Wave-AI GitHub repo + first release — see Wave-AI-autoupdate-setup.md. Updates only work in the NSIS-installed version, not the portable zip.

## 1.0.1
Live local date/time/timezone is injected fresh into every message, and a live clock/date shows in the header, ticking every second — so Wave knows what time it is right now.
