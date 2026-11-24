import { spawn } from "node:child_process";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PORT = 4400 + Math.floor(Math.random() * 40);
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

test("signing out clears the session", async () => {
  const out = await call("/auth/logout", { method: "POST", body: "{}" });
  assert.equal(out.status, 200);
  const session = await call("/api/session");
  assert.equal(session.body.user, null);
  const guarded = await call("/api/guilds");
  assert.equal(guarded.status, 401);
});
