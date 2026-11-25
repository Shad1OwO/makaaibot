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

```bash
npm run build
npm start                 # single port: serves the panel AND the API
```

Then set `PUBLIC_URL` to the public address, `SECURE_COOKIES=1` behind HTTPS, and keep `SESSION_SECRET` stable
(changing it invalidates every session). Global slash commands may take up to an hour to appear - use
`DISCORD_DEV_GUILD_ID` to test instantly. Changing `DISCORD_BOT_TOKEN` requires a restart.
## Slash commands

| Command | What it does |
| --- | --- |
| `/mod member ban|kick|timeout|warn` | Moderate a member; every action is written to the same case log the panel shows |
| `/mod history` | Check a member's active timeout case |
| `/summarize messages:<2-200> private:<true|false>` | Read the previous messages in the channel and post a summary |
| `/draw spread:<single|three|five|seven> question:<text> private:<bool>` | Tarot reading drawn from the OurTarot API, interpreted in Thai by the AI |
| `/crab` | Link to the panel |

### /summarize

```text
/summarize messages:50
```

Reads up to `messages` (default 20, max 500 via `SUMMARY_MAX_MESSAGES`) messages posted *before* the command in the
current channel, then summarises them.

Two engines:

- **AI** (used whenever `SUMMARY_API_KEY` is set) - the whole conversation is sent to any OpenAI-compatible
  `/chat/completions` endpoint (`SUMMARY_BASE_URL`, `SUMMARY_MODEL`) with a prompt that asks for what the members
  were *discussing*: topics, decisions, open questions, promised actions. It writes in the language the members
  used (Thai stays Thai), merges consecutive messages per author, and ignores bot chatter when humans spoke.
- **Offline** - with no key, or if the provider errors/times out, a built-in extractive summarizer answers instead:
  participant counts, recurring keywords and the highest-scoring lines. **No message ever leaves the machine in
  this mode.** When it answers because the AI failed, the embed footer says `Offline summary (AI failed)` plus the
  provider error, so a green-looking summary can never be mistaken for an AI one.

The API prints which engine is active on boot (`/summarize: AI engine <model> @ <url>`), and the panel's
**Bot status** page shows the same.

When the provider fails, the console explains why instead of just degrading quietly:

```text
[summary] AI summarisation failed: HTTP 401: [code=invalid_api_key] api key not found
[summary] provider detail: status=401 finish_reason=n/a completion_tokens=n/a reasoning_tokens=n/a model=deepseek-v4.1-flash-eco
[summary] provider body: {"error":{"code":"invalid_api_key","message":"[code=invalid_api_key] api key not found",...}}
```

### Thinking budget

Reasoning models spend hidden "thinking" tokens before writing the answer. CrabLouge splits the budget so the
thinking can never starve the reply:

| Setting | Env | `settings.json` | Meaning |
| --- | --- | --- | --- |
| Thinking budget | `SUMMARY_THINKING_BUDGET` | `summarizer.thinkingBudget` | Tokens reserved for hidden reasoning (`0` = provider default) |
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
specific channels, a 45-second hard timeout, one retry on transient provider errors, and `private:true` keeps the
result ephemeral. Requires the
**Read Message History** permission (already in the invite link).

### /draw

```text
/draw spread:three question:should I ship the rework this cycle?
```

Calls `OURTAROT_API_KEY`-protected `https://ourtarot.vercel.app/api/draw` in the order the service expects -
`shuffle(78, rounds=3)` -> `cut(order)` -> `orient(count)` - and maps the returned deck indices (0-77) onto the
standard 78-card tarot deck. Four spreads are built in: one card, Past/Present/Future, a 5-card cross and a 7-card
horseshoe. `private:true` keeps the reading ephemeral.

The drawn cards are then **interpreted by the same AI provider `/summarize` uses** (`SUMMARY_API_KEY`,
`SUMMARY_BASE_URL`, `SUMMARY_MODEL`). The embed shows the cards first, then a `คำทำนาย` (Interpretation) field: one
short paragraph per position that ties the card to *that* position, followed by a direct answer to the question.
Long spreads spill into a second `คำทำนาย (ต่อ)` field instead of being cut off mid-sentence.

### /draw language

**Thai is the default** - card names, spread positions, orientation labels, the AI prompt and the offline meanings
table are all Thai:

| | Thai (default) | English |
| --- | --- | --- |
| Card | ไพ่จักรพรรดินี | The Empress |
| Minor | ไพ่ 6 ดาบ | Six of Swords |
| Orientation | (ตั้งตรง) / (กลับด้าน) | (upright) / (reversed) |
| Position | อดีต · ปัจจุบัน · อนาคต | Past · Present · Future |
| Field | คำทำนาย | Interpretation |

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

The prompt and the shared provider plumbing live in [src/server/services/ai.ts](src/server/services/ai.ts), so retries,
the reasoning-budget recovery and the console diagnostics are identical for both commands:

```text
[draw] tarot interpretation failed: HTTP 401: api key not found
[draw] provider detail: status=401 finish_reason=n/a completion_tokens=n/a reasoning_tokens=n/a model=deepseek-v4.1-flash-eco
[draw] provider body: {"error":{"message":"api key not found"}}
```

If the provider is down, **the cards are still posted** with a built-in meanings table (all 22 majors spelled out,
minors composed from rank + suit) and the footer says `built-in meanings (AI failed)` - a fallback reading is never
presented as an AI one.

```dotenv
OURTAROT_API_KEY=your-key
OURTAROT_API_BASE_URL=https://ourtarot.vercel.app   # optional override
```

With no key the command is registered but replies that drawing is not configured. Provider errors (bad key, service
down, timeout) surface as readable messages instead of failing silently.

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

## Security notes

- Sessions are server-side rows in SQLite; the cookie only carries a signed session id.
- Guild access is re-checked against Discord on every scoped request (Manage Server required).
- Moderation calls are re-validated server-side; the panel never trusts a client-supplied permission.
- `npm run build` output is served by Express with the API on the same origin.
