import { config } from "../config.js";
import { db, nowIso } from "../db/index.js";
import { createAutomation, createReactionPanel, ensureSettings, updateSettings, upsertGuild, writeAudit } from "../db/repos.js";
import { DEMO_CASE_SEED, DEMO_GUILDS, DEMO_USER, seeded } from "./fixtures.js";

/** Create the demo bookkeeping table (safe on every boot). */
export function ensureDemoMetaTable(): void {
  db.exec("CREATE TABLE IF NOT EXISTS demo_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);");
}

function demoSeeded(): boolean {
  const row = db.prepare("SELECT value FROM demo_meta WHERE key = 'seeded'").get() as { value: string } | undefined;
  return Boolean(row);
}

/** Seed sample servers, cases, automations and activity so demo mode feels alive. */
export function seedDemoData(force = false): boolean {
  if (!config.demoMode) return false;
  ensureDemoMetaTable();
  if (demoSeeded() && !force) return false;
  if (force) {
    db.exec(
      "DELETE FROM mod_cases; DELETE FROM automations; DELETE FROM audit_log; DELETE FROM activity_daily; DELETE FROM guild_settings; DELETE FROM guilds;",
    );
  }

  for (const guild of DEMO_GUILDS) {
    upsertGuild({
      id: guild.id,
      name: guild.name,
      iconUrl: null,
      ownerId: guild.ownerId,
      memberCount: guild.memberCount,
      botPresent: true,
    });
    ensureSettings(guild.id);

    const nameById = new Map(guild.members.map((item) => [item.id, item.displayName]));
    const textChannels = guild.channels.filter((channel) => channel.type === "text");
    const channelByName = (name: string): string | null =>
      textChannels.find((channel) => channel.name === name)?.id ?? textChannels[0]?.id ?? null;

    const welcomeChannel = channelByName("welcome") ?? channelByName("greetings") ?? channelByName("general");
    const logChannel = channelByName("mod-log") ?? channelByName("logbook") ?? channelByName("archives");
    const baseRoles = guild.roles.filter((role) => ["Member", "Guest", "Observer"].includes(role.name)).map((role) => role.id);

    updateSettings(
      guild.id,
      {
        timezone: guild.id === "1041728394857263104" ? "Asia/Bangkok" : "UTC",
        modLogEnabled: true,
        modLogChannelId: logChannel,
        loggingEnabled: true,
        loggingChannelId: logChannel,
        loggingEvents: ["member_join", "member_leave", "message_delete", "message_edit", "mod_action"],
        welcomeEnabled: true,
        welcomeChannelId: welcomeChannel,
        welcomeMessage:
          guild.id === "1041728394857263104"
            ? "Welcome aboard, {user}! You are member #{memberCount} in {server}. Read #rules then say hi in #introductions."
            : "Hey {user}, welcome to {server}. Glad to have you.",
        autoroleEnabled: true,
        autoroleRoleIds: baseRoles,
        requireReason: true,
        escalationWindowHours: 24,
      },
      null,
    );

    const welcomeAutomation = createAutomation(guild.id, {
      kind: "welcome",
      name: "Welcome card",
      enabled: true,
      config: {
        type: "welcome",
        channelId: welcomeChannel,
        message:
          guild.id === "1041728394857263104"
            ? "Ahoy {user} - welcome to **{server}**! We are **{memberCount}** strong. Grab a role and say hello in #introductions."
            : "Welcome to {server}, {user}!",
        dm: guild.id === "1041728394857263104",
        embed: true,
      },
    });
    const autoroleAutomation = createAutomation(guild.id, {
      kind: "autorole",
      name: "Member role on join",
      enabled: true,
      config: { type: "autorole", roleIds: baseRoles, delaySeconds: 0 },
    });
    createAutomation(guild.id, {
      kind: "autoresponder",
      name: "FAQ: how do I get roles",
      enabled: true,
      config: {
        type: "autoresponder",
        trigger: "how do i get roles",
        match: "contains",
        response: "Open #rules and hit the reaction to pick your ping roles. Self-assign roles live there.",
        reply: true,
      },
    });
    createAutomation(guild.id, {
      kind: "autoresponder",
      name: "FAQ: bot commands",
      enabled: guild.id === "1041728394857263104",
      config: {
        type: "autoresponder",
        trigger: "crab",
        match: "starts",
        response: "Try /mod with a member to ban, kick, timeout or warn. Everything is logged in #mod-log.",
        reply: true,
      },
    });
    createAutomation(guild.id, {
      kind: "logging",
      name: "Moderation mirror",
      enabled: true,
      config: {
        type: "logging",
        channelId: logChannel,
        events: ["member_join", "message_delete", "mod_action"],
      },
    });

    const random = seeded(Number(guild.id.slice(-6)));
    db.prepare("UPDATE automations SET trigger_count = ?, last_triggered_at = ? WHERE id IN (?, ?)").run(
      Math.floor(random() * 90) + 12,
      new Date(Date.now() - Math.floor(random() * 40) * 3600000).toISOString(),
      welcomeAutomation.id,
      autoroleAutomation.id,
    );

    // 30 days of activity ----------------------------------------------------
    const days = 30;
    for (let i = days - 1; i >= 0; i -= 1) {
      const date = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      const weight = 1 + Math.sin((days - i) / 4);
      db.prepare(
        `INSERT INTO activity_daily (guild_id, date, joins, leaves, cases, messages) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(guild_id, date) DO UPDATE SET
           joins = excluded.joins, leaves = excluded.leaves, cases = excluded.cases, messages = excluded.messages`,
      ).run(
        guild.id,
        date,
        Math.floor((random() * 18 + 4) * weight),
        Math.floor((random() * 9 + 1) * weight),
        Math.floor(random() * 4),
        Math.floor((random() * 2600 + 600) * weight),
      );
    }

    // Reaction role panel (demo data only - nothing is posted to Discord).
    if (guild.id === "1041728394857263104") {
      const roleByName = (name: string) => guild.roles.find((role) => role.name === name)?.id;
      createReactionPanel(
        guild.id,
        {
          channelId: channelByName("rules") ?? welcomeChannel ?? textChannels[0]!.id,
          title: "Pick your roles",
          description: "React below to give yourself the matching role. Remove the reaction to drop it again.",
          mode: "multiple",
          color: 0x45d6b1,
          requireRoleId: null,
          entries: [
            { emoji: "🎮", roleId: roleByName("Crab") ?? baseRoles[0]!, label: "Crab (announcements ping)" },
            { emoji: "🦀", roleId: roleByName("Member") ?? baseRoles[0]!, label: "Member" },
            { emoji: "🎨", roleId: roleByName("Helper") ?? baseRoles[0]!, label: "Showcase ping" },
          ],
        },
        { messageId: null },
      );
    }

    if (guild.id !== "1041728394857263104") continue;

    // Moderation cases -------------------------------------------------------
    for (const spec of DEMO_CASE_SEED) {
      const target = nameById.has(spec.target) ? spec.target : guild.members[Math.floor(random() * guild.members.length)]!.id;
      const moderator = nameById.has(spec.moderator) ? spec.moderator : DEMO_USER.id;
      const created = new Date(Date.now() - spec.daysAgo * 86400000);
      const expiresAt =
        spec.action === "timeout" && spec.duration ? new Date(created.getTime() + spec.duration * 1000).toISOString() : null;
      const status = expiresAt && new Date(expiresAt).getTime() < Date.now() ? "expired" : "active";
      db.prepare(
        `INSERT INTO mod_cases (guild_id, action, target_id, target_tag, target_avatar_url, moderator_id, moderator_tag,
          reason, duration_seconds, expires_at, status, created_at, source, applied, error)
         VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, 'panel', 1, NULL)`,
      ).run(
        guild.id,
        spec.action,
        target,
        nameById.get(target) ?? "unknown-member",
        moderator,
        nameById.get(moderator) ?? "moderator",
        spec.reason,
        spec.duration ?? null,
        expiresAt,
        status,
        created.toISOString(),
      );
    }

    // One revoked case so the UI can show that state -------------------------
    db.prepare(
      `INSERT INTO mod_cases (guild_id, action, target_id, target_tag, target_avatar_url, moderator_id, moderator_tag,
        reason, duration_seconds, expires_at, status, created_at, revoked_at, revoked_by, source, applied, error)
       VALUES (?, 'timeout', ?, ?, NULL, ?, ?, ?, 3600, NULL, 'revoked', ?, ?, ?, 'panel', 1, NULL)`,
    ).run(
      guild.id,
      "221038475621039114",
      "Pinch Mister",
      "221038475621039108",
      "Harbor Light",
      "Withdrawn after the member explained the context.",
      new Date(Date.now() - 9 * 86400000).toISOString(),
      new Date(Date.now() - 8.5 * 86400000).toISOString(),
      DEMO_USER.id,
    );

    // Audit trail ------------------------------------------------------------
    const auditScript = [
      { action: 'settings.update', detail: 'guild settings', target: () => 'mod log channel' },
      { action: 'settings.update', detail: 'guild settings', target: () => 'welcomer toggle' },
      { action: 'automation.update', detail: 'enabled', target: () => 'Welcome card' },
      { action: 'automation.update', detail: 'settings changed', target: () => 'FAQ: how do I get roles' },
      { action: 'moderation.warn', detail: 'via web panel', target: (name: string) => name },
      { action: 'moderation.timeout', detail: 'via web panel', target: (name: string) => name },
      { action: 'case.revoke', detail: 'revoked from panel', target: () => '#13 Pinch Mister' },
    ];
    for (let i = 0; i < 28; i += 1) {
      const created = new Date(Date.now() - Math.floor(random() * 22 * 86400000));
      const script = auditScript[Math.floor(random() * auditScript.length)]!;
      const member = guild.members[Math.floor(random() * guild.members.length)]!;
      db.prepare(
        "INSERT INTO audit_log (guild_id, actor_id, actor_tag, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).run(
        guild.id,
        DEMO_USER.id,
        DEMO_USER.username,
        script.action,
        script.target(member.displayName),
        script.detail,
        created.toISOString(),
      );
    }
  }

  db.prepare("INSERT OR REPLACE INTO demo_meta (key, value) VALUES ('seeded', ?)").run(nowIso());
  db.prepare("INSERT OR REPLACE INTO demo_meta (key, value) VALUES ('generated_at', ?)").run(nowIso());
  return true;
}

export function demoSeedInfo(): { generatedAt: string | null } {
  try {
    ensureDemoMetaTable();
    const row = db.prepare("SELECT value FROM demo_meta WHERE key = 'generated_at'").get() as { value: string } | undefined;
    return { generatedAt: row?.value ?? null };
  } catch {
    return { generatedAt: null };
  }
}

export function resetDemoData(): boolean {
  return seedDemoData(true);
}

export { DEMO_USER };
