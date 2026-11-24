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
| **Settings** | Moderation policy (reason required, DM on action, escalation window), log channels and events, welcome defaults, auto roles, timezone |
| **Audit log** | Every settings change, automation edit and moderation action, with actor and timestamp |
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

1. Create an application at <https://discord.com/developers/applications>.
2. Copy the **Client ID**, **Client Secret** and **Bot Token** into `.env` (see `.env.example`).
3. Add the redirect URL `http://localhost:4310/auth/discord/callback` under *OAuth2 -> Redirects*.
4. Enable the **Server Members** and **Message Content** privileged intents under *Bot*.
5. Set `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` and `DISCORD_BOT_TOKEN`, then restart.
6. Open the panel, sign in with Discord, and invite the bot from **Servers** or **Bot status**.
7. Optional: set `DISCORD_DEV_GUILD_ID` so slash commands register instantly to one guild.

Required bot permissions: Manage Roles, Kick Members, Ban Members, Moderate Members, View Audit Log,
Manage Messages, Send Messages, Embed Links.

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
| `GET` | `/api/system/bot` | Gateway status and commands |

## Environment

See [.env.example](.env.example). Every value is optional; with no Discord credentials the app boots in
demo mode. `SESSION_SECRET` should be set in production - otherwise a random one is generated per boot.

## Security notes

- Sessions are server-side rows in SQLite; the cookie only carries a signed session id.
- Guild access is re-checked against Discord on every scoped request (Manage Server required).
- Moderation calls are re-validated server-side; the panel never trusts a client-supplied permission.
- `npm run build` output is served by Express with the API on the same origin.
