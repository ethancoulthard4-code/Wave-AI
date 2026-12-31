# Wave AI 1.0.1

Free-only AI chat for Windows. **Completely separate from Echo** — it never uses Echo's Gemini key, Wave caps, Cloudflare or balance.

## How routing works
- Quick questions → **Groq** first (fast), then Gemini, then OpenRouter Free.
- Coding / website-help mode → **Gemini** first, then Groq, then OpenRouter Free.
- If a provider hits its free limit (429) or fails, the same chat history is handed to the next provider silently. No provider label is shown after messages (optional debug toggle in Settings).
- Paid providers are not built in. OpenRouter models must be `openrouter/free` or end in `:free` — paid models are blocked in code. When all free limits run out, Wave stops. It cannot charge you.

## Setup (free keys, no card)
1. Unzip and run **Wave AI.exe** (SmartScreen may warn because it isn't code-signed — More info → Run anyway).
2. First launch opens Settings. Add at least one key:
   - Groq: https://console.groq.com/keys → Create API Key
   - Gemini: https://aistudio.google.com/apikey → Create API key (use a **new project**, not Echo's)
   - OpenRouter: https://openrouter.ai/keys → Create Key
3. Paste keys, Save, chat. Keys are encrypted on your PC only (Windows DPAPI).

## Features
Chats + projects, Website-help mode (beginner step-by-step, complete files), HTML Preview + Export index.html, code copy buttons, attach text/code files, settings with provider status.

## Honest limits
Free quotas change and are per-account; model names in Settings can be updated if a provider renames them. Not code-signed (paid certificate). Auto-update is built in (electron-updater + GitHub Releases, like Velo) but needs the Wave-AI GitHub repo + first release — see Wave-AI-autoupdate-setup.md. Updates only work in the NSIS-installed version, not the portable zip.

## 1.0.1
Live local date/time/timezone is injected fresh into every message, and a live clock/date shows in the header, ticking every second — so Wave knows what time it is right now.
