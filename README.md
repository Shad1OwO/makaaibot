# CrabLouge

A Discord bot **and** a web control panel for running a Discord server: moderation cases, join flows,
auto responders, server settings and a full audit trail - in one place.

```text
  Discord gateway            Express API                React panel
        |                        |                          |
   discord.js client  --->  REST + SQLite  <---  Vite/React 19 build
```

## What is in the box

| Area | What you get |
| --- | --- |
| **Overview** | Members, online count, cases this day, 7-day joins, activity chart, moderation mix, recent cases and audit entries |
| **Moderation** | Create warn / timeout / kick / ban / unban actions from the panel, filter and search cases, revoke active cases |
| **Members** | Roster with join dates, active timeouts, case counts and a risk label derived from history |
| **Automations** | Welcomer (templated message + optional DM), auto roles with delay, auto responders (contains / exact / starts), event logging |
| **Server builder** | Create / rename / delete / reorder channels and categories (text, voice, announcement, forum), create / edit / delete / reorder roles with a permission toggle grid |
| **Reaction roles** | Self-assign role panels: post an embed, members react with an emoji to gain (or drop) the matching role. Single-pick or multi-pick, optional gate role |
| **Settings** | Moderation policy (reason required, DM on action, escalation window), log channels and events, welcome defaults, auto roles, timezone |
| **Audit log** | Every settings change, automation edit, structure change and moderation action, with actor and timestamp |
| **Bot status** | Gateway connection, latency, uptime, slash command catalogue and the invite link |

Moderation taken from Discord through `/mod member ...` is written into the same case log, so the panel and
the server never disagree.

### Screenshots

| Sign in | Overview |
| --- | --- |
| ![Sign in](docs/screenshots/01-sign-in.png) | ![Overview](docs/screenshots/02-overview.png) |

| Moderation | Automations |
| --- | --- |
| ![Moderation](docs/screenshots/03-moderation.png) | ![Automations](docs/screenshots/05-automations.png) |

| Members | Settings | Audit log |
| --- | --- | --- |
| ![Members](docs/screenshots/04-members.png) | ![Settings](docs/screenshots/06-settings.png) | ![Audit log](docs/screenshots/07-audit.png) |

| Reaction roles | Panel editor |
| --- | --- |
| ![Reaction roles](docs/screenshots/14-reaction-roles.png) | ![Panel editor](docs/screenshots/15-reaction-editor.png) |

| Server builder | Role editor | Roles list |
| --- | --- | --- |
| ![Server builder](docs/screenshots/11-server-builder.png) | ![Role editor](docs/screenshots/12-role-editor.png) | ![Roles](docs/screenshots/13-roles-list.png) |

| Bot status | Server picker | Mobile |
| --- | --- | --- |
| ![Bot status](docs/screenshots/08-bot-status.png) | ![Servers](docs/screenshots/09-servers.png) | ![Mobile](docs/screenshots/10-mobile-overview.png) |

## Quick start (demo mode, no Discord app needed)

```bash
npm install
npm run dev        # API on :4310, panel on :5180
```

Open <http://localhost:5180>, press **Enter demo workspace**. The database is seeded with three sample
servers (Crab Shores, Tidewater Guild, Rockpool Labs) and live-looking activity, cases and automations.

> Demo mode is automatic when `DISCORD_CLIENT_ID` is empty. It never contacts Discord.

## Connect a real Discord server

### 1. Create the Discord application

1. Open <https://discord.com/developers/applications> -> **New Application**, name it (this becomes the bot name).
2. **Bot** tab: press **Reset Token** and copy it once. Also switch on these two privileged intents:
   - **Server Members Intent** - needed for joins/leaves, member lists, auto roles.
   - **Message Content Intent** - needed for auto responder trigger phrases.
   (Kicks, bans and timeouts work without either intent; reads come from the gateway.)
3. **OAuth2** tab: copy the **Client ID** and **Client Secret**.
4. **OAuth2 -> Redirects**: add exactly

   ```text
   http://localhost:4310/auth/discord/callback
   ```

   If you serve the panel on another host/port, add that URL instead and set `DISCORD_REDIRECT_URI` to it.

### 2. Fill in `.env`

```bash
cp .env.example .env
```

```dotenv
DISCORD_BOT_TOKEN=MTIz...your-bot-token
DISCORD_CLIENT_ID=123456789012345678
DISCORD_CLIENT_SECRET=your-client-secret
DISCORD_REDIRECT_URI=http://localhost:4310/auth/discord/callback
SESSION_SECRET=<paste the output of the node one-liner below>
# optional: register slash commands instantly while developing
DISCORD_DEV_GUILD_ID=123456789012345678
```

Generate the session secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Verify everything before starting the panel:

```bash
npm run doctor
```

It checks the bot token, whether the client id matches that token, the client secret, the registered redirect URI,
the two privileged intents and your dev guild - printing OK / FAIL / SKIP per line. Re-run it after any credential change.

Then restart the app. The console should print `[bot] online as <name>#<tag> in N server(s)`, and the
sign-in screen switches from *demo* to **Continue with Discord**.

### 3. Invite the bot to a server

Open **Bot status** in the panel (or the **Servers** page) and press *Add CrabLouge* - the invite link already carries
the required permissions:

| Permission | Why |
| --- | --- |
| View Channels | Read message events and channel lists |
| Manage Roles | Auto roles, and assigning roles it creates |
| Kick / Ban / Moderate Members | The three destructive actions |
| Manage Channels | Server builder: create/rename/reorder/delete channels |
| View Audit Log | Correlate actions with Discord's own log |
| Send Messages / Embed Links / Read Message History / Manage Messages | Welcome messages, logging mirror, auto responder replies |

Pick the server, confirm, then check in **Bot status** that *Connected* is green and the server appears.

### 4. First-run checklist in the panel

1. **Settings -> Moderation policy**: choose the mod-log channel, decide whether reasons are mandatory (on by default),
   turn on *DM the member when an action is applied* if you want members notified, set the timezone.
2. **Settings -> Event logging**: pick the log channel and which events to mirror.
3. **Settings -> Welcomer defaults / Auto roles**: pick a welcome channel and the roles auto-granted on join.
4. **Automations**: add your first welcome flow or auto responder.
5. Try `/mod member warn` in Discord - it should appear in **Moderation** and **Audit log** within seconds.

Derived-server check: auto role needs the bot's role **above** the roles it grants, and
`Manage Roles`/`Moderate Members` must not be blocked by a channel permission overwrite.

### 5. Going to production

Production is one process on one port: it serves the built panel **and** the API, and holds the Discord gateway
connection. The three commands are:

```bash
npm ci                     # install exactly what package-lock.json pins
npm run build              # dist/web (panel) + dist/server (API)
npm start                  # single process, single port: panel AND API
```

After `npm start`, open `http://localhost:4310` - the panel is there, not on 5180. (5180 is the Vite dev server
used by `npm run dev`; a production deploy never runs it.)

Optional, if you want a leaner install after the build:

```bash
npm prune --omit=dev       # drop the build toolchain, keep runtime deps
```

Verified by deploying `main` into a clean temporary clone with no `node_modules`, `dist` or `.env`:
`npm ci` (19-46s) -> `npm run build` (~5s) -> `npm start` served the panel (`/` plus `/assets/*.js`), answered
`/api/health`, created the SQLite file, and kept working after `npm prune --omit=dev`.

#### Environment for a deployment

`.env` is gitignored, so a deployed copy needs its own. Set these in the host's environment-variable panel (or
write a `.env` next to `package.json` - both work):

```dotenv
PORT=4310
PUBLIC_URL=https://panel.example.com     # the address people type; origin checks use it
SESSION_SECRET=<random 32-byte hex>      # changing it signs everyone out
NODE_ENV=production
SECURE_COOKIES=1                         # only if you serve it over HTTPS

DISCORD_BOT_TOKEN=...
DISCORD_CLIENT_ID=...
DISCORD_CLIENT_SECRET=...
DISCORD_REDIRECT_URI=https://panel.example.com/auth/discord/callback
# or, for a single-machine panel with no Discord sign-in:
AUTH_MODE=password
PANEL_PASSWORD=<long string>

SUMMARY_API_KEY=...                      # AI for /summarize + /draw (or GEMINI_API_KEY)
OURTAROT_API_URL=https://ourtarot.vercel.app/api/draw
OURTAROT_API_KEY=...
```

Generate the secret with
`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

Two settings that most often break a deploy:

- **`SECURE_COOKIES=1` behind HTTPS.** Verified: it adds the `Secure` flag to the session cookie, so a browser
  only sends it over HTTPS. Set it to `1` when the panel is served over HTTPS, and leave it `0` for plain
  `http://localhost` - otherwise the browser silently drops the cookie and every request looks signed out.
- **A stable `SESSION_SECRET`.** When unset, a random secret is generated per boot (the log warns
  `SESSION_SECRET is unset`), so every restart signs everyone out. Setting it keeps sessions across restarts.

`PUBLIC_URL` is the address people type; it becomes the panel link `/crab` posts and is one of the origins allowed
for state-changing requests. The request's own `Host` is also allowed, so a stale `PUBLIC_URL` behind a correctly
configured reverse proxy does not lock you out - but a genuinely foreign `Origin` is rejected with `403`
(verified), which is the CSRF guard doing its job.

Requirements on the host: **Node 24 or newer** (checked: 26.x) and a writable directory for the database
(`DATABASE_PATH`, default `.data/crablouge.db`). No native modules and no separate database server - it uses
`node:sqlite`, so `npm ci` needs no compiler.

#### Deploying to a hosted platform

Any host that runs a Node process works (Railway, Render, Fly, a VPS, Docker). Configure it as:

```text
Build command:  npm ci && npm run build
Start command:  npm start
Health check:   /api/health
```

Keep the start command to **exactly one instance**: the Discord gateway connection and the SQLite file must not be
shared by two replicas. Put `DATABASE_PATH` on a persistent volume if the platform has ephemeral storage, or the
moderation log, settings and sessions are lost on redeploy.

#### VPS, systemd or `pm2`

Something has to keep the process alive across reboots and crashes:

```ini
# /etc/systemd/system/crablouge.service
[Unit]
Description=CrabLouge Discord bot + panel
After=network.target

[Service]
Type=simple
User=crablouge
WorkingDirectory=/srv/crablouge
EnvironmentFile=/srv/crablouge/.env
ExecStart=/usr/bin/node --enable-source-maps dist/server/index.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now crablouge
sudo journalctl -u crablouge -f        # the boot log names the auth mode and both AI engines
```

Equivalents: `pm2 start dist/server/index.js --name crablouge`, or `docker run` with the same env vars and a
volume for `.data`.

#### Updating a deployment

```bash
git pull
npm ci && npm run build
sudo systemctl restart crablouge        # or: pm2 restart crablouge / redeploy the platform app
```

Slash commands re-register on every boot. **Global** commands can take up to an hour to propagate, so set
`DISCORD_DEV_GUILD_ID` while testing and remove it when you are done. Changing `DISCORD_BOT_TOKEN` needs a restart.
A restart briefly drops the gateway connection: Discord replays missed events, so moderation history is not lost.

#### Checking a live deployment

```bash
curl -s https://panel.example.com/api/health     # {"ok":true,"demoMode":false,...}
npm run doctor                                   # verifies token, intents and redirect URI
```

`demoMode:true` after a deploy means Discord credentials are missing - the app deliberately runs on sample data
rather than crashing.

## Slash commands

| Command | What it does |
| --- | --- |
| `/mod member ban|kick|timeout|warn` | Moderate a member; every action is written to the same case log the panel shows |
| `/mod history` | Check a member's active timeout case |
| `/summarize messages:<2-200> private:<true|false>` | Read the previous messages in the channel and post a summary |
| `/draw spread:<single|three|five|seven|deck> question:<text> reversed:<bool> rate:<0-100> private:<bool>` | Tarot reading drawn from the OurTarot API, interpreted in Thai by the AI |
| `/crab` | Link to the panel |

### /summarize

```text
/summarize messages:50
```

Reads up to `messages` (default 20, max 500 via `SUMMARY_MAX_MESSAGES`) messages posted *before* the command in the
current channel, then summarises them.

Two engines:

- **AI** (used whenever an API key is set) - the whole conversation is sent to the configured provider (see
  [AI providers](#ai-providers)) with a prompt that asks for what the members were *discussing*: topics, decisions,
  open questions, promised actions. It writes in the language the members used (Thai stays Thai), merges consecutive
  messages per author, and ignores bot chatter when humans spoke.
- **Offline** - with no key, or if the provider errors/times out, a built-in extractive summarizer answers instead:
  participant counts, recurring keywords and the highest-scoring lines. **No message ever leaves the machine in
  this mode.** When it answers because the AI failed, the embed footer says `Offline summary (AI failed)` plus the
  provider error, so a green-looking summary can never be mistaken for an AI one.

The API prints which engine is active on boot (`/summarize: AI engine <model> via <provider> @ <url>`), and the
panel's **Bot status** page shows the same.

When the provider fails, the console explains why instead of just degrading quietly:

```text
[summary] AI summarisation failed: HTTP 401: [code=invalid_api_key] api key not found
[summary] provider detail: status=401 finish_reason=n/a completion_tokens=n/a reasoning_tokens=n/a model=deepseek-v4.1-flash-eco
[summary] provider body: {"error":{"code":"invalid_api_key","message":"[code=invalid_api_key] api key not found",...}}
```

### AI providers

`/summarize` and `/draw` share one provider. Two wire formats are supported, and both commands switch together:

| `AI_PROVIDER` | Wire format | Key | Notes |
| --- | --- | --- | --- |
| `openai` (default) | `POST <baseUrl>/chat/completions` | `SUMMARY_API_KEY` | Any OpenAI-compatible endpoint: OpenAI, DeepSeek, Ollama, vLLM, a private gateway |
| `gemini` | `POST <baseUrl>/models/<model>:generateContent` | `GEMINI_API_KEY` or `GOOGLE_API_KEY` | Google's native API (default `gemini-2.5-flash`) |

**Selection order** - the existing setup never changes unless you ask it to:

1. `AI_PROVIDER` wins when set (`openai` or `gemini`)
2. a `GEMINI_API_KEY` (or `GOOGLE_API_KEY`) with **no** `SUMMARY_API_KEY` selects Gemini
3. a `SUMMARY_MODEL`/`GEMINI_MODEL` starting with `gemini` selects Gemini
4. otherwise the OpenAI-compatible path is used

```dotenv
# Option A - OpenAI-compatible (unchanged)
SUMMARY_API_KEY=sk-...
SUMMARY_BASE_URL=https://api.openai.com/v1
SUMMARY_MODEL=gpt-4o-mini

# Option B - Gemini (this key alone is enough)
GEMINI_API_KEY=AIza...
GEMINI_MODEL=gemini-2.5-flash          # optional, this is the default
GEMINI_BASE_URL=https://generativelanguage.googleapis.com/v1beta   # optional
```

Each provider keeps its own base URL, so a `SUMMARY_BASE_URL` pointing at a private gateway is never reused as a
Gemini endpoint. The key is sent as an `x-goog-api-key` header, never in the URL, so it cannot end up in a log line.

The two providers are handled by the same code path in [src/server/services/ai.ts](src/server/services/ai.ts):
clipping, retries, the reasoning-budget recovery and the failure diagnostics are identical, and only the wire format
differs.

| Concern | OpenAI-compatible | Gemini |
| --- | --- | --- |
| Auth | `Authorization: Bearer` | `x-goog-api-key` header |
| Output cap | `max_tokens` | `generationConfig.maxOutputTokens` |
| Thinking knob | `reasoning_effort` | `thinkingConfig.thinkingBudget` (2.5 family) / `thinkingLevel` (Gemini 3) |
| Hidden reasoning | `reasoning_content` | `parts[]` marked `thought: true` (dropped, never shown) |
| Reasoning tokens | `completion_tokens_details.reasoning_tokens` | `usageMetadata.thoughtsTokenCount` |
| Safety blocks | provider error message | `promptFeedback.blockReason` reported by name |

Gemini thinking is billed against `maxOutputTokens`, so the same trap applies: a model can spend the whole budget
thinking and return nothing. Handling is family-specific because the API is:

- **2.5 Flash / Flash Lite** - thinking is explicitly set to `0` when `SUMMARY_THINKING_BUDGET` is `0`, so the
  visible answer always has the whole budget.
- **Gemini 3** - `thinkingLevel` is sent instead (`minimal` is downgraded to `low`, which every Gemini 3 model accepts).
- **2.5 Pro** - nothing is sent unless you configure a budget, because it rejects `thinkingBudget: 0`.

If a model still burns the budget on thinking, the retry **both doubles the tokens and lifts the thinking cap** -
doubling alone would repeat the same condition and fail again.

### Thinking budget

Reasoning models spend hidden "thinking" tokens before writing the answer. CrabLouge splits the budget so the
thinking can never starve the reply:

| Setting | Env | `settings.json` | Meaning |
| --- | --- | --- | --- |
| Thinking budget | `SUMMARY_THINKING_BUDGET` | `summarizer.thinkingBudget` | Tokens reserved for hidden reasoning (`0` = provider default, or off on Gemini 2.5 Flash) |
| Answer tokens | `SUMMARY_ANSWER_TOKENS` | `summarizer.answerTokens` | Tokens reserved for the visible answer |
| Reasoning effort | `SUMMARY_REASONING_EFFORT` | `summarizer.reasoningEffort` | Optional hint: `minimal`, `low`, `medium`, `high` |
| Legacy total | `SUMMARY_MAX_TOKENS` | `summarizer.maxTokens` | Single total budget, used only when the split is absent |
| Request timeout | `SUMMARY_REQUEST_TIMEOUT_SECONDS` | `summarizer.requestTimeoutSeconds` | How long one provider call may run (5-180, default 60) |

`max_tokens` sent to the provider is **thinking + answer**. If the model still burns the whole budget on reasoning
it is retried once at double the budget, and only then falls back to the offline engine.

A **timeout is never retried** - it already consumed the whole request budget, and a second attempt would only
double the wait for whoever is typing in Discord. `/summarize` and `/draw` derive their own deadlines from
`SUMMARY_REQUEST_TIMEOUT_SECONDS`, so the provider's timeout is always the tighter of the two.

Values can live in either place. **Environment variables win over `settings.json`**, which wins over defaults:

```bash
cp settings.example.json settings.json     # then edit
```

```json
{
  "summarizer": {
    "model": "deepseek-v4.1-flash-eco",
    "thinkingBudget": 512,
    "answerTokens": 1500,
    "reasoningEffort": "low"
  }
}
```

`settings.json` is optional, is re-read when it changes (no restart), and is validated against
[settings.schema.json](settings.schema.json) - editors with JSON-schema support get completion and inline errors.
A malformed file is reported once and ignored, never fatal.

Verified against a live reasoning model: with the split in place a 25-message conversation summarises cleanly at
`thinking=0, answer=2000` (5.2s) and again at `thinking=128, answer=1500` (6.6s) with no empty completion.

Guardrails: 30-second cooldown per channel, count clamped to 2-500, `SUMMARY_ALLOWED_CHANNEL_IDS` can restrict it to
specific channels, a hard deadline derived from `SUMMARY_REQUEST_TIMEOUT_SECONDS`, one retry on transient provider
errors, and `private:true` keeps the result ephemeral. Requires the
**Read Message History** permission (already in the invite link).

### /draw

```text
/draw spread:three question:should I ship the rework this cycle?
/draw spread:deck reversed:false
/draw spread:seven rate:75
```

Calls `OURTAROT_API_KEY`-protected `https://ourtarot.vercel.app/api/draw` in the order the service expects, and maps
the returned deck indices (0-77) onto the standard 78-card tarot deck.

| Option | Meaning |
| --- | --- |
| `spread` | `single`, `three`, `five`, `seven` or `deck` (all 78 cards) |
| `question` | Optional question, shown and used by the interpretation |
| `reversed` | Allow reversed cards. Defaults to `OURTAROT_REVERSED_ENABLED` |
| `rate` | 0-100: percent chance a card is reversed. Defaults to `OURTAROT_REVERSED_RATE` |
| `private` | Only show the reading to you |

**Three API calls per draw**, because the service has no "draw N cards" action:

```text
POST /api/draw  {"action":"shuffle","size":78,"rounds":3}          -> {"order":[...78 shuffled indices...]}
POST /api/draw  {"action":"cut","order":[...]}                     -> {"cutIndex":n,"order":[...cut deck...]}
POST /api/draw  {"action":"orient","count":3,"enabled":true,"rate":0.5}  -> {"reversed":[false,true,false]}
```

The drawn cards are the **top `count` entries of the cut order** - not the shuffle order - so the cut is always used.

```dotenv
OURTAROT_API_URL=https://ourtarot.vercel.app/api/draw   # full endpoint URL
OURTAROT_API_KEY=your-token                            # sent as "Authorization: api-key <token>"
OURTAROT_REVERSED_ENABLED=1                            # allow reversed cards (default on)
OURTAROT_REVERSED_RATE=0.5                             # 50% chance per card
```

`OURTAROT_API_BASE_URL` (host only, no path) is still accepted for older installs, so either form works.

### Reversals

The API draws every card **upright** unless it is explicitly asked to orient them, so reversals are opt-in:

| Request | Result |
| --- | --- |
| `{"action":"orient","count":3}` | every card upright |
| `{"action":"orient","count":3,"enabled":false,"rate":0.5}` | every card upright (rate ignored) |
| `{"action":"orient","count":3,"enabled":true}` | flipped, 50% chance |
| `{"action":"orient","count":3,"enabled":true,"rate":0.5}` | flipped per card at that chance |
| `{"action":"orient","count":3,"enabled":true,"rate":1}` | every card reversed |

`rate` must be between `0` and `1` - the API rejects anything outside it - so the Discord option (0-100) is divided
by 100 and clamped before it is sent. The embed always states which mode produced the cards
(`3 ใบ · กลับด้าน 2 ใบ · โอกาสกลับด้าน 50%`), because "no reversed cards" and "reversals disabled" look identical
in a reading but mean different things.

### Full-deck reads

`spread:deck` draws all 78 cards. Writing 78 paragraphs would be unreadable and overflow Discord's embed limits, so:

- the description becomes a compact card list (`ไพ่ Queen of Pentacles · ไพ่ Two of Pentacles · ...`, reversed
  cards marked `↺`)
- the model gets a **different prompt**: read the balance of suits, the major-arcana count and the reversal rate
  instead of one paragraph per card
- the offline engine prints the same statistics (`สำรับครบ 78 ใบ · กลับด้าน 41 ใบ (53%)`)

### Rate limits

The service allows **60 calls per window** and answers `429 rate_limit_exceeded` past that. One draw costs three calls,
so roughly 20 draws per window. A 429 is surfaced as its own message ("the cards are being asked for too often")
rather than as a generic failure.

The drawn cards are then **interpreted by the same AI provider `/summarize` uses** - OpenAI-compatible or Gemini
(see [AI providers](#ai-providers)). The embed shows the cards first, then a `คำทำนาย` (Interpretation) field: one
short paragraph per position that ties the card to *that* position, followed by a direct answer to the question.
Long spreads spill into a second `คำทำนาย (ต่อ)` field instead of being cut off mid-sentence.

### /draw language

**Thai is the default** - spread positions, orientation labels, the AI prompt and the offline meanings table are
Thai, while card names stay in English:

| | Thai (default) | English |
| --- | --- | --- |
| Card | ไพ่ The Empress | The Empress |
| Minor | ไพ่ Six of Swords | Six of Swords |
| Orientation | (ตั้งตรง) / (กลับด้าน) | (upright) / (reversed) |
| Position | อดีต · ปัจจุบัน · อนาคต | Past · Present · Future |
| Field | คำทำนาย | Interpretation |

**Card names are never translated.** `ไพ่ดวงดาว` is not "the Thai name for The Star" - the cards are proper
nouns, and every tarot reference in every language calls them by their English names. Thai mode therefore keeps
the name verbatim and only adds the `ไพ่` prefix, so a reading reads as Thai prose while the card itself is still
recognisable:

```text
**อดีต**: ไพ่ The Star (ตั้งตรง)
**ปัจจุบัน**: ไพ่ Six of Swords (กลับด้าน)
```

Suit names in deck statistics follow the same rule (`Wands 14 · Cups 14 · Swords 14 · Pentacles 14`), so the
statistics line cannot disagree with the card names above it. The AI prompt states this explicitly, and the
interpretation echoes the English name rather than inventing a Thai one.

```dotenv
OURTAROT_LANGUAGE=th    # or en
```

Or in `settings.json`:

```json
{ "tarot": { "language": "th" } }
```

An unset or misspelled value falls back to Thai rather than silently switching to English. If the model ignores the
language instruction and answers in English anyway, the reply is rejected and the built-in Thai reading is posted
instead - a wrong-language paragraph reads as someone else's words, so it is never shown as the AI's.

The Thai check is stricter than "contains Thai script": stray Chinese/Japanese characters emitted mid-sentence
(a real failure seen in testing, e.g. `或缺`, `ページ`) fail the check even when the rest of the text is Thai.

The prompt and the shared provider plumbing live in [src/server/services/ai.ts](src/server/services/ai.ts), so retries,
the reasoning-budget recovery and the console diagnostics are identical for both commands:

```text
[draw] tarot interpretation failed: HTTP 401: api key not found
[draw] provider detail: status=401 finish_reason=n/a completion_tokens=n/a reasoning_tokens=n/a model=deepseek-v4.1-flash-eco
[draw] provider body: {"error":{"message":"api key not found"}}
```

If the provider is down, **the cards are still posted** with a built-in meanings table (all 22 majors spelled out,
minors composed from rank + suit) and the footer says `built-in meanings (AI failed)` - a fallback reading is never
presented as an AI one. The same applies when a model ignores the language instruction and answers in English.

```dotenv
OURTAROT_API_KEY=your-key
OURTAROT_API_BASE_URL=https://ourtarot.vercel.app   # optional override
```

With no key the command is registered but replies that drawing is not configured. Provider errors (bad key, service
down, timeout, rate limit) surface as readable messages instead of failing silently. A reply from the service that
does not list all 78 cards exactly once is rejected instead of producing a broken reading.

## Panel access modes

By default the panel asks you to sign in with Discord, because only Discord knows which servers that person may
manage. If this panel runs on your own machine you can skip that entirely:

| `AUTH_MODE` | What happens |
| --- | --- |
| `discord` | OAuth2 sign-in. Each request re-checks Manage Server against Discord. Best when the panel is shared or exposed. |
| `password` | One shared password from `PANEL_PASSWORD`. You get the servers the **bot** is in, with no Discord identity. |
| `trust` | No sign-in at all. Only accepted from loopback (this machine). |
| `demo` | No Discord connection; seeded sample data. |

Leave `AUTH_MODE` empty and CrabLouge auto-detects: OAuth credentials -> `discord`, a `PANEL_PASSWORD` -> `password`,
`PANEL_TRUST_LOCAL=1` -> `trust`, otherwise `demo`.

```dotenv
# single-machine install, nothing to type
AUTH_MODE=trust

# or a shared password (works from other devices, e.g. a phone on your LAN)
AUTH_MODE=password
PANEL_PASSWORD=pick-something-long
```

Password mode grants access to every server the bot is in, records audit entries as `panel-admin`, and throttles
to 5 failed attempts per 10 minutes per IP. `PANEL_PASSWORD` accepts a plain string or a scrypt hash
(`scrypt$salt$hash`). Trust mode refuses non-loopback connections unless you also set
`PANEL_TRUST_ALLOW_REMOTE=1` - there is no credential at all in that mode, so do that only on a network you control.

Session cookies are still HMAC-signed and `httpOnly` in every mode; local logins simply carry no Discord token.

On boot the API prints the active mode, so a mis-set `.env` is visible immediately:

```text
[api] CrabLouge listening on http://localhost:4310
[api] panel sign-in: password mode (PANEL_PASSWORD)
```

Unknown `AUTH_MODE` values and `AUTH_MODE=password` without a password print a `[config]` warning instead of
silently falling back to Discord sign-in.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | API (tsx watch) + Vite dev server together |
| `npm run dev:server` | API only |
| `npm run dev:web` | Panel only (expects the API on :4310) |
| `npm run build` | Build the panel (`dist/web`) and bundle the server (`dist/server`) |
| `npm start` | Run the production build (serves the panel and API from one port) |
| `npm run typecheck` | Type-check server and web projects |
| `npm run seed` | Regenerate demo data (demo mode only) |
| `npm test` | API test suite (spawns an isolated demo server on a random port) |
| `npm run doctor` | Validate Discord credentials, intents, redirect URI and bot membership |

## Architecture

- **`src/server`** - Express 5 API. Session cookies (HMAC-signed, `httpOnly`, `SameSite=Lax`), a signed
  OAuth state, an origin check on state-changing requests, and Zod validation on every body/query.
- **`src/bot`** - discord.js gateway client: `/mod` (ban, kick, timeout, warn, history), `/crab`, welcome
  and auto-role flows, auto responders, event logging, and a daily activity counter.
- **`src/server/db`** - SQLite through Node's built-in `node:sqlite` (no native build step). Tables:
  `guilds`, `guild_settings`, `mod_cases`, `automations`, `audit_log`, `activity_daily`, `sessions`.
- **`src/web`** - React 19 + Tailwind v4 panel. Hash routing, an app context with optimistic toasts, and
  SVG charts with no chart dependency.
- **`src/shared`** - Types and Zod schemas shared by both sides, so a shape change breaks the build.

## REST API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/session` | Current user + mode |
| `POST` | `/auth/demo` | Demo sign-in (demo mode only) |
| `GET` | `/auth/discord` | Start OAuth2 |
| `GET` | `/api/guilds` | Servers the user can manage |
| `GET` | `/api/guilds/:id/overview` | Dashboard payload |
| `GET` | `/api/guilds/:id/meta` | Channels, roles, members, settings |
| `PATCH` | `/api/guilds/:id/settings` | Update server settings |
| `GET` | `/api/guilds/:id/moderation/cases` | Paginated case log |
| `POST` | `/api/guilds/:id/moderation/actions` | Warn / timeout / kick / ban / unban |
| `POST` | `/api/guilds/:id/moderation/cases/:caseId/revoke` | Revoke an active case |
| `GET` | `/api/guilds/:id/members` | Roster with risk signals |
| `GET/POST/PATCH/DELETE` | `/api/guilds/:id/automations` | Automation CRUD |
| `GET` | `/api/guilds/:id/audit` | Audit trail |
| `GET/POST` | `/api/guilds/:id/reaction-roles` | List / create reaction role panels |
| `PATCH/DELETE` | `/api/guilds/:id/reaction-roles/:panelId` | Edit / remove a panel (removes the Discord message too) |
| `POST` | `/api/guilds/:id/reaction-roles/:panelId/{toggle,repost}` | Pause a panel / repost its message |
| `GET` | `/api/system/bot` | Gateway status and commands |

## Environment

See [.env.example](.env.example). Every value is optional; with no Discord credentials the app boots in
demo mode. `SESSION_SECRET` should be set in production - otherwise a random one is generated per boot.

AI (`/summarize` + `/draw`). Set **one** of the two key groups; with neither, both commands use their offline engines.

| Variable | Default | What it does |
| --- | --- | --- |
| `AI_PROVIDER` | auto | `openai` or `gemini`; overrides the auto-detection below |
| `SUMMARY_API_KEY` | - | Key for any OpenAI-compatible endpoint |
| `SUMMARY_BASE_URL` | `https://api.openai.com/v1` | OpenAI-compatible base URL |
| `SUMMARY_MODEL` | `gpt-4o-mini` | Model name sent to that endpoint |
| `GEMINI_API_KEY` / `GOOGLE_API_KEY` | - | Google Gemini key; setting only this switches the bot to Gemini |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Gemini model |
| `GEMINI_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta` | Gemini API base |
| `SUMMARY_THINKING_BUDGET` | `0` | Tokens reserved for hidden reasoning (`0` disables thinking on Gemini 2.5 Flash) |
| `SUMMARY_ANSWER_TOKENS` | `2000` | Tokens reserved for the visible answer |
| `SUMMARY_REASONING_EFFORT` | - | `minimal` / `low` / `medium` / `high` where the provider honours it |
| `SUMMARY_REQUEST_TIMEOUT_SECONDS` | `60` | Per-request timeout, never retried |
| `SUMMARY_MAX_MESSAGES` | `200` | How many previous messages `/summarize` may read |
| `SUMMARY_ALLOWED_CHANNEL_IDS` | - | Comma-separated channel ids where `/summarize` is permitted |

## Security notes

- Sessions are server-side rows in SQLite; the cookie only carries a signed session id.
- Guild access is re-checked against Discord on every scoped request (Manage Server required).
- Moderation calls are re-validated server-side; the panel never trusts a client-supplied permission.
- `npm run build` output is served by Express with the API on the same origin.
