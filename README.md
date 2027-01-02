# Wave AI 1.4.0

AI chat for Windows with two ways in: **sign in with Echo** (instant setup,
uses Echo's Wave AI endpoint and Echo's caps) or **your own free keys**
(Groq / Gemini / OpenRouter Free). Wave auto-switches between them when a
limit hits. The Gemini key stays on Echo's server — no secret is embedded
in the app, and Wave only ever calls Echo login + Wave chat (never your
Echo chats, friends or profile).

## How routing works
- Signed in to Echo, normal chat → **Echo Wave** first (caps: 50 messages/day,
  200 admin, 450/day global, 6/minute), then Groq, Gemini, OpenRouter Free.
- Coding / website-help / Live → own keys first (Echo replies are shorter and
  rate-limited), Echo as fallback.
- Not signed in: quick → Groq first; coding/website → Gemini first.
- If a provider hits its free limit (429) or fails, the same chat history is handed to the next provider silently. No provider label is shown after messages (optional debug toggle in Settings).
- Paid providers are not built in. OpenRouter models must be `openrouter/free` or end in `:free` — paid models are blocked in code. When all free limits run out, Wave stops. It cannot charge you.

## Setup
Easiest: install, open Settings, **sign in with your Echo account** (2FA
supported). Wave works straight away; password is never stored, only the
encrypted session cookie. Sign out any time in Settings.

Or add your own free keys (no card):
1. Unzip and run **Wave AI.exe** (SmartScreen may warn because it isn't code-signed — More info → Run anyway).
2. First launch opens Settings. Add at least one key:
   - Groq: https://console.groq.com/keys → Create API Key
   - Gemini: https://aistudio.google.com/apikey → Create API key (use a **new project**)
   - OpenRouter: https://openrouter.ai/keys → Create Key
3. Paste keys, Save, chat. Keys are encrypted on your PC only (Windows DPAPI).

## Wave Live voice mode
Tap **🎙 Wave Live** → Start talking. Animated orb/waveform, mute, interrupt
(talk over Wave or tap Interrupt), End (or Esc). Speech recognition uses the
browser voice if available, otherwise records and transcribes with free Groq
Whisper (`whisper-large-v3-turbo`) using your Groq key (Echo mode alone
can't transcribe). Replies come through the same router (own keys fastest
first, Echo fallback — Echo's 6/minute cap applies in Echo mode) and are spoken sentence-by-sentence in a
female en-GB voice by default. The transcript is saved into the chat.
Honest limit: turn-based, not a real-time audio model like Gemini Live — expect
a short thinking pause, and headphones help stop Wave hearing herself.

## Features
Chats + projects, Website-help mode (beginner step-by-step, complete files), HTML Preview + Export index.html, code copy buttons, attach text/code files, settings with provider status.

## Honest limits
Free quotas change and are per-account; model names in Settings can be updated if a provider renames them. Not code-signed (paid certificate). Auto-update is built in (electron-updater + GitHub Releases, like Velo) but needs the Wave-AI GitHub repo + first release — see Wave-AI-autoupdate-setup.md. Updates only work in the NSIS-installed version, not the portable zip.

## 1.0.1
Live local date/time/timezone is injected fresh into every message, and a live clock/date shows in the header, ticking every second — so Wave knows what time it is right now.
