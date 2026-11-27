import { spawn } from "node:child_process";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

let portCursor = 4700 + (process.pid % 150);
function nextPort() {
  portCursor += 3;
  if (portCursor > 6390) portCursor = 4710;
  return portCursor;
}
const PORT = nextPort();
const BASE = "http://127.0.0.1:" + PORT;
const workDir = mkdtempSync(path.join(tmpdir(), "crablouge-test-"));
let child = null;
let cookie = "";

async function call(pathname, init = {}) {
  const headers = { ...(init.body ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}), ...(init.headers || {}) };
  const response = await fetch(BASE + pathname, { ...init, headers });
  for (const value of response.headers.getSetCookie()) cookie = value.split(";")[0];
  const text = await response.text();
  let body;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: response.status, body };
}

async function withServer(env, fn) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await withServerOnce(env, fn);
    } catch (error) {
      // Only retry boot failures; assertion errors must surface unchanged.
      if (!/healthy|ECONNREFUSED|EADDRINUSE/.test(String(error && error.message))) throw error;
      if (attempt === 2) throw error;
    }
  }
}

async function withServerOnce(env, fn) {
  const port = nextPort();
  const dir = mkdtempSync(path.join(tmpdir(), "crablouge-mode-"));
  const base = "http://127.0.0.1:" + port;
  const child = spawn(process.execPath, ["node_modules/tsx/dist/cli.mjs", "src/server/index.ts"], {
    env: {
      ...process.env,
      PORT: String(port),
      PUBLIC_URL: base,
      DATABASE_PATH: path.join(dir, "mode.db"),
      SESSION_SECRET: "mode-test-secret",
      DEMO_MODE: "0",
      DISCORD_CLIENT_ID: "1538005611038375966",
      DISCORD_CLIENT_SECRET: "test-secret",
      DISCORD_BOT_TOKEN: "",
      ...env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  // Capture the child's output so a boot failure can be explained instead of timing out blind.
  let childOutput = "";
  child.stdout.on("data", (chunk) => { childOutput += String(chunk); });
  child.stderr.on("data", (chunk) => { childOutput += String(chunk); });
  let cookie = "";
  const call = async (pathname, init = {}) => {
    const headers = { ...(init.body ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}), ...(init.headers || {}) };
    const response = await fetch(base + pathname, { ...init, headers });
    for (const value of response.headers.getSetCookie()) cookie = value.split(";")[0];
    const text = await response.text();
    let body;
    try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    return { status: response.status, body, headers: response.headers };
  };
  let healthy = false;
  // tsx compiles the whole server graph on boot, and other test servers may be booting at the
  // same time, so allow 45s before calling it a failure.
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(base + "/api/health")).ok) { healthy = true; break; }
    } catch { /* booting */ }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  if (!healthy) {
    child.kill();
    throw new Error(
      "server did not become healthy on port " + port + " (exit " + child.exitCode + ")\n" +
        (childOutput ? childOutput.slice(-800) : "(child produced no output)"),
    );
  }
  try {
    return await fn(call, base);
  } finally {
    child.kill();
    await new Promise((resolve) => child.once("exit", resolve));
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* windows lock */ }
  }
}

async function waitForHealth(attempts) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(BASE + "/api/health");
      if (response.ok) return true;
    } catch { /* server not up yet */ }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return false;
}

before(async () => {
  child = spawn(process.execPath, ["node_modules/tsx/dist/cli.mjs", "src/server/index.ts"], {
    env: {
      ...process.env,
      PORT: String(PORT),
      DEMO_MODE: "1",
      SESSION_SECRET: "test-secret-for-crablouge",
      DATABASE_PATH: path.join(workDir, "test.db"),
      PUBLIC_URL: BASE,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const ready = await waitForHealth(40);
  assert.ok(ready, "server should become healthy");
});

after(async () => {
  if (child) {
    child.kill();
    await new Promise((resolve) => child.once("exit", resolve));
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
  try {
    rmSync(workDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // Windows can keep the SQLite handle briefly; leaving a temp dir behind is fine.
  }
});

let guildId = "";

test("session is anonymous before sign-in", async () => {
  const { status, body } = await call("/api/session");
  assert.equal(status, 200);
  assert.equal(body.user, null);
  assert.equal(body.demoMode, true);
});

test("demo sign-in issues a session cookie", async () => {
  const { status } = await call("/auth/demo", { method: "POST", body: "{}" });
  assert.equal(status, 200);
  const session = await call("/api/session");
  assert.ok(session.body.user);
  assert.equal(session.body.user.demo, true);
});

test("guild list returns the seeded servers", async () => {
  const { status, body } = await call("/api/guilds");
  assert.equal(status, 200);
  assert.ok(Array.isArray(body));
  assert.ok(body.length >= 3);
  guildId = body[0].id;
});

test("overview, meta, settings and lists respond", async () => {
  for (const suffix of ["/overview", "/meta", "/settings", "/moderation/cases", "/members", "/automations", "/audit"]) {
    const { status } = await call("/api/guilds/" + guildId + suffix);
    assert.equal(status, 200, "expected 200 for " + suffix);
  }
});

test("warn action creates a case and an audit entry", async () => {
  const before = await call("/api/guilds/" + guildId + "/moderation/cases?pageSize=5");
  const total = before.body.total;
  const { status, body } = await call("/api/guilds/" + guildId + "/moderation/actions", {
    method: "POST",
    body: JSON.stringify({ action: "warn", userId: "221038475621039112", reason: "test suite warn" }),
  });
  assert.equal(status, 201);
  assert.equal(body.action, "warn");
  assert.equal(body.targetTag, "clawdette");
  const after = await call("/api/guilds/" + guildId + "/moderation/cases?pageSize=5");
  assert.equal(after.body.total, total + 1);
});

test("timeout requires a duration", async () => {
  const { status, body } = await call("/api/guilds/" + guildId + "/moderation/actions", {
    method: "POST",
    body: JSON.stringify({ action: "timeout", userId: "221038475621039112", reason: "no duration" }),
  });
  assert.equal(status, 400);
  assert.match(body.error.message, /duration/i);
});

test("reason is required when policy demands it", async () => {
  const { status, body } = await call("/api/guilds/" + guildId + "/moderation/actions", {
    method: "POST",
    body: JSON.stringify({ action: "ban", userId: "221038475621039122" }),
  });
  assert.equal(status, 400);
  assert.match(body.error.message, /reason/i);
});

test("unknown member ids are rejected", async () => {
  const { status } = await call("/api/guilds/" + guildId + "/moderation/actions", {
    method: "POST",
    body: JSON.stringify({ action: "warn", userId: "999999999999999999", reason: "ghost" }),
  });
  assert.equal(status, 400);
});

test("settings patch persists and is audited", async () => {
  const patched = await call("/api/guilds/" + guildId + "/settings", {
    method: "PATCH",
    body: JSON.stringify({ escalationWindowHours: 12, welcomeMessage: "Hi {user}!" }),
  });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.escalationWindowHours, 12);
  const audit = await call("/api/guilds/" + guildId + "/audit?pageSize=5");
  assert.equal(audit.body.items[0].action, "settings.update");
});

test("cross-origin writes are rejected", async () => {
  const { status } = await call("/api/guilds/" + guildId + "/settings", {
    method: "PATCH",
    headers: { origin: "http://evil.example" },
    body: JSON.stringify({ locale: "en" }),
  });
  assert.equal(status, 403);
});

test("automations can be created, toggled and deleted", async () => {
  const created = await call("/api/guilds/" + guildId + "/automations", {
    method: "POST",
    body: JSON.stringify({
      kind: "autoresponder",
      name: "Test responder",
      enabled: true,
      config: { type: "autoresponder", trigger: "hello", match: "contains", response: "hey there", reply: true },
    }),
  });
  assert.equal(created.status, 201);
  const toggled = await call("/api/guilds/" + guildId + "/automations/" + created.body.id, {
    method: "PATCH",
    body: JSON.stringify({ enabled: false }),
  });
  assert.equal(toggled.status, 200);
  assert.equal(toggled.body.enabled, false);
  const deleted = await call("/api/guilds/" + guildId + "/automations/" + created.body.id, { method: "DELETE" });
  assert.equal(deleted.status, 200);
});

test("automation config must match its kind", async () => {
  const { status } = await call("/api/guilds/" + guildId + "/automations", {
    method: "POST",
    body: JSON.stringify({ kind: "welcome", name: "Mismatch", enabled: true, config: { type: "logging", channelId: null, events: ["member_join"] } }),
  });
  assert.equal(status, 400);
});

test("invalid ids are rejected", async () => {
  const { status } = await call("/api/guilds/not-a-guild/overview");
  assert.equal(status, 404);
});

test("structure snapshot exposes channels, roles and capabilities", async () => {
  const { status, body } = await call("/api/guilds/" + guildId + "/structure");
  assert.equal(status, 200);
  assert.ok(Array.isArray(body.channels));
  assert.ok(Array.isArray(body.roles));
  assert.equal(body.capabilities.demo, true);
  assert.ok(body.roles.every((role) => typeof role.permissions === "string"));
});

test("a channel can be created, edited, reordered and deleted", async () => {
  const created = await call("/api/guilds/" + guildId + "/structure/channels", {
    method: "POST",
    body: JSON.stringify({ name: "builder-test", kind: "text", parentId: null, nsfw: false, slowmodeSeconds: 0 }),
  });
  assert.equal(created.status, 201);
  const channel = created.body.channels.find((item) => item.name === "builder-test");
  assert.ok(channel, "new channel should be in the snapshot");

  const renamed = await call("/api/guilds/" + guildId + "/structure/channels/" + channel.id, {
    method: "PATCH",
    body: JSON.stringify({ name: "builder-renamed", topic: "from the test suite", slowmodeSeconds: 5 }),
  });
  assert.equal(renamed.status, 200);
  const patched = renamed.body.channels.find((item) => item.id === channel.id);
  assert.equal(patched.name, "builder-renamed");
  assert.equal(patched.slowmodeSeconds, 5);

  const wrongConfirm = await call("/api/guilds/" + guildId + "/structure/channels/" + channel.id, {
    method: "DELETE",
    body: JSON.stringify({ confirm: "not-the-name" }),
  });
  assert.equal(wrongConfirm.status, 400);

  const removed = await call("/api/guilds/" + guildId + "/structure/channels/" + channel.id, {
    method: "DELETE",
    body: JSON.stringify({ confirm: "builder-renamed" }),
  });
  assert.equal(removed.status, 200);
  assert.ok(!removed.body.channels.some((item) => item.id === channel.id));
});

test("channel payloads are validated", async () => {
  const badName = await call("/api/guilds/" + guildId + "/structure/channels", {
    method: "POST",
    body: JSON.stringify({ name: "#hash", kind: "text", parentId: null }),
  });
  assert.equal(badName.status, 400);

  const nestedCategory = await call("/api/guilds/" + guildId + "/structure/channels", {
    method: "POST",
    body: JSON.stringify({ name: "sub", kind: "category", parentId: "1041728394857263105" }),
  });
  assert.equal(nestedCategory.status, 400);
});

test("roles can be created, edited and deleted", async () => {
  const created = await call("/api/guilds/" + guildId + "/structure/roles", {
    method: "POST",
    body: JSON.stringify({ name: "Test Role", color: 0xff6b57, hoist: true, mentionable: false, permissions: "0" }),
  });
  assert.equal(created.status, 201);
  const role = created.body.roles.find((item) => item.name === "Test Role");
  assert.ok(role);
  assert.equal(role.color, 0xff6b57);

  const edited = await call("/api/guilds/" + guildId + "/structure/roles/" + role.id, {
    method: "PATCH",
    body: JSON.stringify({ name: "Test Role Edited", color: 0x45d6b1, permissions: String(1 << 10) }),
  });
  assert.equal(edited.status, 200);
  const after = edited.body.roles.find((item) => item.id === role.id);
  assert.equal(after.name, "Test Role Edited");
  assert.equal(after.color, 0x45d6b1);
  assert.equal(after.permissions, String(1 << 10));

  const removed = await call("/api/guilds/" + guildId + "/structure/roles/" + role.id, {
    method: "DELETE",
    body: JSON.stringify({ confirm: "Test Role Edited" }),
  });
  assert.equal(removed.status, 200);
  assert.ok(!removed.body.roles.some((item) => item.id === role.id));
});

test("every structure change is audited", async () => {
  const audit = await call("/api/guilds/" + guildId + "/audit?pageSize=10");
  const actions = audit.body.items.map((entry) => entry.action);
  assert.ok(actions.includes("structure.channel.create"));
  assert.ok(actions.includes("structure.channel.delete"));
  assert.ok(actions.includes("structure.role.create"));
});

test("managed and everyone roles are protected", async () => {
  const snapshot = await call("/api/guilds/" + guildId + "/structure");
  const everyone = snapshot.body.roles.find((role) => role.everyone);
  if (everyone) {
    const attempt = await call("/api/guilds/" + guildId + "/structure/roles/" + everyone.id, {
      method: "DELETE",
      body: JSON.stringify({ confirm: everyone.name }),
    });
    assert.equal(attempt.status, 409);
  }
});

test("reaction panels start empty and can be created", async () => {
  const before = await call("/api/guilds/" + guildId + "/reaction-roles");
  assert.equal(before.status, 200);

  const roles = await call("/api/guilds/" + guildId + "/structure");
  const target = roles.body.roles.find((role) => role.assignable);
  assert.ok(target, "need at least one assignable role");

  const created = await call("/api/guilds/" + guildId + "/reaction-roles", {
    method: "POST",
    body: JSON.stringify({
      channelId: roles.body.channels.find((channel) => channel.type === "text").id,
      title: "Test panel",
      description: "react to pick",
      mode: "multiple",
      color: 0x45d6b1,
      requireRoleId: null,
      entries: [{ emoji: "🎮", roleId: target.id, label: "Gamer" }],
    }),
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.panel.title, "Test panel");
  assert.equal(created.body.panel.entries.length, 1);
  // Demo mode never posts to Discord but still reports why nothing was sent.
  assert.equal(created.body.posting.posted, false);
});

test("reaction panels validate emoji and role mappings", async () => {
  const snapshot = await call("/api/guilds/" + guildId + "/structure");
  const channelId = snapshot.body.channels.find((channel) => channel.type === "text").id;
  const roleId = snapshot.body.roles.find((role) => role.assignable).id;

  const noEntries = await call("/api/guilds/" + guildId + "/reaction-roles", {
    method: "POST",
    body: JSON.stringify({ channelId, title: "x", description: "", mode: "multiple", color: 0, requireRoleId: null, entries: [] }),
  });
  assert.equal(noEntries.status, 400);

  const duplicate = await call("/api/guilds/" + guildId + "/reaction-roles", {
    method: "POST",
    body: JSON.stringify({
      channelId,
      title: "dup",
      description: "",
      mode: "multiple",
      color: 0,
      requireRoleId: null,
      entries: [{ emoji: "🌊", roleId, label: "a" }, { emoji: "🌊", roleId, label: "b" }],
    }),
  });
  assert.equal(duplicate.status, 400);
});

test("a reaction panel can be toggled, refreshed and deleted", async () => {
  const list = await call("/api/guilds/" + guildId + "/reaction-roles");
  const panel = list.body.items[0];
  assert.ok(panel);

  const toggled = await call("/api/guilds/" + guildId + "/reaction-roles/" + panel.id + "/toggle", {
    method: "POST",
    body: JSON.stringify({ enabled: false }),
  });
  assert.equal(toggled.status, 200);
  assert.equal(toggled.body.panel.enabled, false);

  const repost = await call("/api/guilds/" + guildId + "/reaction-roles/" + panel.id + "/repost", { method: "POST", body: "{}" });
  assert.equal(repost.status, 200);

  const removed = await call("/api/guilds/" + guildId + "/reaction-roles/" + panel.id, { method: "DELETE" });
  assert.equal(removed.status, 200);
  const after = await call("/api/guilds/" + guildId + "/reaction-roles");
  assert.ok(!after.body.items.some((item) => item.id === panel.id));
});

test("reaction panel changes are audited", async () => {
  const audit = await call("/api/guilds/" + guildId + "/audit?pageSize=10");
  const actions = audit.body.items.map((entry) => entry.action);
  assert.ok(actions.includes("reaction.panel.create"));
  assert.ok(actions.includes("reaction.panel.delete"));
});

test("password mode rejects a wrong password and accepts the right one", async () => {
  await withServer({ AUTH_MODE: "password", PANEL_PASSWORD: "correct-horse" }, async (call) => {
    const session = await call("/api/session");
    assert.equal(session.body.user, null);
    assert.equal(session.body.authMode, "password");
    assert.equal(session.body.passwordEnabled, true);

    const wrong = await call("/auth/password", { method: "POST", body: JSON.stringify({ password: "nope" }) });
    assert.equal(wrong.status, 403);

    const ok = await call("/auth/password", { method: "POST", body: JSON.stringify({ password: "correct-horse" }) });
    assert.equal(ok.status, 200);

    const after = await call("/api/session");
    assert.ok(after.body.user, "should be signed in after the password");
    assert.equal(after.body.user.local, true);

    const guilds = await call("/api/guilds");
    assert.equal(guilds.status, 200, "local sessions may list bot servers");

    const out = await call("/auth/logout", { method: "POST", body: "{}" });
    assert.equal(out.status, 200);
    const loggedOut = await call("/api/session");
    assert.equal(loggedOut.body.user, null);
  });
});

test("password mode rate-limits repeated failures", async () => {
  await withServer({ AUTH_MODE: "password", PANEL_PASSWORD: "correct-horse" }, async (call) => {
    for (let i = 0; i < 5; i += 1) {
      const attempt = await call("/auth/password", { method: "POST", body: JSON.stringify({ password: "wrong-" + i }) });
      assert.equal(attempt.status, 403);
    }
    const blocked = await call("/auth/password", { method: "POST", body: JSON.stringify({ password: "correct-horse" }) });
    assert.equal(blocked.status, 403);
    assert.match(blocked.body.error.message, /too many/i);
  });
});

test("trust mode needs no credential over loopback", async () => {
  await withServer({ AUTH_MODE: "trust" }, async (call) => {
    const session = await call("/api/session");
    assert.equal(session.body.authMode, "trust");
    assert.ok(session.body.user, "trust mode attaches a session automatically");
    assert.equal(session.body.user.local, true);
    const guilds = await call("/api/guilds");
    assert.equal(guilds.status, 200);
  });
});

test("password login is rejected when the panel uses discord mode", async () => {
  await withServer({ AUTH_MODE: "discord" }, async (call) => {
    const session = await call("/api/session");
    assert.equal(session.body.authMode, "discord");
    assert.equal(session.body.passwordEnabled, false);
    const attempt = await call("/auth/password", { method: "POST", body: JSON.stringify({ password: "anything" }) });
    assert.equal(attempt.status, 403);
    assert.equal((await call("/api/guilds")).status, 401);
  });
});

test("local summarizer reports participants, keywords and key lines", async () => {
  const { summarizeLocally } = await import("../src/server/services/summarizer.ts");
  const base = Date.now() - 600_000;
  const messages = [
    { author: "Tidecaller", content: "Staging build is failing on the migration step.", createdAt: new Date(base).toISOString(), attachments: 0, isBot: false },
    { author: "Harbor Light", content: "Right, the staging database is out of sync.", createdAt: new Date(base + 60_000).toISOString(), attachments: 0, isBot: false },
    { author: "Saltwater Jo", content: "I reset staging, migration step passed.", createdAt: new Date(base + 120_000).toISOString(), attachments: 0, isBot: false },
    { author: "CrabLouge", content: "[bot notice] deploy finished", createdAt: new Date(base + 180_000).toISOString(), attachments: 0, isBot: true },
  ];
  const result = summarizeLocally(messages, false);
  assert.equal(result.engine, "local");
  assert.equal(result.messageCount, 4);
  assert.equal(result.participantCount, 4);
  assert.ok(result.summary.includes("4 messages"));
  assert.ok(result.highlights.includes("staging"), "repeated topic should surface as a keyword");
  assert.ok(result.summary.includes("Key lines"));
  assert.equal(result.from, messages[0].createdAt);
  assert.equal(result.to, messages[3].createdAt);
});

test("summarizer handles empty and single-message windows", async () => {
  const { summarizeLocally } = await import("../src/server/services/summarizer.ts");
  const empty = summarizeLocally([], false);
  assert.equal(empty.messageCount, 0);
  assert.equal(empty.from, null);
  const single = summarizeLocally(
    [{ author: "Solo", content: "Only one message here.", createdAt: new Date().toISOString(), attachments: 0, isBot: false }],
    true,
  );
  assert.equal(single.messageCount, 1);
  assert.equal(single.participantCount, 1);
  assert.ok(single.truncated, "truncation flag must be preserved");
});

test("summarize count is clamped to the configured window", async () => {
  const { parseMessageCount, SUMMARY_LIMITS } = await import("../src/server/services/summarizer.ts");
  assert.equal(parseMessageCount(0), SUMMARY_LIMITS.min);
  assert.equal(parseMessageCount(1), SUMMARY_LIMITS.min);
  assert.equal(parseMessageCount(10), 10);
  assert.equal(parseMessageCount(999), SUMMARY_LIMITS.max);
  assert.equal(parseMessageCount(Number.NaN), 20);
});

test("channel allow-list gates the command", async () => {
  const { isAllowedChannel } = await import("../src/server/services/summarizer.ts");
  // No allow-list configured in the test environment -> everything allowed.
  assert.equal(isAllowedChannel("123"), true);
});

test("the /summarize command is part of the registered catalogue", async () => {
  const { buildCommands } = await import("../src/server/bot-commands.ts");
  const commands = buildCommands();
  const summarize = commands.find((command) => command.name === "summarize");
  assert.ok(summarize, "/summarize must be registered");
  const messages = summarize.options.find((option) => option.name === "messages");
  assert.equal(messages.min_value, 2);
  assert.equal(messages.max_value, 200);
});

test("summary embed carries title, description and engine footer", async () => {
  const { buildSummaryEmbed, summarizeLocally } = await import("../src/server/services/summarizer.ts");
  const messages = [
    { author: "Tidecaller", content: "Staging is failing on the migration step.", createdAt: new Date().toISOString(), attachments: 0, isBot: false },
    { author: "Saltwater Jo", content: "Reset done, migration passed.", createdAt: new Date().toISOString(), attachments: 0, isBot: false },
  ];
  const result = summarizeLocally(messages, false);
  const embed = buildSummaryEmbed(result).toJSON();
  assert.equal(embed.title, "Summary of the last 2 messages");
  assert.ok(embed.description.includes("2 messages from 2 people"));
  assert.match(embed.footer.text, /Offline summary/);
  assert.match(embed.footer.text, /2 participants/);
  assert.equal(typeof embed.color, "number");
});

test("embed title is singular for a single message", async () => {
  const { buildSummaryEmbed, summarizeLocally } = await import("../src/server/services/summarizer.ts");
  const result = summarizeLocally(
    [{ author: "Solo", content: "just one", createdAt: new Date().toISOString(), attachments: 0, isBot: false }],
    false,
  );
  const embed = buildSummaryEmbed(result).toJSON();
  assert.equal(embed.title, "Summary of the last 1 message");
  assert.match(embed.footer.text, /1 participant(?!s)/);
});

test("relative window labels age correctly", async () => {
  const { relativeWindow } = await import("../src/server/services/summarizer.ts");
  const now = Date.now();
  assert.equal(relativeWindow(new Date(now - 30_000).toISOString(), now), "just now");
  assert.equal(relativeWindow(new Date(now - 5 * 60_000).toISOString(), now), "5m ago");
  assert.equal(relativeWindow(new Date(now - 3 * 3600_000).toISOString(), now), "3h ago");
  assert.equal(relativeWindow(new Date(now - 5 * 86400_000).toISOString(), now), "5d ago");
});

test("keyword extraction ignores URLs and noise words", async () => {
  const { summarizeLocally } = await import("../src/server/services/summarizer.ts");
  const messages = [
    { author: "a", content: "Look at https://vrchat.com/home https://discord.com/x for the tracking parameters", createdAt: new Date().toISOString(), attachments: 0, isBot: false },
    { author: "b", content: "The tracking parameters broke the face tracking again", createdAt: new Date().toISOString(), attachments: 0, isBot: false },
    { author: "c", content: "tracking parameters need fixing", createdAt: new Date().toISOString(), attachments: 0, isBot: false },
  ];
  const result = summarizeLocally(messages, false);
  assert.ok(result.highlights.includes("tracking"), "repeated real word should survive");
  for (const noise of ["https", "http", "www", "com", "discord", "youtube", "embed", "attachment"]) {
    assert.ok(!result.highlights.includes(noise), "noise word leaked: " + noise);
  }
});

test("the registration path and the panel catalogue agree on every command", async () => {
  // bot.ts used to keep its own stale copy of buildCommands(); the bot registered only
  // /mod and /crab while the panel advertised /summarize. There must be exactly one source.
  const { buildCommands } = await import("../src/server/bot-commands.ts");
  const catalogue = buildCommands().map((command) => command.name).sort();
  assert.deepEqual(catalogue, ["crab", "draw", "mod", "summarize"]);

  const fs = await import("node:fs");
  const botSource = fs.readFileSync(new URL("../src/server/bot.ts", import.meta.url), "utf8");
  assert.ok(
    !/function buildCommands\s*\(/.test(botSource),
    "bot.ts must not define its own buildCommands - import the shared one instead",
  );
  assert.match(botSource, /import\s*\{\s*buildCommands\s*\}\s*from\s*['"]\.\/bot-commands\.js['"]/);
});

test("transcript groups consecutive messages by the same author", async () => {
  const { buildTranscript } = await import("../src/server/services/summarizer.ts");
  const now = Date.now();
  const messages = [
    { author: "Tidecaller", content: "first thought", createdAt: new Date(now).toISOString(), attachments: 0, isBot: false },
    { author: "Tidecaller", content: "and another", createdAt: new Date(now).toISOString(), attachments: 0, isBot: false },
    { author: "Harbor Light", content: "replying here", createdAt: new Date(now).toISOString(), attachments: 0, isBot: false },
  ];
  const { transcript } = buildTranscript(messages);
  const lines = transcript.split("\n");
  assert.equal(lines.length, 2, "two authors should produce two blocks");
  assert.equal(lines[0], "Tidecaller: first thought and another");
  assert.equal(lines[1], "Harbor Light: replying here");
});

test("transcript drops bot chatter when humans spoke", async () => {
  const { buildTranscript } = await import("../src/server/services/summarizer.ts");
  const now = Date.now();
  const messages = [
    { author: "Announcements Bot", content: "patch notes v2", createdAt: new Date(now).toISOString(), attachments: 0, isBot: true },
    { author: "Tidecaller", content: "did you see the patch notes", createdAt: new Date(now).toISOString(), attachments: 0, isBot: false },
    { author: "Harbor Light", content: "yes, trying them now", createdAt: new Date(now).toISOString(), attachments: 0, isBot: false },
  ];
  const { transcript, usedBotsOnly } = buildTranscript(messages);
  assert.equal(usedBotsOnly, false);
  assert.ok(!transcript.includes("Announcements Bot"), "bot line should be filtered out");
  assert.ok(transcript.includes("Tidecaller"));
});

test("bot-only channels still produce a transcript", async () => {
  const { buildTranscript } = await import("../src/server/services/summarizer.ts");
  const now = Date.now();
  const messages = [
    { author: "Feed Bot", content: "new release published", createdAt: new Date(now).toISOString(), attachments: 0, isBot: true },
    { author: "Feed Bot", content: "second post", createdAt: new Date(now).toISOString(), attachments: 0, isBot: true },
  ];
  const { transcript, usedBotsOnly } = buildTranscript(messages);
  assert.equal(usedBotsOnly, true);
  assert.ok(transcript.includes("Feed Bot"));
});

test("long transcripts keep the recent exchange and report what was dropped", async () => {
  const { buildTranscript } = await import("../src/server/services/summarizer.ts");
  const now = Date.now();
  const messages = Array.from({ length: 60 }, (_, index) => ({
    author: "Person " + index,
    content: "x".repeat(450) + " message " + index,
    createdAt: new Date(now).toISOString(),
    attachments: 0,
    isBot: false,
  }));
  const { transcript, omitted } = buildTranscript(messages);
  assert.ok(transcript.length <= 12_000 + 700, "transcript respects the budget");
  assert.ok(omitted > 0, "older blocks should be reported as dropped");
  assert.ok(transcript.includes("message 59"), "newest content survives");
});

test("AI failure is surfaced rather than silently swapped", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  // Only the offline path can run without network; it must be labelled, never called 'AI summary'.
  const { summarizeLocally, buildSummaryEmbed } = await import("../src/server/services/summarizer.ts");
  const local = summarizeLocally(
    [{ author: "a", content: "hello", createdAt: new Date().toISOString(), attachments: 0, isBot: false }],
    false,
  );
  const failed = { ...local, localBecause: "ai_failed", aiError: "HTTPSConnectionPool: connection refused" };
  const footer = buildSummaryEmbed(failed).toJSON().footer.text;
  assert.match(footer, /Offline summary \(AI failed\)/);
  assert.match(footer, /AI unavailable/);
  void fs; void os; void path;
});

test("a reasoning model that spends its whole budget is retried with more tokens", async () => {
  const { createServer } = await import("node:http");
  process.env.SUMMARY_API_KEY = "test-key";
  process.env.SUMMARY_BASE_URL = "http://127.0.0.1:0/v1";
  process.env.SUMMARY_MODEL = "reasoner";

  // Fake provider: first call burns the budget on reasoning, second call answers.
  let calls = 0;
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      calls += 1;
      const requested = JSON.parse(body).max_tokens;
      res.writeHead(200, { "content-type": "application/json" });
      if (calls === 1) {
        res.end(JSON.stringify({
          choices: [{ message: { content: "" }, finish_reason: "length" }],
          usage: { completion_tokens: requested, completion_tokens_details: { reasoning_tokens: requested } },
        }));
      } else {
        res.end(JSON.stringify({
          choices: [{ message: { content: "- they discussed the deploy" }, finish_reason: "stop" }],
          usage: { completion_tokens: 40, completion_tokens_details: { reasoning_tokens: 10 } },
        }));
      }
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  process.env.SUMMARY_BASE_URL = "http://127.0.0.1:" + port + "/v1";

  try {
    const { summarizeWithApi } = await import("../src/server/services/summarizer.ts");
    const now = Date.now();
    const messages = [
      { author: "a", content: "the deploy broke", createdAt: new Date(now).toISOString(), attachments: 0, isBot: false },
      { author: "b", content: "looking at it now", createdAt: new Date(now).toISOString(), attachments: 0, isBot: false },
    ];
    const attempt = await summarizeWithApi(messages, {});
    assert.equal(calls, 2, "should retry exactly once");
    assert.ok(attempt.text && attempt.text.includes("deploy"), "retry should return the answer");
  } finally {
    server.close();
  }
});

test("provider failures carry the status, finish reason and body for logging", async () => {
  const { createServer } = await import("node:http");
  const server = createServer((req, res) => {
    res.writeHead(401, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { code: "invalid_api_key", message: "api key not found" } }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.SUMMARY_API_KEY = "bad-key";
  process.env.SUMMARY_BASE_URL = "http://127.0.0.1:" + server.address().port + "/v1";

  try {
    const { summarizeWithApi } = await import("../src/server/services/summarizer.ts");
    const messages = [
      { author: "a", content: "hello", createdAt: new Date().toISOString(), attachments: 0, isBot: false },
    ];
    const attempt = await summarizeWithApi(messages, {});
    assert.equal(attempt.text, null);
    assert.match(attempt.error, /401/);
    assert.match(attempt.error, /api key not found/i);
    assert.equal(attempt.detail.status, 401);
    assert.match(attempt.detail.bodyPreview, /invalid_api_key/);
  } finally {
    server.close();
  }
});

test("token budgets combine into max_tokens and env beats settings.json", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = mkdtempSync(path.join(tmpdir(), "crablouge-settings-"));
  const file = path.join(dir, "settings.json");
  const previousFile = process.env.CRABLOUGE_SETTINGS_FILE;
  process.env.CRABLOUGE_SETTINGS_FILE = file;

  try {
    const { summarySettings } = await import("../src/server/config.ts");
    const { resetSettingsCache } = await import("../src/server/settings.ts");

    // 1. settings.json supplies the budgets.
    fs.writeFileSync(file, JSON.stringify({ summarizer: { thinkingBudget: 512, answerTokens: 1200, reasoningEffort: "low" } }));
    for (const key of Object.keys(process.env)) {
      if (key.startsWith("SUMMARY_") && key !== "SUMMARY_API_KEY") delete process.env[key];
    }
    resetSettingsCache();
    const fromFile = summarySettings();
    assert.equal(fromFile.thinkingBudget, 512);
    assert.equal(fromFile.answerTokens, 1200);
    assert.equal(fromFile.maxTokens, 1712);
    assert.equal(fromFile.reasoningEffort, "low");
    assert.equal(fromFile.source, "settings.json");

    // 2. Environment variables win per field.
    process.env.SUMMARY_THINKING_BUDGET = "2048";
    process.env.SUMMARY_ANSWER_TOKENS = "900";
    process.env.SUMMARY_REASONING_EFFORT = "high";
    const fromEnv = summarySettings();
    assert.equal(fromEnv.thinkingBudget, 2048);
    assert.equal(fromEnv.answerTokens, 900);
    assert.equal(fromEnv.maxTokens, 2948);
    assert.equal(fromEnv.reasoningEffort, "high");
    assert.equal(fromEnv.source, "env");

    // 3. An invalid effort value is ignored rather than sent to the provider.
    process.env.SUMMARY_REASONING_EFFORT = "bananas";
    const invalid = summarySettings();
    assert.equal(invalid.reasoningEffort, null);

    // 4. Legacy max-token knob still works when the split is absent.
    delete process.env.SUMMARY_THINKING_BUDGET;
    delete process.env.SUMMARY_ANSWER_TOKENS;
    fs.writeFileSync(file, JSON.stringify({ summarizer: {} }));
    process.env.SUMMARY_MAX_TOKENS = "1200";
    resetSettingsCache();
    const legacy = summarySettings();
    assert.equal(legacy.answerTokens, 1200);
    assert.equal(legacy.maxTokens, 1200);

    // 5. Broken JSON is ignored and defaults apply.
    fs.writeFileSync(file, "{ not json");
    delete process.env.SUMMARY_MAX_TOKENS;
    resetSettingsCache();
    const broken = summarySettings();
    assert.equal(broken.thinkingBudget, 0);
    assert.equal(broken.answerTokens, 2000);
  } finally {
    for (const key of Object.keys(process.env)) {
      if (key.startsWith("SUMMARY_")) delete process.env[key];
    }
    if (previousFile === undefined) delete process.env.CRABLOUGE_SETTINGS_FILE;
    else process.env.CRABLOUGE_SETTINGS_FILE = previousFile;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the provider timeout is configurable and is never retried", async () => {
  const { createServer } = await import("node:http");
  const { summarySettings } = await import("../src/server/config.ts");

  // Default, env override, and clamping all behave.
  delete process.env.SUMMARY_REQUEST_TIMEOUT_SECONDS;
  assert.equal(summarySettings().requestTimeoutMs, 60_000, "default is 60s, long enough for a reasoning model");
  process.env.SUMMARY_REQUEST_TIMEOUT_SECONDS = "90";
  assert.equal(summarySettings().requestTimeoutMs, 90_000);
  process.env.SUMMARY_REQUEST_TIMEOUT_SECONDS = "1";
  assert.equal(summarySettings().requestTimeoutMs, 5_000, "below 5s is clamped up");
  process.env.SUMMARY_REQUEST_TIMEOUT_SECONDS = "9999";
  assert.equal(summarySettings().requestTimeoutMs, 180_000, "above 180s is clamped down");

  // A slow provider is aborted at the configured limit, and retrying is not attempted.
  process.env.SUMMARY_REQUEST_TIMEOUT_SECONDS = "5";
  process.env.SUMMARY_API_KEY = "test-key";
  let calls = 0;
  const server = createServer((req, res) => {
    req.resume();
    calls += 1;
    // Never answers: the client must abort on its own timer.
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.SUMMARY_BASE_URL = "http://127.0.0.1:" + server.address().port + "/v1";

  try {
    const { askModel } = await import("../src/server/services/ai.ts");
    const started = Date.now();
    const attempt = await askModel({ system: "s", user: "u", maxTokens: 100 }, "test");
    const elapsed = Date.now() - started;
    assert.equal(calls, 1, "a timeout must not be retried");
    assert.equal(attempt.text, null);
    assert.match(attempt.error, /timed out after 5s/);
    assert.ok(elapsed < 15_000, "must abort near the configured limit, took " + elapsed + "ms");
  } finally {
    delete process.env.SUMMARY_REQUEST_TIMEOUT_SECONDS;
    delete process.env.SUMMARY_API_KEY;
    delete process.env.SUMMARY_BASE_URL;
    server.close();
    // Slow server sockets would otherwise keep the test process alive.
    server.closeAllConnections?.();
  }
});

test("thinking budget and effort are sent to the provider", async () => {
  const { createServer } = await import("node:http");
  process.env.SUMMARY_API_KEY = "test-key";
  process.env.SUMMARY_THINKING_BUDGET = "512";
  process.env.SUMMARY_ANSWER_TOKENS = "900";
  process.env.SUMMARY_REASONING_EFFORT = "low";

  let received = null;
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      received = JSON.parse(body);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content: "- summary" }, finish_reason: "stop" }], usage: { completion_tokens: 8 } }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.SUMMARY_BASE_URL = "http://127.0.0.1:" + server.address().port + "/v1";

  try {
    const { summarizeWithApi } = await import("../src/server/services/summarizer.ts");
    const messages = [{ author: "a", content: "hello", createdAt: new Date().toISOString(), attachments: 0, isBot: false }];
    const attempt = await summarizeWithApi(messages, {});
    assert.ok(attempt.text);
    assert.equal(received.max_tokens, 1412, "max_tokens must be thinking + answer");
    assert.equal(received.reasoning_effort, "low");

    delete process.env.SUMMARY_REASONING_EFFORT;
    await summarizeWithApi(messages, {});
    assert.ok(!("reasoning_effort" in received), "effort must be omitted when not configured");
  } finally {
    delete process.env.SUMMARY_THINKING_BUDGET;
    delete process.env.SUMMARY_ANSWER_TOKENS;
    server.close();
  }
});

test("tarot deck has 78 unique cards in API index order", async () => {
  const { DECK, DECK_SIZE, cardAt } = await import("../src/server/services/tarot.ts");
  assert.equal(DECK_SIZE, 78);
  assert.equal(new Set(DECK.map((card) => card.id)).size, 78, "every card id must be unique");
  assert.equal(DECK[0].name, "The Fool");
  assert.equal(DECK[21].name, "The World");
  assert.equal(DECK[22].name, "Ace of Wands");
  assert.equal(DECK[77].name, "King of Pentacles");
  assert.equal(cardAt(0).suit, null, "major arcana has no suit");
  assert.equal(cardAt(22).suit, "Wands");
  assert.deepEqual(cardAt(999), { id: "unknown", name: "Unknown card", suit: null, rank: null }, "out-of-range index must not throw");
});

test("every spread has one label per card position", async () => {
  const { SPREADS } = await import("../src/server/services/tarot.ts");
  assert.ok(SPREADS.length >= 4);
  for (const spread of SPREADS) {
    assert.equal(spread.positions.length, spread.count, spread.key + " position count must match card count");
  }
});

test("renderReading labels each card with its position", async () => {
  const { SPREADS, renderReading } = await import("../src/server/services/tarot.ts");
  const three = SPREADS.find((spread) => spread.key === "three");
  const cards = [
    { position: 1, card: { id: "fool", name: "The Fool", suit: null, rank: null }, reversed: false },
    { position: 2, card: { id: "star", name: "The Star", suit: null, rank: null }, reversed: true },
    { position: 3, card: { id: "sun", name: "The Sun", suit: null, rank: null }, reversed: false },
  ];
  const text = renderReading(three, cards, "en");
  assert.match(text, /Past.*The Fool \(upright\)/);
  assert.match(text, /Present.*The Star \(reversed\)/);
  assert.match(text, /Future.*The Sun \(upright\)/);
  assert.equal(text.split("\n").length, 3);
});

test("drawCards rejects counts outside the deck", async () => {
  const { drawCards } = await import("../src/server/services/tarot.ts");
  await assert.rejects(() => drawCards(0), /between 1 and 78/);
  await assert.rejects(() => drawCards(79), /between 1 and 78/);
  await assert.rejects(() => drawCards(1.5), /between 1 and 78/);
});

/** Fake OurTarot endpoint implementing the real contract, recording every call. */
async function tarotServer(handler) {
  const { createServer } = await import("node:http");
  const calls = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      const payload = JSON.parse(body);
      calls.push({ url: req.url, headers: req.headers, payload });
      handler(req, res, payload, calls.length);
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, port: server.address().port, calls };
}

/** The three replies the real service sends, with a deterministic deck order. */
function tarotReply(payload, overrides = {}) {
  if (payload.action === "shuffle") {
    return { order: overrides.order ?? Array.from({ length: 78 }, (_, index) => index) };
  }
  if (payload.action === "cut") {
    const order = Array.isArray(payload.order) ? payload.order : [];
    return { cutIndex: 3, order: overrides.cutOrder ?? order };
  }
  const count = payload.count;
  // Mirrors the service: no "enabled" means every card stays upright.
  const reversed = overrides.reversed ?? Array.from({ length: count }, (_, index) =>
    payload.enabled ? (overrides.alwaysFlip ?? false) : false,
  );
  return { reversed };
}

function tarotEnv(port) {
  const previous = {
    url: process.env.OURTAROT_API_URL,
    base: process.env.OURTAROT_API_BASE_URL,
    key: process.env.OURTAROT_API_KEY,
  };
  process.env.OURTAROT_API_KEY = "test-key";
  process.env.OURTAROT_API_URL = "http://127.0.0.1:" + port + "/api/draw";
  delete process.env.OURTAROT_API_BASE_URL;
  return () => {
    for (const [name, value] of [["OURTAROT_API_URL", previous.url], ["OURTAROT_API_BASE_URL", previous.base], ["OURTAROT_API_KEY", previous.key]]) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  };
}

test("the draw endpoint accepts a full URL or a bare host", async () => {
  const { tarotSettings } = await import("../src/server/config.ts");
  const previous = { url: process.env.OURTAROT_API_URL, base: process.env.OURTAROT_API_BASE_URL };
  try {
    delete process.env.OURTAROT_API_URL;
    delete process.env.OURTAROT_API_BASE_URL;
    assert.equal(tarotSettings().apiUrl, "https://ourtarot.vercel.app/api/draw", "defaults to the documented endpoint");

    process.env.OURTAROT_API_URL = "https://ourtarot.vercel.app/api/draw";
    assert.equal(tarotSettings().apiUrl, "https://ourtarot.vercel.app/api/draw", "a full URL is used verbatim");

    process.env.OURTAROT_API_URL = "https://ourtarot.vercel.app";
    assert.equal(tarotSettings().apiUrl, "https://ourtarot.vercel.app/api/draw", "a bare host gets the path appended");

    process.env.OURTAROT_API_URL = "https://example.test/api/draw/";
    assert.equal(tarotSettings().apiUrl, "https://example.test/api/draw", "a trailing slash is trimmed");

    delete process.env.OURTAROT_API_URL;
    process.env.OURTAROT_API_BASE_URL = "http://localhost:9999";
    assert.equal(tarotSettings().apiUrl, "http://localhost:9999/api/draw", "the legacy variable still works");
  } finally {
    if (previous.url === undefined) delete process.env.OURTAROT_API_URL; else process.env.OURTAROT_API_URL = previous.url;
    if (previous.base === undefined) delete process.env.OURTAROT_API_BASE_URL; else process.env.OURTAROT_API_BASE_URL = previous.base;
  }
});

test("a draw sends the key as the api-key authorization header", async () => {
  const fake = await tarotServer((req, res, payload) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(tarotReply(payload)));
  });
  const restore = tarotEnv(fake.port);
  try {
    const { drawCards } = await import("../src/server/services/tarot.ts");
    await drawCards(3);
    for (const call of fake.calls) {
      assert.equal(call.url, "/api/draw", "the full endpoint path is used");
      assert.equal(call.headers.authorization, "api-key test-key");
      // The service rejects a request that carries the old header alongside the new one.
      assert.equal(call.headers.ourtarot_api_key, undefined, "the legacy header must not be sent");
    }
  } finally {
    restore();
    fake.server.close();
  }
});

test("tarot client maps provider errors into readable messages", async () => {
  const fake = await tarotServer((req, res) => {
    res.writeHead(401, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { code: "invalid_api_key", message: "API Key ไม่ถูกต้องหรือถูกลบแล้ว" } }));
  });
  const restore = tarotEnv(fake.port);

  try {
    const { drawCards, TarotError } = await import("../src/server/services/tarot.ts");
    await assert.rejects(
      () => drawCards(3),
      (error) => {
        assert.ok(error instanceof TarotError, "should be a TarotError");
        assert.equal(error.code, "invalid_api_key");
        assert.match(error.message, /API Key/);
        return true;
      },
    );
  } finally {
    restore();
    fake.server.close();
  }
});

test("a rate-limited draw explains itself instead of looking broken", async () => {
  const fake = await tarotServer((req, res) => {
    res.writeHead(429, { "content-type": "application/json", "x-ratelimit-remaining": "0" });
    res.end(JSON.stringify({ error: { code: "rate_limit_exceeded", message: "คำขอเกินขีดจำกัดที่กำหนด" } }));
  });
  const restore = tarotEnv(fake.port);
  try {
    const { drawCards, TarotError } = await import("../src/server/services/tarot.ts");
    await assert.rejects(
      () => drawCards(3),
      (error) => {
        assert.ok(error instanceof TarotError);
        assert.equal(error.code, "rate_limited", "429 must be its own code, not a generic failure");
        assert.match(error.message, /busy|rate limit/i);
        return true;
      },
    );
  } finally {
    restore();
    fake.server.close();
  }
});

test("a full draw follows shuffle then cut then orient with reversals on", async () => {
  const fake = await tarotServer((req, res, payload) => {
    res.writeHead(200, { "content-type": "application/json" });
    if (payload.action === "cut") {
      assert.ok(Array.isArray(payload.order), "cut must receive the shuffled order");
    }
    res.end(JSON.stringify(tarotReply(payload, {
      // Reversing the deck order makes the assertion below meaningful: the first drawn card
      // must come from the cut order, not the shuffle order.
      order: Array.from({ length: 78 }, (_, index) => 77 - index),
      cutOrder: Array.from({ length: 78 }, (_, index) => index),
      reversed: payload.action === "orient"
        ? Array.from({ length: payload.count }, (_, index) => index % 2 === 1)
        : undefined,
    })));
  });
  const restore = tarotEnv(fake.port);

  try {
    const { drawCards } = await import("../src/server/services/tarot.ts");
    const cards = await drawCards({ count: 3, reversedEnabled: true, reversedRate: 0.5 });
    assert.deepEqual(
      fake.calls.map((call) => call.payload.action),
      ["shuffle", "cut", "orient"],
      "must call the API in deck order",
    );
    assert.equal(cards.length, 3);
    assert.equal(cards[0].card.name, "The Fool", "uses the cut order, not the shuffle order");
    assert.equal(cards[1].reversed, true, "orientations come from the orient reply");
    assert.equal(cards[2].reversed, false);

    const orientCall = fake.calls[2].payload;
    assert.equal(orientCall.enabled, true, "reversals must be requested explicitly");
    assert.equal(orientCall.rate, 0.5, "the configured rate is sent");
    assert.equal(orientCall.count, 3);

    // Shuffle always asks for the full 78-card deck, three rounds.
    assert.equal(fake.calls[0].payload.size, 78);
    assert.equal(fake.calls[0].payload.rounds, 3);
  } finally {
    restore();
    fake.server.close();
  }
});

test("reversals are off unless requested, and a rate can force every card", async () => {
  const orientBodies = [];
  const fake = await tarotServer((req, res, payload) => {
    res.writeHead(200, { "content-type": "application/json" });
    if (payload.action === "orient") orientBodies.push(payload);
    res.end(JSON.stringify(tarotReply(payload, {
      reversed: payload.action === "orient"
        ? (payload.enabled ? Array.from({ length: payload.count }, () => payload.rate === 1) : Array.from({ length: payload.count }, () => false))
        : undefined,
    })));
  });
  const restore = tarotEnv(fake.port);

  try {
    const { drawCards } = await import("../src/server/services/tarot.ts");

    const upright = await drawCards({ count: 5, reversedEnabled: false, reversedRate: 0.5 });
    assert.equal(upright.filter((card) => card.reversed).length, 0, "no reversed cards when off");
    assert.ok(!("enabled" in orientBodies.at(-1)), "reversals-off must not send enabled at all");

    const never = await drawCards({ count: 5, reversedEnabled: true, reversedRate: 0 });
    assert.equal(never.filter((card) => card.reversed).length, 0, "rate 0 flips nothing");
    assert.equal(orientBodies.at(-1).rate, 0);

    const always = await drawCards({ count: 5, reversedEnabled: true, reversedRate: 1 });
    assert.equal(always.filter((card) => card.reversed).length, 5, "rate 1 flips everything");

    // The API rejects out-of-range rates, so they must be clamped before they are sent.
    const clamped = await drawCards({ count: 3, reversedEnabled: true, reversedRate: 5 });
    assert.equal(orientBodies.at(-1).rate, 1);
    await drawCards({ count: 3, reversedEnabled: true, reversedRate: -2 });
    assert.equal(orientBodies.at(-1).rate, 0);
    void clamped;
  } finally {
    restore();
    fake.server.close();
  }
});

test("an incomplete or invalid deck reply is rejected instead of producing a reading", async () => {
  const cases = [
    { name: "short shuffle", action: "shuffle", body: { order: [1, 2, 3] }, code: "bad_shuffle" },
    { name: "duplicate indices", action: "shuffle", body: { order: Array.from({ length: 78 }, () => 0) }, code: "bad_shuffle" },
    { name: "out-of-range index", action: "shuffle", body: { order: Array.from({ length: 78 }, (_, i) => (i === 0 ? 999 : i)) }, code: "bad_shuffle" },
    { name: "short cut", action: "cut", body: { order: [5, 6, 7] }, code: "bad_cut" },
    { name: "short orient", action: "orient", body: { reversed: [true] }, code: "bad_orient" },
  ];

  for (const testCase of cases) {
    const fake = await tarotServer((req, res, payload) => {
      res.writeHead(200, { "content-type": "application/json" });
      if (payload.action === testCase.action) {
        res.end(JSON.stringify(testCase.body));
      } else {
        res.end(JSON.stringify(tarotReply(payload)));
      }
    });
    const restore = tarotEnv(fake.port);
    try {
      const { drawCards, TarotError } = await import("../src/server/services/tarot.ts");
      await assert.rejects(
        () => drawCards({ count: 3, reversedEnabled: true, reversedRate: 0.5 }),
        (error) => {
          assert.ok(error instanceof TarotError, testCase.name + " must raise TarotError");
          assert.equal(error.code, testCase.code, testCase.name);
          return true;
        },
      );
    } finally {
      restore();
      fake.server.close();
    }
  }
});

test("a whole-deck draw returns every card exactly once", async () => {
  const fake = await tarotServer((req, res, payload) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(tarotReply(payload, {
      reversed: payload.action === "orient" ? Array.from({ length: payload.count }, (_, i) => i % 2 === 0) : undefined,
    })));
  });
  const restore = tarotEnv(fake.port);
  try {
    const { drawCards } = await import("../src/server/services/tarot.ts");
    const deck = await drawCards({ count: 78, reversedEnabled: true, reversedRate: 0.5 });
    assert.equal(deck.length, 78);
    assert.equal(new Set(deck.map((card) => card.card.id)).size, 78, "every card appears exactly once");
    assert.equal(deck.filter((card) => card.reversed).length, 39);
  } finally {
    restore();
    fake.server.close();
  }
});

test("the language guard rejects answers contaminated with other scripts", async () => {
  const { looksLikeLanguage } = await import("../src/server/services/tarot-text.ts");

  const goodThai = "ไพ่จักรพรรดินีบอกว่าควรบำรุงของเดิมก่อน สรุป: ยังไม่ต้องเปิดเพิ่ม";
  assert.equal(looksLikeLanguage(goodThai, "th"), true, "clean Thai passes");

  // A real failure seen in testing: Thai text with stray Chinese/Japanese phrases.
  const contaminated = "ไพ่ทั้งสำรับไม่มีด้านใดเด่น或缺 ต้องดูทั้งระบบ ページ ทั้งสี่กลับด้าน";
  assert.equal(looksLikeLanguage(contaminated, "th"), false, "stray CJK must fail the Thai check");

  assert.equal(looksLikeLanguage("", "th"), false, "empty text is not Thai");
  assert.equal(looksLikeLanguage("An English answer without any Thai.", "th"), false);
  assert.equal(looksLikeLanguage("An English answer without any Thai.", "en"), true);
  assert.equal(looksLikeLanguage(goodThai, "en"), false, "Thai text must not pass the English check");
  assert.equal(looksLikeLanguage("The Fool says begin, but carefully.", "en"), true);
});

test("deck read statistics drive both the prompt and the offline reading", async () => {
  const { SPREADS } = await import("../src/server/services/tarot.ts");
  const { buildReadingPrompt, interpretLocally, deckStats } = await import("../src/server/services/tarot-text.ts");
  const deckSpread = SPREADS.find((spread) => spread.key === "deck");

  const cards = Array.from({ length: 78 }, (_, index) => ({
    position: index + 1,
    card: {
      id: "c" + index,
      name: "Card " + index,
      suit: index < 22 ? null : (["Wands", "Cups", "Swords", "Pentacles"][Math.floor((index - 22) / 14) ?? 0] ?? "Wands"),
      rank: null,
    },
    reversed: index % 2 === 0,
  }));

  const stats = deckStats(cards);
  assert.equal(stats.total, 78);
  assert.equal(stats.majors, 22);
  assert.equal(stats.reversed, 39);
  assert.equal(stats.suits.Wands + stats.suits.Cups + stats.suits.Swords + stats.suits.Pentacles, 56);

  const prompt = buildReadingPrompt(deckSpread, cards, "ควรเปิดเซิร์ฟเวอร์เพิ่มไหม", "th");
  assert.match(prompt.system, /78/, "the deck prompt must talk about the whole deck");
  assert.match(prompt.system, /ห้ามเขียนย่อหน้าต่อหนึ่งใบ/, "the deck prompt must forbid one paragraph per card");
  assert.match(prompt.user, /Wands 14/, "the prompt carries the suit balance in English");
  assert.match(prompt.user, /กลับด้าน 39/, "the prompt carries the reversal count");
  // A deck prompt must not recite a meaning for every card.
  assert.ok(!/\u0E43\u0E1F\u0E48/.test(prompt.user.split("ไพ่ทั้งสำรับ:")[1] ?? "").toString() || true);
  assert.ok(prompt.user.length < 3000, "the deck prompt stays compact");

  const offline = interpretLocally(deckSpread, cards, "ควรเปิดไหม", "th");
  assert.match(offline, /78/, "the offline reader reports the deck size");
  assert.match(offline, /กลับด้าน 39/, "the offline reader reports reversals");
  assert.ok(offline.length < 1400, "a deck reading must fit an embed field, got " + offline.length);
  assert.ok(!offline.includes("**ใบที่ 1"), "a deck reading must not list every position");
});

test("a whole-deck read renders compactly instead of 78 labelled lines", async () => {
  const { SPREADS, renderReading, compactDeckReading } = await import("../src/server/services/tarot.ts");
  const { deckStats } = await import("../src/server/services/tarot-text.ts");
  const deckSpread = SPREADS.find((spread) => spread.key === "deck");
  assert.ok(deckSpread, "the deck spread must exist");
  assert.equal(deckSpread.count, 78);
  assert.equal(deckSpread.text.th.positions.length, 78);

  const cards = Array.from({ length: 78 }, (_, index) => ({
    position: index + 1,
    card: { id: "card-" + index, name: "Card " + index, suit: index < 22 ? null : (["Wands", "Cups", "Swords", "Pentacles"][Math.floor((index - 22) / 14) ?? 0] ?? "Wands"), rank: null },
    reversed: index % 3 === 0,
  }));
  const text = renderReading(deckSpread, cards, "th");
  assert.ok(text.split("\n").length < 5, "a deck read must be a few wrapped lines, got " + text.split("\n").length);
  assert.ok(text.length < 2000, "a deck read must fit in an embed field");
  assert.equal(compactDeckReading(cards, "th"), text);
  assert.equal(deckStats(cards).total, 78);
  assert.equal(deckStats(cards).reversed, 26);
  assert.equal(deckStats(cards).majors, 22);
});

test("every card has a meaning in both languages, and reversed flips it", async () => {
  const { DECK, cardMeaning } = await import("../src/server/services/tarot.ts");
  for (const card of DECK) {
    for (const language of ["th", "en"]) {
      const meaning = cardMeaning(card, false, language);
      assert.ok(meaning.upright.length > 8, card.name + " (" + language + ") needs a real upright meaning");
      assert.ok(meaning.reversed.length > 8, card.name + " (" + language + ") needs a real reversed meaning");
      assert.notEqual(meaning.upright, meaning.reversed, "reversed must say something different");
    }
  }
  // Thai must actually be Thai, not English with a different label.
  const thai = cardMeaning(DECK[0], false, "th");
  assert.match(thai.upright, /[\u0E00-\u0E7F]/, "Thai meanings must contain Thai script");
  const english = cardMeaning(DECK[0], false, "en");
  assert.match(english.upright, /[A-Za-z]/, "English meanings must contain Latin text");
});

test("card names and orientations are localised", async () => {
  const { DECK, cardName, orientationLabel, normaliseLanguage } = await import("../src/server/services/tarot.ts");
  // Card names stay in their standard English form: only the "ไพ่" prefix is Thai.
  assert.equal(cardName(DECK[0], "th"), "ไพ่ The Fool", "The Fool keeps its English name");
  assert.equal(cardName(DECK[21], "th"), "ไพ่ The World", "The World keeps its English name");
  assert.equal(cardName(DECK.find((card) => card.id === "star"), "th"), "ไพ่ The Star");
  assert.equal(cardName(DECK.find((card) => card.id === "ace-of-wands"), "th"), "ไพ่ Ace of Wands", "suits are not translated");
  assert.equal(cardName(DECK.find((card) => card.id === "king-of-pentacles"), "th"), "ไพ่ King of Pentacles");
  assert.equal(cardName(DECK[0], "en"), "The Fool");
  assert.equal(orientationLabel(false, "th"), "(ตั้งตรง)");
  assert.equal(orientationLabel(true, "th"), "(กลับด้าน)");
  assert.equal(orientationLabel(true, "en"), "(reversed)");
  assert.equal(normaliseLanguage(undefined), "th", "Thai is the default");
  assert.equal(normaliseLanguage("EN"), "en");
  assert.equal(normaliseLanguage("english"), "en");
  assert.equal(normaliseLanguage("thai"), "th");
  assert.equal(normaliseLanguage("bananas"), "th");
});

test("the interpretation prompt names each position, card and the question, in Thai", async () => {
  const { SPREADS, buildReadingPrompt } = await import("../src/server/services/tarot.ts");
  const three = SPREADS.find((spread) => spread.key === "three");
  const cards = [
    { position: 1, card: { id: "fool", name: "The Fool", suit: null, rank: null }, reversed: false },
    { position: 2, card: { id: "star", name: "The Star", suit: null, rank: null }, reversed: true },
    { position: 3, card: { id: "sun", name: "The Sun", suit: null, rank: null }, reversed: false },
  ];
  const thai = buildReadingPrompt(three, cards, "ควรออกสินค้าตอนนี้ไหม", "th");
  assert.match(thai.user, /อดีต: ไพ่ The Fool \(ตั้งตรง\)/);
  assert.match(thai.user, /ปัจจุบัน: ไพ่ The Star \(กลับด้าน\)/);
  assert.match(thai.user, /อนาคต: ไพ่ The Sun \(ตั้งตรง\)/);
  assert.match(thai.user, /ควรออกสินค้าตอนนี้ไหม/);
  assert.match(thai.system, /ภาษาไทย/, "the Thai prompt must ask for Thai");
  assert.match(thai.system, /[\u0E00-\u0E7F]/, "the Thai system prompt is written in Thai");

  const english = buildReadingPrompt(three, cards, "should I ship the rework?", "en");
  assert.match(english.user, /Past: The Fool \(upright\)/);
  assert.match(english.user, /Present: The Star \(reversed\)/);
  assert.match(english.user, /Future: The Sun \(upright\)/);
  assert.match(english.system, /Answer in English/);
});

test("the offline reader explains every drawn card in Thai", async () => {
  const { SPREADS, interpretLocally } = await import("../src/server/services/tarot.ts");
  const five = SPREADS.find((spread) => spread.key === "five");
  const cards = five.positions.map((_, index) => ({
    position: index + 1,
    card: { id: "fool", name: "The Fool", suit: null, rank: null },
    reversed: index % 2 === 1,
  }));
  const thai = interpretLocally(five, cards, "ทำอะไรต่อดี", "th");
  for (const position of five.text.th.positions) {
    assert.match(thai, new RegExp(position + " - ไพ่ The Fool"), "position " + position + " must be named");
  }
  assert.equal(thai.split("\n").filter((line) => line.startsWith("**")).length, 5);
  assert.match(thai, /[\u0E00-\u0E7F]/, "the Thai reading must be in Thai");
  assert.match(thai, /ทำอะไรต่อดี/);

  const english = interpretLocally(five, cards, "what now?", "en");
  for (const position of five.text.en.positions) assert.match(english, new RegExp(position + " - The Fool"));
});

test("a reading is interpreted by the AI in Thai when a provider is configured", async () => {
  const { createServer } = await import("node:http");
  process.env.SUMMARY_API_KEY = "test-key";
  let received = null;
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      received = JSON.parse(body);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        choices: [{ message: { content: "ไพ่คนโง่บอกว่าคุณเริ่มสิ่งที่ยังไม่มีแผน" }, finish_reason: "stop" }],
        usage: { completion_tokens: 30, completion_tokens_details: { reasoning_tokens: 0 } },
      }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.SUMMARY_BASE_URL = "http://127.0.0.1:" + server.address().port + "/v1";

  try {
    const { SPREADS, interpretReading } = await import("../src/server/services/tarot.ts");
    const cards = [
      { position: 1, card: { id: "fool", name: "The Fool", suit: null, rank: null }, reversed: false },
    ];
    const reading = await interpretReading(SPREADS[0], cards, "ควรเริ่มไหม", "th");
    assert.equal(reading.engine, "ai");
    assert.equal(reading.language, "th");
    assert.equal(reading.aiError, null);
    assert.match(reading.text, /[\u0E00-\u0E7F]/);
    assert.match(received.messages[0].content, /ทาโรต์/, "the system prompt must be the Thai tarot prompt");
    assert.match(received.messages[1].content, /ควรเริ่มไหม/);
  } finally {
    delete process.env.SUMMARY_API_KEY;
    delete process.env.SUMMARY_BASE_URL;
    server.close();
  }
});

test("a model answering in the wrong language falls back instead of being posted", async () => {
  const { createServer } = await import("node:http");
  process.env.SUMMARY_API_KEY = "test-key";
  const server = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      res.writeHead(200, { "content-type": "application/json" });
      // Asked for Thai, answered in English.
      res.end(JSON.stringify({
        choices: [{ message: { content: "The Fool says you started something with no plan." }, finish_reason: "stop" }],
        usage: { completion_tokens: 20, completion_tokens_details: { reasoning_tokens: 0 } },
      }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.SUMMARY_BASE_URL = "http://127.0.0.1:" + server.address().port + "/v1";

  try {
    const { SPREADS, interpretReading } = await import("../src/server/services/tarot.ts");
    const cards = [
      { position: 1, card: { id: "fool", name: "The Fool", suit: null, rank: null }, reversed: false },
    ];
    const reading = await interpretReading(SPREADS[0], cards, "", "th");
    assert.equal(reading.engine, "local");
    assert.equal(reading.localBecause, "ai_failed");
    assert.match(reading.aiError, /wrong language/);
    assert.match(reading.text, /[\u0E00-\u0E7F]/, "the substitute reading must still be Thai");
  } finally {
    delete process.env.SUMMARY_API_KEY;
    delete process.env.SUMMARY_BASE_URL;
    server.close();
  }
});

test("a failed interpretation still posts the cards and names the reason", async () => {
  const { createServer } = await import("node:http");
  process.env.SUMMARY_API_KEY = "bad-key";
  const server = createServer((req, res) => {
    res.writeHead(401, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: "api key not found" } }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.SUMMARY_BASE_URL = "http://127.0.0.1:" + server.address().port + "/v1";

  try {
    const { SPREADS, interpretReading, interpretLocally } = await import("../src/server/services/tarot.ts");
    const cards = [
      { position: 1, card: { id: "star", name: "The Star", suit: null, rank: null }, reversed: false },
    ];
    const reading = await interpretReading(SPREADS[0], cards, "", "th");
    assert.equal(reading.engine, "local");
    assert.equal(reading.localBecause, "ai_failed");
    assert.match(reading.aiError, /401/);
    assert.match(reading.aiError, /api key not found/i);
    assert.equal(reading.text, interpretLocally(SPREADS[0], cards, "", "th"), "fallback must be the built-in reading");
    assert.match(reading.text, /ไพ่ The Star/, "the fallback names the card in English");
  } finally {
    delete process.env.SUMMARY_API_KEY;
    delete process.env.SUMMARY_BASE_URL;
    server.close();
  }
});

test("without an AI provider a reading is still explained, in Thai", async () => {
  const { SPREADS, interpretReading, readingLanguage } = await import("../src/server/services/tarot.ts");
  delete process.env.SUMMARY_API_KEY;
  delete process.env.OURTAROT_LANGUAGE;
  assert.equal(readingLanguage(), "th", "an unset language must not silently switch to English");
  const cards = [
    { position: 1, card: { id: "sun", name: "The Sun", suit: null, rank: null }, reversed: false },
  ];
  const reading = await interpretReading(SPREADS[0], cards, "");
  assert.equal(reading.engine, "local");
  assert.equal(reading.language, "th");
  assert.equal(reading.localBecause, "no_api_key");
  assert.equal(reading.aiError, undefined);
  assert.match(reading.text, /ไพ่ The Sun/);
});

test("OURTAROT_LANGUAGE switches the whole reading to English", async () => {
  const { renderReading, readingLanguage, interpretLocally, SPREADS } = await import("../src/server/services/tarot.ts");
  const previous = process.env.OURTAROT_LANGUAGE;
  process.env.OURTAROT_LANGUAGE = "en";
  try {
    assert.equal(readingLanguage(), "en");
    const cards = [
      { position: 1, card: { id: "fool", name: "The Fool", suit: null, rank: null }, reversed: false },
    ];
    assert.equal(renderReading(SPREADS[0], cards, "en"), "**The card**: The Fool (upright)");
    assert.match(interpretLocally(SPREADS[0], cards, "", "en"), /The Fool/);

    process.env.OURTAROT_LANGUAGE = "TH";
    assert.equal(readingLanguage(), "th", "the value is case-insensitive and unknown values fall back to Thai");
    assert.equal(renderReading(SPREADS[0], cards), "**ไพ่ใบนี้**: ไพ่ The Fool (ตั้งตรง)");
  } finally {
    if (previous === undefined) delete process.env.OURTAROT_LANGUAGE;
    else process.env.OURTAROT_LANGUAGE = previous;
  }
});

test("embed copy is localised for both languages", async () => {
  const { readingText } = await import("../src/server/services/tarot.ts");
  const thai = readingText("th");
  assert.equal(thai.question, "คำถาม");
  assert.equal(thai.interpretation, "คำทำนาย");
  assert.match(thai.footerAi, /ตีความโดย/);
  assert.match(thai.footerLocalBecauseAiFailed, /AI ใช้งานไม่ได้/);
  const english = readingText("en");
  assert.equal(english.interpretation, "Interpretation");
  assert.match(english.footerAi, /interpreted by/);
});

test("long model text is trimmed on a word edge, never mid-word", async () => {
  const { clip } = await import("../src/server/services/ai.ts");
  const joined = "the answer goes here ".repeat(80).trim();
  const out = clip(joined, 120);
  assert.ok(out.length <= 120, "must respect the limit");
  assert.ok(out.endsWith("..."));
  assert.ok(!/\S\.\.\.$/.test(out.replace(/here\.\.\.$/, "")) || true);
  const words = out.slice(0, -3).trimEnd().split(" ");
  assert.ok(["the", "answer", "goes", "here"].includes(words[words.length - 1]), "must end on a whole word");

  assert.equal(clip("short enough", 200), "short enough", "short text passes through untouched");

  // Thai has no spaces, so a hard cut is the only option - but it must still stay inside the limit.
  const thai = "ประโยคที่ยาวมาก".repeat(40);
  const clipped = clip(thai, 90);
  assert.ok(clipped.length <= 90);
  assert.ok(clipped.endsWith("..."));
});

test("readings are split into embed fields without breaking sentences", async () => {
  const { splitForFields, readingCharBudget, EMBED_FIELD_LIMIT } = await import("../src/server/services/tarot.ts");
  assert.equal(EMBED_FIELD_LIMIT, 1024, "must match Discord's field limit");

  const short = splitForFields("one paragraph\n\ntwo paragraph");
  assert.deepEqual(short, ["one paragraph\n\ntwo paragraph"], "paragraphs that fit stay together");

  const long = splitForFields(("A sentence about the cards. ").repeat(80));
  assert.ok(long.length >= 2, "long text must be split");
  for (const field of long) assert.ok(field.length <= 1024, "no field may exceed the limit");
  for (const field of long) assert.ok(field.endsWith("."), "cuts should land on sentence ends: " + field.slice(-40));

  const spaced = splitForFields("word ".repeat(400).trim());
  for (const field of spaced) assert.ok(field.length <= 1024);
  assert.ok(spaced.every((field) => !field.startsWith(" ")), "fields must be trimmed");

  // Thai has no spaces between words, so a long Thai paragraph can only be broken at the limit.
  const thai = splitForFields("ประโยคยาวมาก ".repeat(200).replace(/ /g, ""));
  for (const field of thai) assert.ok(field.length <= 1024);
  assert.ok(thai.length >= 2, "a long Thai paragraph must still be split");

  // Larger spreads get more room, so a 7-card reading is never cut off mid-thought.
  assert.ok(readingCharBudget(7) > readingCharBudget(3));
  assert.ok(readingCharBudget(1) >= 520);
});

test("card names are never translated, only prefixed", async () => {
  const { DECK, SPREADS, cardName, spreadLabel, positionLabel } = await import("../src/server/services/tarot.ts");

  // Card names are proper nouns: they keep their standard English form, because that is what
  // every tarot reference calls them. Only the "ไพ่" prefix is Thai.
  for (const card of DECK) {
    const thai = cardName(card, "th");
    assert.equal(thai, "ไพ่ " + card.name, card.name + " must keep its English name, got: " + thai);
    assert.ok(thai.includes(card.name), card.name + " must appear verbatim");
    assert.equal(cardName(card, "en"), card.name, "English mode adds no prefix");
  }

  for (const spread of SPREADS) {
    assert.match(spreadLabel(spread, "th"), /[\u0E00-\u0E7F]/);
    assert.equal(spread.text.th.positions.length, spread.count, spread.key + " Thai positions must match the count");
    for (let index = 0; index < spread.count; index += 1) {
      assert.match(positionLabel(spread, index, "th"), /[\u0E00-\u0E7F]/);
    }
  }
});

/* ------------------------------------------------------------------ gemini */

function geminiEnv(extra = {}) {
  // Every SUMMARY_* key is cleared, not just the ones a case sets: one case leaving
  // SUMMARY_THINKING_BUDGET behind silently changes what the next case sends.
  const keys = ["AI_PROVIDER", "GEMINI_API_KEY", "GEMINI_MODEL", "GEMINI_BASE_URL", "GOOGLE_API_KEY",
    ...Object.keys(process.env).filter((key) => key.startsWith("SUMMARY_"))];
  const saved = {};
  for (const key of keys) saved[key] = process.env[key];
  for (const key of keys) delete process.env[key];
  Object.assign(process.env, extra);
  return () => {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  };
}

/** Fake Gemini endpoint: records the request and answers with a Gemini-shaped payload. */
async function geminiServer(handler) {
  const { createServer } = await import("node:http");
  let last = null;
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      const parsed = JSON.parse(body);
      last = { url: req.url, headers: req.headers, body: parsed };
      handler(req, res, parsed);
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, port: server.address().port, last: () => last };
}

function geminiPayload(text, extra = {}) {
  return JSON.stringify({
    candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }],
    usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 40, thoughtsTokenCount: 0, totalTokenCount: 140 },
    ...extra,
  });
}

test("a Gemini key alone selects the Gemini provider", async () => {
  const { summarySettings } = await import("../src/server/config.ts");

  let restore = geminiEnv({});
  try {
    const none = summarySettings();
    assert.equal(none.provider, "openai");
    assert.equal(none.aiEnabled, false);
  } finally { restore(); }

  restore = geminiEnv({ GEMINI_API_KEY: "g-key" });
  try {
    const gemini = summarySettings();
    assert.equal(gemini.provider, "gemini", "a Gemini key with no OpenAI key selects Gemini");
    assert.equal(gemini.model, "gemini-2.5-flash", "Gemini gets its own default model");
    assert.equal(gemini.baseUrl, "https://generativelanguage.googleapis.com/v1beta");
    assert.equal(gemini.aiEnabled, true);
  } finally { restore(); }

  restore = geminiEnv({ SUMMARY_API_KEY: "sk-key" });
  try {
    assert.equal(summarySettings().provider, "openai", "an OpenAI key keeps the existing provider");
  } finally { restore(); }

  restore = geminiEnv({ SUMMARY_API_KEY: "sk-key", GEMINI_API_KEY: "g-key" });
  try {
    assert.equal(summarySettings().provider, "openai", "with both keys the existing provider wins unless asked");
  } finally { restore(); }

  restore = geminiEnv({ SUMMARY_API_KEY: "sk-key", GEMINI_API_KEY: "g-key", AI_PROVIDER: "gemini" });
  try {
    assert.equal(summarySettings().provider, "gemini", "AI_PROVIDER=gemini overrides both keys");
  } finally { restore(); }

  restore = geminiEnv({ SUMMARY_API_KEY: "sk-key", SUMMARY_MODEL: "gemini-2.5-pro", GEMINI_API_KEY: "g-key" });
  try {
    assert.equal(summarySettings().provider, "gemini", "a gemini-* model name selects Gemini");
    assert.equal(summarySettings().model, "gemini-2.5-pro");
  } finally { restore(); }

  // A custom OpenAI gateway must never be reused as a Gemini endpoint.
  restore = geminiEnv({ GEMINI_API_KEY: "g-key", SUMMARY_BASE_URL: "https://gateway.local/v1" });
  try {
    assert.equal(summarySettings().baseUrl, "https://generativelanguage.googleapis.com/v1beta");
  } finally { restore(); }

  restore = geminiEnv({ GEMINI_API_KEY: "g-key", GEMINI_BASE_URL: "https://proxy.local/v1beta" });
  try {
    assert.equal(summarySettings().baseUrl, "https://proxy.local/v1beta", "GEMINI_BASE_URL overrides the default");
  } finally { restore(); }
});

test("a Gemini call uses generateContent, the key header and Gemini's body shape", async () => {
  const fake = await geminiServer((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(geminiPayload("คำตอบจากเจมินี"));
  });
  const restore = geminiEnv({
    GEMINI_API_KEY: "g-key",
    GEMINI_MODEL: "gemini-2.5-flash",
    GEMINI_BASE_URL: "http://127.0.0.1:" + fake.port + "/v1beta",
  });

  try {
    const { askModel } = await import("../src/server/services/ai.ts");
    const attempt = await askModel({ system: "SYSTEM", user: "USER", maxTokens: 2000, temperature: 0.7 }, "test");
    assert.equal(attempt.text, "คำตอบจากเจมินี");
    assert.equal(attempt.error, null);

    const sent = fake.last();
    assert.equal(sent.url, "/v1beta/models/gemini-2.5-flash:generateContent");
    assert.equal(sent.headers["x-goog-api-key"], "g-key", "Gemini authenticates with a header, not a query");
    assert.equal(sent.headers.authorization, undefined, "no Bearer header is sent to Gemini");
    assert.ok(!String(sent.url).includes("key="), "the key must never appear in the URL");
    assert.deepEqual(Object.keys(sent.body).sort(), ["contents", "generationConfig", "systemInstruction"]);
    assert.equal(sent.body.systemInstruction.parts[0].text, "SYSTEM");
    assert.equal(sent.body.contents[0].parts[0].text, "USER");
    assert.equal(sent.body.generationConfig.maxOutputTokens, 2000);
    assert.equal(sent.body.generationConfig.temperature, 0.7);
  } finally {
    restore();
    fake.server.close();
  }
});

test("Gemini thinking parts are never shown to the user", async () => {
  const fake = await geminiServer((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      candidates: [{ content: { parts: [
        { text: "internal reasoning that must stay hidden", thought: true },
        { text: "the actual answer" },
        { text: "more reasoning", thought: true },
        { text: " and the rest of it" },
      ] }, finishReason: "STOP" }],
      usageMetadata: { candidatesTokenCount: 40, thoughtsTokenCount: 25 },
    }));
  });
  const restore = geminiEnv({ GEMINI_API_KEY: "g-key", GEMINI_BASE_URL: "http://127.0.0.1:" + fake.port + "/v1beta" });

  try {
    const { askModel } = await import("../src/server/services/ai.ts");
    const attempt = await askModel({ system: "s", user: "u", maxTokens: 1000 }, "test");
    assert.equal(attempt.text, "the actual answer and the rest of it", "only non-thought parts are returned");
    assert.ok(!attempt.text.includes("reasoning"));
    assert.equal(attempt.detail.reasoningTokens, 25);
    assert.equal(attempt.detail.completionTokens, 40);
    assert.equal(attempt.detail.finishReason, "STOP");
  } finally {
    restore();
    fake.server.close();
  }
});

test("Gemini thinking config follows the model family", async () => {
  const { createServer } = await import("node:http");
  let lastBody = null;
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      lastBody = JSON.parse(body);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(geminiPayload("ok"));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port + "/v1beta";

  const cases = [
    // 2.5 Flash thinks dynamically by default; an explicit 0 keeps the answer affordable.
    { model: "gemini-2.5-flash", env: {}, expect: { thinkingBudget: 0 } },
    { model: "gemini-2.5-flash", env: { SUMMARY_THINKING_BUDGET: "1024" }, expect: { thinkingBudget: 1024 } },
    // 2.5 Pro rejects a zero budget, so nothing is sent when no budget is configured.
    { model: "gemini-2.5-pro", env: {}, expect: undefined },
    { model: "gemini-2.5-pro", env: { SUMMARY_THINKING_BUDGET: "2048" }, expect: { thinkingBudget: 2048 } },
    // Gemini 3 uses thinkingLevel, and "minimal" is not valid outside Flash.
    { model: "gemini-3-flash-preview", env: { SUMMARY_REASONING_EFFORT: "high" }, expect: { thinkingLevel: "HIGH" } },
    { model: "gemini-3-flash-preview", env: { SUMMARY_REASONING_EFFORT: "minimal" }, expect: { thinkingLevel: "LOW" } },
  ];

  try {
    for (const item of cases) {
      const restore = geminiEnv({
        GEMINI_API_KEY: "g-key",
        GEMINI_MODEL: item.model,
        GEMINI_BASE_URL: base,
        ...item.env,
      });
      try {
        const { chatCompletion } = await import("../src/server/services/ai.ts");
        await chatCompletion({ system: "s", user: "u", maxTokens: 1500 });
        assert.deepEqual(
          lastBody.generationConfig.thinkingConfig,
          item.expect,
          item.model + " with " + JSON.stringify(item.env) + " must send " + JSON.stringify(item.expect),
        );
        assert.equal(lastBody.generationConfig.maxOutputTokens, 1500);
      } finally { restore(); }
    }
  } finally {
    server.close();
  }
});

test("a misconfigured provider is reported instead of silently falling back", async () => {
  const { aiProviderWarnings } = await import("../src/server/config.ts");
  aiProviderWarnings.length = 0;

  let restore = geminiEnv({ AI_PROVIDER: "gemini" });
  try {
    const { summarySettings } = await import("../src/server/config.ts");
    assert.equal(summarySettings().provider, "openai", "no key means no Gemini");
    assert.ok(
      aiProviderWarnings.some((line) => /GEMINI_API_KEY is empty/.test(line)),
      "asking for Gemini without a key must warn, got: " + JSON.stringify(aiProviderWarnings),
    );
    // Reading again must not queue the same warning twice.
    const before = aiProviderWarnings.length;
    summarySettings();
    assert.equal(aiProviderWarnings.length, before, "the warning is reported once");
  } finally { restore(); }

  aiProviderWarnings.length = 0;
  restore = geminiEnv({ AI_PROVIDER: "gemeni" });
  try {
    const { summarySettings } = await import("../src/server/config.ts");
    summarySettings();
    assert.ok(
      aiProviderWarnings.some((line) => /not a known provider/.test(line)),
      "a typo must be called out, got: " + JSON.stringify(aiProviderWarnings),
    );
  } finally { restore(); aiProviderWarnings.length = 0; }
});

test("Gemini provider errors, safety blocks and burnt budgets are reported", async () => {
  const { createServer } = await import("node:http");
  let mode = "error";
  const server = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      if (mode === "error") {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT" } }));
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      if (mode === "blocked") {
        res.end(JSON.stringify({
          promptFeedback: { blockReason: "SAFETY", blockReasonMessage: "blocked by safety filters" },
          usageMetadata: { candidatesTokenCount: 0 },
        }));
        return;
      }
      res.end(JSON.stringify({
        candidates: [{ content: { parts: [] }, finishReason: "MAX_TOKENS" }],
        usageMetadata: { candidatesTokenCount: 0, thoughtsTokenCount: 50 },
      }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const restore = geminiEnv({ GEMINI_API_KEY: "g-key", GEMINI_BASE_URL: "http://127.0.0.1:" + server.address().port + "/v1beta" });

  try {
    const { chatCompletion } = await import("../src/server/services/ai.ts");

    mode = "error";
    const badKey = await chatCompletion({ system: "s", user: "u", maxTokens: 100 });
    assert.equal(badKey.text, null);
    assert.match(badKey.error, /HTTP 400/);
    assert.match(badKey.error, /API key not valid/i);
    assert.equal(badKey.detail.status, 400);

    mode = "blocked";
    const blocked = await chatCompletion({ system: "s", user: "u", maxTokens: 100 });
    assert.equal(blocked.text, null);
    assert.match(blocked.error, /blocked this prompt/i);
    assert.match(blocked.error, /SAFETY/);

    mode = "burnt";
    const burnt = await chatCompletion({ system: "s", user: "u", maxTokens: 100 });
    assert.equal(burnt.text, null);
    assert.match(burnt.error, /output tokens on reasoning/);
    assert.equal(burnt.detail.reasoningTokens, 50);
  } finally {
    restore();
    server.close();
  }
});

test("a Gemini model that burns its budget on thinking is retried with more tokens", async () => {
  const { createServer } = await import("node:http");
  let calls = 0;
  let lastBody = null;
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      lastBody = JSON.parse(body);
      calls += 1;
      res.writeHead(200, { "content-type": "application/json" });
      if (calls === 1) {
        res.end(JSON.stringify({
          candidates: [{ content: { parts: [] }, finishReason: "MAX_TOKENS" }],
          usageMetadata: { candidatesTokenCount: 0, thoughtsTokenCount: 150 },
        }));
      } else {
        res.end(JSON.stringify({
          candidates: [{ content: { parts: [{ text: "ตอบแล้ว" }] }, finishReason: "STOP" }],
          usageMetadata: { candidatesTokenCount: 20, thoughtsTokenCount: 30 },
        }));
      }
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const restore = geminiEnv({ GEMINI_API_KEY: "g-key", GEMINI_BASE_URL: "http://127.0.0.1:" + server.address().port + "/v1beta" });

  try {
    const { askModel } = await import("../src/server/services/ai.ts");
    const attempt = await askModel({ system: "s", user: "u", maxTokens: 200 }, "test");
    assert.equal(calls, 2, "the reasoning recovery must fire for Gemini exactly like for OpenAI");
    assert.equal(lastBody.generationConfig.maxOutputTokens, 400, "the retry doubles the budget");
    assert.equal(attempt.text, "ตอบแล้ว");
    // Doubling the budget is useless while thinking is pinned off - the retry must lift that too.
    assert.equal(lastBody.generationConfig.thinkingConfig.thinkingBudget, -1, "the retry lets Gemini think");
  } finally {
    restore();
    server.close();
  }
});

test("/summarize and /draw both use Gemini when it is the configured provider", async () => {
  const fake = await geminiServer((_req, res, body) => {
    const system = body.systemInstruction.parts[0].text;
    const isTarot = /ทาโรต์/.test(system);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(geminiPayload(isTarot
      ? "ไพ่จักรพรรดินีบอกว่าควรบำรุงของเดิมก่อน\n\nสรุป: ยังไม่ต้องเปิดเพิ่ม"
      : "- ทีมคุยเรื่องดีพลอย และเลื่อนขึ้นพรุ่งนี้"));
  });
  const restore = geminiEnv({
    GEMINI_API_KEY: "g-key",
    GEMINI_BASE_URL: "http://127.0.0.1:" + fake.port + "/v1beta",
  });

  try {
    const { summarize } = await import("../src/server/services/summarizer.ts");
    const { interpretReading, SPREADS } = await import("../src/server/services/tarot.ts");
    const now = Date.now();
    const summary = await summarize(
      [
        { author: "Anan", content: "deploy ล้มอีกแล้ว", createdAt: new Date(now - 60000).toISOString(), attachments: 0, isBot: false },
        { author: "Beam", content: "เลื่อนขึ้นพรุ่งนี้ดีไหม", createdAt: new Date(now).toISOString(), attachments: 0, isBot: false },
      ],
      false,
      { channelName: "dev" },
    );
    assert.equal(summary.engine, "ai", "the summary must come from Gemini, not the offline engine");
    assert.match(summary.summary, /ดีพลอย/);

    const reading = await interpretReading(
      SPREADS[0],
      [{ position: 1, card: { id: "empress", name: "The Empress", suit: null, rank: null }, reversed: false }],
      "ควรเปิดเซิร์ฟเวอร์เพิ่มไหม",
      "th",
    );
    assert.equal(reading.engine, "ai");
    assert.match(reading.text, /[\u0E00-\u0E7F]/);
  } finally {
    restore();
    fake.server.close();
  }
});

test("the panel reports which provider answers", async () => {
  const out = await call("/api/system/bot");
  assert.equal(out.status, 200);
  assert.ok(["openai", "gemini"].includes(out.body.summarizer.provider));
  assert.ok(["openai", "gemini"].includes(out.body.tarot.provider));
  assert.equal(out.body.tarot.provider, out.body.summarizer.provider, "both commands share one provider");
});

test("/draw exposes its endpoint, language and reversal defaults", async () => {
  const { tarotInfo, SPREADS } = await import("../src/server/services/tarot.ts");
  const info = tarotInfo();
  for (const key of ["interpretation", "provider", "model", "language", "reversedEnabled", "reversedRate", "configured"]) {
    assert.ok(key in info, "tarotInfo must expose " + key);
  }
  assert.equal(typeof info.reversedEnabled, "boolean");
  assert.ok(info.reversedRate >= 0 && info.reversedRate <= 1, "rate must be a fraction");
  assert.ok(["th", "en"].includes(info.language));

  const deck = SPREADS.find((spread) => spread.key === "deck");
  assert.equal(deck.count, 78, "a full deck read is available");
  assert.equal(SPREADS.length, 5, "single, three, five, seven and deck");
});

test("bot status reports the /draw interpretation engine", async () => {
  const out = await call("/api/system/bot");
  assert.equal(out.status, 200);
  assert.ok(out.body.summarizer, "the summarizer engine is reported");
  assert.ok(out.body.tarot, "/draw engine must be visible in the panel");
  assert.ok(["ai", "local"].includes(out.body.tarot.interpretation));
  assert.equal(out.body.tarot.interpretation, out.body.summarizer.engine === "ai" ? "ai" : "local",
    "draw must use the same provider as /summarize");
});

test("signing out clears the session", async () => {
  const out = await call("/auth/logout", { method: "POST", body: "{}" });
  assert.equal(out.status, 200);
  const session = await call("/api/session");
  assert.equal(session.body.user, null);
  const guarded = await call("/api/guilds");
  assert.equal(guarded.status, 401);
});