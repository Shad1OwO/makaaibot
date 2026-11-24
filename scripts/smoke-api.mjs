/** Quick manual smoke test against a running dev API (demo mode). */
const BASE = process.env.SMOKE_BASE || "http://127.0.0.1:4310";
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

const login = await call("/auth/demo", { method: "POST", body: "{}" });
console.log("demo sign-in:", login.status);
const guilds = await call("/api/guilds");
console.log("servers:", guilds.status, guilds.body.map((guild) => guild.name).join(", "));
const guildId = guilds.body[0].id;
for (const suffix of ["/overview", "/meta", "/settings", "/moderation/cases", "/members", "/automations", "/audit"]) {
  const result = await call("/api/guilds/" + guildId + suffix);
  console.log(suffix, "->", result.status);
}
const warn = await call("/api/guilds/" + guildId + "/moderation/actions", {
  method: "POST",
  body: JSON.stringify({ action: "warn", userId: "221038475621039112", reason: "smoke test" }),
});
console.log("warn action ->", warn.status, warn.body.targetTag ?? warn.body.error?.message);
