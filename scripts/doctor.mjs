/**
 * CrabLouge doctor - verifies the Discord wiring before you open the panel.
 * Usage: npm run doctor
 * Nothing is written; it only reads settings and asks Discord to confirm them.
 */
import "dotenv/config";

const API = "https://discord.com/api/v10";
const results = [];

function record(name, state, detail) {
  results.push({ name, state });
  const badge = state === "ok" ? "  OK   " : state === "fail" ? "  FAIL " : "  SKIP ";
  console.log(badge + name.padEnd(32) + (detail ?? ""));
}

function note(text) {
  console.log("       " + text);
}

async function discordFetch(path, headers) {
  const response = await fetch(API + path, { headers });
  const text = await response.text().catch(() => "");
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: response.status, ok: response.ok, body };
}

const token = (process.env.DISCORD_BOT_TOKEN || "").trim();
const clientId = (process.env.DISCORD_CLIENT_ID || "").trim();
const clientSecret = (process.env.DISCORD_CLIENT_SECRET || "").trim();
const redirectUri = (process.env.DISCORD_REDIRECT_URI || "http://localhost:4310/auth/discord/callback").trim();
const devGuildId = (process.env.DISCORD_DEV_GUILD_ID || "").trim();
const sessionSecret = (process.env.SESSION_SECRET || "").trim();

console.log("\nCrabLouge doctor\n");

// --- local configuration ---------------------------------------------------
record("SESSION_SECRET", sessionSecret.length >= 16 ? "ok" : "fail",
  sessionSecret.length >= 16
    ? "set - sessions survive restarts"
    : "missing or too short - generate one: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"");

const credentialsMissing = !clientId || !clientSecret || !token;

record("DISCORD_CLIENT_ID", clientId ? "ok" : "skip", clientId || "not set - the panel stays in demo mode");
record("DISCORD_CLIENT_SECRET", clientSecret ? "ok" : "skip", clientSecret || "not set - panel sign-in stays disabled");
record("DISCORD_BOT_TOKEN", token ? "ok" : "skip", token ? "set" : "not set - the bot stays offline");

if (credentialsMissing && !clientId) {
  console.log("\nThis is a demo-mode setup: no Discord credentials are configured, so there is nothing to verify.");
  console.log("Fill .env to go live - see README \"Connect a real Discord server\".\n");
  process.exit(0);
}

// --- bot token + identity --------------------------------------------------
let botId = null;
if (token) {
  const me = await discordFetch("/users/@me", { authorization: "Bot " + token });
  if (me.ok) {
    botId = me.body.id;
    record("Bot token", "ok", me.body.username + " (id " + me.body.id + ")");
    if (clientId && clientId !== me.body.id) {
      record("Client id matches token", "fail", "DISCORD_CLIENT_ID=" + clientId + " but the token belongs to " + me.body.id);
    } else {
      record("Client id matches token", "ok", "same application");
    }
    const guilds = await discordFetch("/users/@me/guilds", { authorization: "Bot " + token });
    if (guilds.ok) {
      const names = guilds.body.map((guild) => guild.name).join(", ");
      record("Bot installed in servers", guilds.body.length > 0 ? "ok" : "fail",
        guilds.body.length > 0 ? guilds.body.length + ": " + names : "not in any server yet - use the invite link from Bot status");
    }
  } else {
    record("Bot token", "fail", "HTTP " + me.status + " - " + (typeof me.body === "string" ? me.body.slice(0, 100) : me.body?.message));
    note("A 401 means the token was reset in the Developer Portal or copied incompletely.");
  }
}

// --- OAuth application settings --------------------------------------------
if (token && botId) {
  const app = await discordFetch("/applications/@me", { authorization: "Bot " + token });
  if (app.ok) {
    const redirects = app.body.redirect_uris || [];
    const listed = redirects.includes(redirectUri);
    record("OAuth redirect registered", listed ? "ok" : "fail",
      listed ? redirectUri : "add \"" + redirectUri + "\" under OAuth2 -> Redirects" + (redirects.length ? " (registered: " + redirects.join(", ") + ")" : " (none registered yet)"));
    record("Application public (invitable)", app.body.bot_public ? "ok" : "skip",
      app.body.bot_public ? "anyone with the link can invite" : "private: only you can invite (OAuth2 -> Public Client)");
    const flags = Number(app.body.flags || 0);
    const members = (flags & (1 << 14)) !== 0 || (flags & (1 << 15)) !== 0;
    const content = (flags & (1 << 18)) !== 0 || (flags & (1 << 19)) !== 0;
    record("Server Members intent", members ? "ok" : "fail", members ? "enabled" : "DISABLED - joins, leaves, auto roles and member lists will not work");
    record("Message Content intent", content ? "ok" : "fail", content ? "enabled" : "DISABLED - auto responders cannot read messages");
  }
}

// --- client secret ----------------------------------------------------------
// Discord answers an invalid code differently depending on whether the client
// credentials are accepted: invalid_client (401) = bad secret, invalid_grant (400)
// = secret is fine and only the (deliberately bogus) code was rejected.
if (clientId && clientSecret) {
  const response = await fetch("https://discord.com/api/v10/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "authorization_code",
      code: "crablouge-doctor-probe",
      redirect_uri: redirectUri,
    }).toString(),
  });
  const text = await response.text().catch(() => "");
  let body = null;
  try { body = JSON.parse(text); } catch { body = null; }
  if (body?.error === "invalid_client") {
    record("OAuth client secret", "fail", "Discord rejected the client id/secret pair (401 invalid_client)");
  } else if (response.status === 400 || body?.error === "invalid_grant") {
    record("OAuth client secret", "ok", "accepted (only the probe code was rejected, as expected)");
  } else if (response.ok) {
    record("OAuth client secret", "skip", "unexpected success - credentials look valid");
  } else {
    record("OAuth client secret", "skip", "unexpected HTTP " + response.status + " - could not verify");
  }
}

// --- dev guild --------------------------------------------------------------
if (devGuildId && token && botId) {
  const guild = await discordFetch("/guilds/" + devGuildId, { authorization: "Bot " + token });
  record("DISCORD_DEV_GUILD_ID", guild.ok ? "ok" : "fail", guild.ok ? guild.body.name : "bot is not in that guild (HTTP " + guild.status + ")");
}

const failures = results.filter((entry) => entry.state === "fail").length;
console.log("");
if (failures === 0) {
  console.log("All checks passed - run `npm run dev`, sign in with Discord from the panel, then invite the bot.");
} else {
  console.log(failures + " check(s) need attention - see the lines marked FAIL above.");
}
console.log("");
process.exit(failures === 0 ? 0 : 1);
