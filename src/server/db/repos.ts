import type { Automation, AuditEntry, CaseStatus, GuildSettings, LogEvent, ModAction, ModCase, ModCaseStats, ReactionEntry, ReactionPanel, ReactionPanelInput, SettingsPatch } from "../../shared/types.js";
import type { AutomationConfig } from "../../shared/types.js";
import { db, nowIso, todayKey } from "./index.js";

/* ------------------------------------------------------------------ guilds */

export interface GuildRow {
  id: string;
  name: string;
  icon_url: string | null;
  owner_id: string | null;
  member_count: number;
  bot_present: number;
  joined_at: string | null;
  last_seen_at: string;
}

export function upsertGuild(input: {
  id: string;
  name: string;
  iconUrl: string | null;
  ownerId: string | null;
  memberCount: number;
  botPresent: boolean;
}): void {
  const existing = db.prepare("SELECT id FROM guilds WHERE id = ?").get(input.id) as { id: string } | undefined;
  if (existing) {
    db.prepare(
      `UPDATE guilds SET name = ?, icon_url = ?, owner_id = ?, member_count = ?, bot_present = ?, last_seen_at = ? WHERE id = ?`,
    ).run(input.name, input.iconUrl, input.ownerId, input.memberCount, input.botPresent ? 1 : 0, nowIso(), input.id);
    return;
  }
  db.prepare(
    `INSERT INTO guilds (id, name, icon_url, owner_id, member_count, bot_present, joined_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(input.id, input.name, input.iconUrl, input.ownerId, input.memberCount, input.botPresent ? 1 : 0, nowIso(), nowIso());
  ensureSettings(input.id);
}

export function getGuildRow(id: string): GuildRow | undefined {
  return db.prepare("SELECT * FROM guilds WHERE id = ?").get(id) as GuildRow | undefined;
}

/* ---------------------------------------------------------------- settings */

interface SettingsRow {
  guild_id: string;
  locale: string;
  timezone: string;
  mod_log_enabled: number;
  mod_log_channel_id: string | null;
  dm_on_action: number;
  welcome_enabled: number;
  welcome_channel_id: string | null;
  welcome_message: string;
  welcome_dm: number;
  autorole_enabled: number;
  autorole_role_ids: string;
  logging_enabled: number;
  logging_channel_id: string | null;
  logging_events: string;
  require_reason: number;
  escalation_window_hours: number;
  updated_at: string;
  updated_by: string | null;
}

const DEFAULT_SETTINGS: Omit<GuildSettings, "guildId" | "updatedAt" | "updatedBy"> = {
  locale: "en",
  timezone: "UTC",
  modLogChannelId: null,
  modLogEnabled: true,
  dmOnAction: true,
  welcomeEnabled: true,
  welcomeChannelId: null,
  welcomeMessage: "Welcome to {server}, {user}! Pull up a chair.",
  welcomeDm: false,
  autoroleEnabled: true,
  autoroleRoleIds: [],
  loggingEnabled: true,
  loggingChannelId: null,
  loggingEvents: ["member_join", "member_leave", "mod_action"],
  requireReason: true,
  escalationWindowHours: 24,
};

function safeJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapSettings(row: SettingsRow): GuildSettings {
  return {
    guildId: row.guild_id,
    locale: row.locale,
    timezone: row.timezone,
    modLogChannelId: row.mod_log_channel_id,
    modLogEnabled: Boolean(row.mod_log_enabled),
    dmOnAction: Boolean(row.dm_on_action),
    welcomeEnabled: Boolean(row.welcome_enabled),
    welcomeChannelId: row.welcome_channel_id,
    welcomeMessage: row.welcome_message,
    welcomeDm: Boolean(row.welcome_dm),
    autoroleEnabled: Boolean(row.autorole_enabled),
    autoroleRoleIds: safeJson<string[]>(row.autorole_role_ids, []),
    loggingEnabled: Boolean(row.logging_enabled),
    loggingChannelId: row.logging_channel_id,
    loggingEvents: safeJson<LogEvent[]>(row.logging_events, ["member_join", "member_leave", "mod_action"]),
    requireReason: Boolean(row.require_reason),
    escalationWindowHours: row.escalation_window_hours,
    updatedAt: row.updated_at,
    updatedBy: row.updated_by,
  };
}

export function ensureSettings(guildId: string): void {
  const exists = db.prepare("SELECT guild_id FROM guild_settings WHERE guild_id = ?").get(guildId);
  if (exists) return;
  db.prepare(
    `INSERT INTO guild_settings (guild_id, locale, timezone, mod_log_enabled, mod_log_channel_id, dm_on_action,
      welcome_enabled, welcome_channel_id, welcome_message, welcome_dm, autorole_enabled, autorole_role_ids,
      logging_enabled, logging_channel_id, logging_events, require_reason, escalation_window_hours, updated_at, updated_by)
     VALUES (?, ?, ?, 1, NULL, 1, 1, NULL, ?, 0, 1, '[]', 1, NULL, '["member_join","member_leave","mod_action"]', 1, 24, ?, NULL)`,
  ).run(
    guildId,
    DEFAULT_SETTINGS.locale,
    DEFAULT_SETTINGS.timezone,
    DEFAULT_SETTINGS.welcomeMessage,
    nowIso(),
  );
}

export function getSettings(guildId: string): GuildSettings {
  ensureSettings(guildId);
  const row = db.prepare("SELECT * FROM guild_settings WHERE guild_id = ?").get(guildId) as unknown as SettingsRow;
  return mapSettings(row);
}

const SETTINGS_COLUMNS: Record<keyof SettingsPatch, { column: string; kind: "bool" | "json" | "raw" }> = {
  locale: { column: "locale", kind: "raw" },
  timezone: { column: "timezone", kind: "raw" },
  modLogEnabled: { column: "mod_log_enabled", kind: "bool" },
  modLogChannelId: { column: "mod_log_channel_id", kind: "raw" },
  dmOnAction: { column: "dm_on_action", kind: "bool" },
  welcomeEnabled: { column: "welcome_enabled", kind: "bool" },
  welcomeChannelId: { column: "welcome_channel_id", kind: "raw" },
  welcomeMessage: { column: "welcome_message", kind: "raw" },
  welcomeDm: { column: "welcome_dm", kind: "bool" },
  autoroleEnabled: { column: "autorole_enabled", kind: "bool" },
  autoroleRoleIds: { column: "autorole_role_ids", kind: "json" },
  loggingEnabled: { column: "logging_enabled", kind: "bool" },
  loggingChannelId: { column: "logging_channel_id", kind: "raw" },
  loggingEvents: { column: "logging_events", kind: "json" },
  requireReason: { column: "require_reason", kind: "bool" },
  escalationWindowHours: { column: "escalation_window_hours", kind: "raw" },
};

export function updateSettings(guildId: string, patch: SettingsPatch, actorId: string | null): GuildSettings {
  ensureSettings(guildId);
  const assignments: string[] = [];
  const values: (string | number | null)[] = [];
  for (const [key, value] of Object.entries(patch)) {
    const meta = SETTINGS_COLUMNS[key as keyof SettingsPatch];
    if (!meta || value === undefined) continue;
    assignments.push(`${meta.column} = ?`);
    if (meta.kind === "bool") values.push(value ? 1 : 0);
    else if (meta.kind === "json") values.push(JSON.stringify(value));
    else values.push(value as string | number | null);
  }
  if (assignments.length > 0) {
    db.prepare(`UPDATE guild_settings SET ${assignments.join(", ")}, updated_at = ?, updated_by = ? WHERE guild_id = ?`).run(
      ...values,
      nowIso(),
      actorId,
      guildId,
    );
  }
  return getSettings(guildId);
}

/* ------------------------------------------------------------------- cases */

interface CaseRow {
  id: number;
  guild_id: string;
  action: ModAction;
  target_id: string;
  target_tag: string;
  target_avatar_url: string | null;
  moderator_id: string;
  moderator_tag: string;
  reason: string;
  duration_seconds: number | null;
  expires_at: string | null;
  status: CaseStatus;
  created_at: string;
  revoked_at: string | null;
  revoked_by: string | null;
  source: "panel" | "discord";
  applied: number;
  error: string | null;
}

function mapCase(row: CaseRow): ModCase {
  return {
    id: row.id,
    guildId: row.guild_id,
    action: row.action,
    targetId: row.target_id,
    targetTag: row.target_tag,
    targetAvatarUrl: row.target_avatar_url,
    moderatorId: row.moderator_id,
    moderatorTag: row.moderator_tag,
    reason: row.reason,
    durationSeconds: row.duration_seconds,
    expiresAt: row.expires_at,
    status: row.status,
    createdAt: row.created_at,
    revokedAt: row.revoked_at,
    revokedBy: row.revoked_by,
    source: row.source,
    applied: Boolean(row.applied),
    error: row.error,
  };
}

export function createCase(input: {
  guildId: string;
  action: ModAction;
  targetId: string;
  targetTag: string;
  targetAvatarUrl: string | null;
  moderatorId: string;
  moderatorTag: string;
  reason: string;
  durationSeconds: number | null;
  source: "panel" | "discord";
  applied: boolean;
  error: string | null;
}): ModCase {
  const now = new Date();
  const expiresAt =
    input.action === "timeout" && input.durationSeconds
      ? new Date(now.getTime() + input.durationSeconds * 1000).toISOString()
      : null;
  const result = db
    .prepare(
      `INSERT INTO mod_cases (guild_id, action, target_id, target_tag, target_avatar_url, moderator_id, moderator_tag,
        reason, duration_seconds, expires_at, status, created_at, source, applied, error)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.guildId,
      input.action,
      input.targetId,
      input.targetTag,
      input.targetAvatarUrl,
      input.moderatorId,
      input.moderatorTag,
      input.reason,
      input.durationSeconds,
      expiresAt,
      input.action === "timeout" ? "active" : "active",
      now.toISOString(),
      input.source,
      input.applied ? 1 : 0,
      input.error,
    );
  const id = Number(result.lastInsertRowid);
  return getCase(input.guildId, id)!;
}

export function getCase(guildId: string, id: number): ModCase | null {
  const row = db.prepare("SELECT * FROM mod_cases WHERE guild_id = ? AND id = ?").get(guildId, id) as CaseRow | undefined;
  return row ? mapCase(row) : null;
}

export function listCases(
  guildId: string,
  filters: { action: ModAction | "all"; status: CaseStatus | "all"; search: string; userId?: string },
  page: number,
  pageSize: number,
): { items: ModCase[]; total: number } {
  refreshExpiredCases(guildId);
  const where: string[] = ["guild_id = ?"];
  const params: (string | number)[] = [guildId];
  if (filters.action !== "all") {
    where.push("action = ?");
    params.push(filters.action);
  }
  if (filters.status !== "all") {
    where.push("status = ?");
    params.push(filters.status);
  }
  if (filters.userId) {
    where.push("target_id = ?");
    params.push(filters.userId);
  }
  if (filters.search) {
    where.push("(target_tag LIKE ? OR moderator_tag LIKE ? OR reason LIKE ? OR CAST(id AS TEXT) = ?)");
    const like = `%${filters.search}%`;
    params.push(like, like, like, filters.search);
  }
  const clause = where.join(" AND ");
  const total = Number(
    (db.prepare(`SELECT COUNT(*) AS count FROM mod_cases WHERE ${clause}`).get(...params) as { count: number }).count,
  );
  const rows = db
    .prepare(`SELECT * FROM mod_cases WHERE ${clause} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
    .all(...params, pageSize, (page - 1) * pageSize) as unknown as CaseRow[];
  return { items: rows.map(mapCase), total };
}

export function setCaseStatus(guildId: string, id: number, status: CaseStatus, revokedBy: string | null): void {
  db.prepare("UPDATE mod_cases SET status = ?, revoked_at = ?, revoked_by = ? WHERE guild_id = ? AND id = ?").run(
    status,
    nowIso(),
    revokedBy,
    guildId,
    id,
  );
}

export function refreshExpiredCases(guildId: string): number {
  const now = nowIso();
  const result = db
    .prepare(
      `UPDATE mod_cases SET status = 'expired'
       WHERE guild_id = ? AND status = 'active' AND action IN ('timeout','ban')
         AND expires_at IS NOT NULL AND expires_at <= ?`,
    )
    .run(guildId, now);
  return Number(result.changes);
}

export function caseStats(guildId: string): ModCaseStats {
  refreshExpiredCases(guildId);
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const row = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS last24h,
         SUM(CASE WHEN action = 'timeout' AND status = 'active' THEN 1 ELSE 0 END) AS active_timeouts,
         SUM(CASE WHEN action = 'warn' THEN 1 ELSE 0 END) AS warns,
         SUM(CASE WHEN action = 'ban' THEN 1 ELSE 0 END) AS bans,
         SUM(CASE WHEN action = 'kick' THEN 1 ELSE 0 END) AS kicks
       FROM mod_cases WHERE guild_id = ?`,
    )
    .get(dayAgo, guildId) as Record<string, number | null>;
  return {
    total: Number(row.total ?? 0),
    last24h: Number(row.last24h ?? 0),
    activeTimeouts: Number(row.active_timeouts ?? 0),
    warns: Number(row.warns ?? 0),
    bans: Number(row.bans ?? 0),
    kicks: Number(row.kicks ?? 0),
  };
}

export function memberCaseSummary(guildId: string): Map<string, { count: number; warns: number; lastAt: string | null }> {
  const rows = db
    .prepare(
      `SELECT target_id, COUNT(*) AS count,
              SUM(CASE WHEN action = 'warn' THEN 1 ELSE 0 END) AS warns,
              MAX(created_at) AS last_at
       FROM mod_cases WHERE guild_id = ? GROUP BY target_id`,
    )
    .all(guildId) as unknown as { target_id: string; count: number; warns: number; last_at: string | null }[];
  const map = new Map<string, { count: number; warns: number; lastAt: string | null }>();
  for (const row of rows) {
    map.set(row.target_id, { count: Number(row.count), warns: Number(row.warns), lastAt: row.last_at });
  }
  return map;
}

export function activeTimeoutCase(guildId: string, userId: string): ModCase | null {
  const row = db
    .prepare(
      "SELECT * FROM mod_cases WHERE guild_id = ? AND target_id = ? AND action = 'timeout' AND status = 'active' ORDER BY id DESC LIMIT 1",
    )
    .get(guildId, userId) as CaseRow | undefined;
  return row ? mapCase(row) : null;
}

export function actionBreakdown(guildId: string): { action: ModAction; count: number }[] {
  const rows = db
    .prepare("SELECT action, COUNT(*) AS count FROM mod_cases WHERE guild_id = ? GROUP BY action ORDER BY count DESC")
    .all(guildId) as unknown as { action: ModAction; count: number }[];
  return rows.map((row) => ({ action: row.action, count: Number(row.count) }));
}

export function topTargets(guildId: string, limit = 5): { id: string; tag: string; count: number }[] {
  const rows = db
    .prepare(
      `SELECT target_id AS id, MAX(target_tag) AS tag, COUNT(*) AS count
       FROM mod_cases WHERE guild_id = ? GROUP BY target_id ORDER BY count DESC, id DESC LIMIT ?`,
    )
    .all(guildId, limit) as unknown as { id: string; tag: string; count: number }[];
  return rows.map((row) => ({ id: row.id, tag: row.tag, count: Number(row.count) }));
}

export function recentCases(guildId: string, limit = 6): ModCase[] {
  const rows = db
    .prepare("SELECT * FROM mod_cases WHERE guild_id = ? ORDER BY created_at DESC, id DESC LIMIT ?")
    .all(guildId, limit) as unknown as CaseRow[];
  return rows.map(mapCase);
}

/* ------------------------------------------------------------- automations */

interface AutomationRow {
  id: number;
  guild_id: string;
  kind: Automation["kind"];
  name: string;
  enabled: number;
  config: string;
  trigger_count: number;
  last_triggered_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapAutomation(row: AutomationRow): Automation {
  return {
    id: row.id,
    guildId: row.guild_id,
    kind: row.kind,
    name: row.name,
    enabled: Boolean(row.enabled),
    config: safeJson<AutomationConfig>(row.config, { type: "welcome", channelId: null, message: "", dm: false, embed: false }),
    triggerCount: row.trigger_count,
    lastTriggeredAt: row.last_triggered_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listAutomations(guildId: string): Automation[] {
  const rows = db
    .prepare("SELECT * FROM automations WHERE guild_id = ? ORDER BY kind, id")
    .all(guildId) as unknown as AutomationRow[];
  return rows.map(mapAutomation);
}

export function getAutomation(guildId: string, id: number): Automation | null {
  const row = db.prepare("SELECT * FROM automations WHERE guild_id = ? AND id = ?").get(guildId, id) as
    | AutomationRow
    | undefined;
  return row ? mapAutomation(row) : null;
}

export function createAutomation(guildId: string, input: { kind: Automation["kind"]; name: string; enabled: boolean; config: AutomationConfig }): Automation {
  const now = nowIso();
  const result = db
    .prepare(
      `INSERT INTO automations (guild_id, kind, name, enabled, config, trigger_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
    )
    .run(guildId, input.kind, input.name, input.enabled ? 1 : 0, JSON.stringify(input.config), now, now);
  return getAutomation(guildId, Number(result.lastInsertRowid))!;
}

export function updateAutomation(
  guildId: string,
  id: number,
  patch: { name?: string; enabled?: boolean; config?: AutomationConfig },
): Automation | null {
  const existing = getAutomation(guildId, id);
  if (!existing) return null;
  db.prepare("UPDATE automations SET name = ?, enabled = ?, config = ?, updated_at = ? WHERE guild_id = ? AND id = ?").run(
    patch.name ?? existing.name,
    (patch.enabled ?? existing.enabled) ? 1 : 0,
    JSON.stringify(patch.config ?? existing.config),
    nowIso(),
    guildId,
    id,
  );
  return getAutomation(guildId, id);
}

export function deleteAutomation(guildId: string, id: number): boolean {
  const result = db.prepare("DELETE FROM automations WHERE guild_id = ? AND id = ?").run(guildId, id);
  return Number(result.changes) > 0;
}

export function markAutomationTriggered(id: number): void {
  db.prepare("UPDATE automations SET trigger_count = trigger_count + 1, last_triggered_at = ? WHERE id = ?").run(nowIso(), id);
}

export function enabledAutomations(guildId: string, kind: Automation["kind"]): Automation[] {
  const rows = db
    .prepare("SELECT * FROM automations WHERE guild_id = ? AND kind = ? AND enabled = 1")
    .all(guildId, kind) as unknown as AutomationRow[];
  return rows.map(mapAutomation);
}

/* ------------------------------------------------------------------- audit */

interface AuditRow {
  id: number;
  guild_id: string;
  actor_id: string;
  actor_tag: string;
  action: string;
  target: string | null;
  detail: string | null;
  created_at: string;
}

function mapAudit(row: AuditRow): AuditEntry {
  return {
    id: row.id,
    guildId: row.guild_id,
    actorId: row.actor_id,
    actorTag: row.actor_tag,
    action: row.action,
    target: row.target,
    detail: row.detail,
    createdAt: row.created_at,
  };
}

export function writeAudit(input: {
  guildId: string;
  actorId: string;
  actorTag: string;
  action: string;
  target?: string | null;
  detail?: string | null;
}): void {
  db.prepare(
    `INSERT INTO audit_log (guild_id, actor_id, actor_tag, action, target, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(input.guildId, input.actorId, input.actorTag, input.action, input.target ?? null, input.detail ?? null, nowIso());
}

export function listAudit(guildId: string, search: string, page: number, pageSize: number): { items: AuditEntry[]; total: number } {
  const where = search ? "guild_id = ? AND (actor_tag LIKE ? OR action LIKE ? OR target LIKE ? OR detail LIKE ?)" : "guild_id = ?";
  const params: (string | number)[] = search ? [guildId, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`] : [guildId];
  const total = Number((db.prepare(`SELECT COUNT(*) AS count FROM audit_log WHERE ${where}`).get(...params) as { count: number }).count);
  const rows = db
    .prepare(`SELECT * FROM audit_log WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
    .all(...params, pageSize, (page - 1) * pageSize) as unknown as AuditRow[];
  return { items: rows.map(mapAudit), total };
}

export function recentAudit(guildId: string, limit = 8): AuditEntry[] {
  const rows = db
    .prepare("SELECT * FROM audit_log WHERE guild_id = ? ORDER BY created_at DESC, id DESC LIMIT ?")
    .all(guildId, limit) as unknown as AuditRow[];
  return rows.map(mapAudit);
}

/* ---------------------------------------------------------------- activity */

export interface ActivityRow {
  date: string;
  joins: number;
  leaves: number;
  cases: number;
  messages: number;
}

export function activitySeries(guildId: string, days: number): ActivityRow[] {
  const rows = db
    .prepare("SELECT * FROM activity_daily WHERE guild_id = ? AND date >= ? ORDER BY date")
    .all(guildId, new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10)) as unknown as ActivityRow[];
  const byDate = new Map(rows.map((row) => [row.date, row]));
  const series: ActivityRow[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    const row = byDate.get(date);
    series.push({
      date,
      joins: Number(row?.joins ?? 0),
      leaves: Number(row?.leaves ?? 0),
      cases: Number(row?.cases ?? 0),
      messages: Number(row?.messages ?? 0),
    });
  }
  return series;
}

export function guildCounts(guildId: string): { joins7d: number; messages24h: number } {
  const sevenDaysAgo = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
  const joins = Number(
    (db.prepare("SELECT COALESCE(SUM(joins),0) AS total FROM activity_daily WHERE guild_id = ? AND date >= ?").get(guildId, sevenDaysAgo) as { total: number }).total ?? 0,
  );
  const messages = Number(
    (db.prepare("SELECT COALESCE(messages,0) AS total FROM activity_daily WHERE guild_id = ? AND date = ?").get(guildId, todayKey()) as { total: number } | undefined)?.total ?? 0,
  );
  return { joins7d: joins, messages24h: messages };
}

export function automationCounts(guildId: string): { active: number; total: number } {
  const row = db
    .prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END) AS active FROM automations WHERE guild_id = ?")
    .get(guildId) as { total: number | null; active: number | null };
  return { active: Number(row.active ?? 0), total: Number(row.total ?? 0) };
}


/* --------------------------------------------------------- reaction roles */

interface PanelRow {
  id: number;
  guild_id: string;
  channel_id: string;
  message_id: string | null;
  title: string;
  description: string;
  mode: "single" | "multiple";
  color: number;
  require_role_id: string | null;
  enabled: number;
  created_at: string;
  updated_at: string;
  posted_at: string | null;
}

interface EntryRow {
  id: number;
  panel_id: number;
  emoji: string;
  role_id: string;
  label: string;
  position: number;
}

function mapEntry(row: EntryRow): ReactionEntry {
  return {
    id: row.id,
    panelId: row.panel_id,
    emoji: row.emoji,
    roleId: row.role_id,
    label: row.label,
    position: row.position,
  };
}

function mapPanel(row: PanelRow, entries: EntryRow[]): ReactionPanel {
  return {
    id: row.id,
    guildId: row.guild_id,
    channelId: row.channel_id,
    messageId: row.message_id,
    title: row.title,
    description: row.description,
    mode: row.mode,
    color: row.color,
    requireRoleId: row.require_role_id,
    enabled: Boolean(row.enabled),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    postedAt: row.posted_at,
    entries: entries.filter((entry) => entry.panel_id === row.id).map(mapEntry),
  };
}

export function listReactionPanels(guildId: string): ReactionPanel[] {
  const panels = db
    .prepare("SELECT * FROM reaction_panels WHERE guild_id = ? ORDER BY id DESC")
    .all(guildId) as unknown as PanelRow[];
  const entries = db
    .prepare(
      `SELECT * FROM reaction_entries WHERE panel_id IN (SELECT id FROM reaction_panels WHERE guild_id = ?) ORDER BY position, id`,
    )
    .all(guildId) as unknown as EntryRow[];
  return panels.map((panel) => mapPanel(panel, entries));
}

export function getReactionPanel(guildId: string, id: number): ReactionPanel | null {
  const panel = db.prepare("SELECT * FROM reaction_panels WHERE guild_id = ? AND id = ?").get(guildId, id) as
    | PanelRow
    | undefined;
  if (!panel) return null;
  const entries = db
    .prepare("SELECT * FROM reaction_entries WHERE panel_id = ? ORDER BY position, id")
    .all(id) as unknown as EntryRow[];
  return mapPanel(panel, entries);
}

export function getReactionPanelByMessage(messageId: string): ReactionPanel | null {
  const panel = db.prepare("SELECT * FROM reaction_panels WHERE message_id = ?").get(messageId) as PanelRow | undefined;
  if (!panel) return null;
  const entries = db
    .prepare("SELECT * FROM reaction_entries WHERE panel_id = ? ORDER BY position, id")
    .all(panel.id) as unknown as EntryRow[];
  return mapPanel(panel, entries);
}

export function createReactionPanel(guildId: string, input: ReactionPanelInput, posted: { messageId: string | null }): ReactionPanel {
  const now = nowIso();
  const result = db.prepare(
    `INSERT INTO reaction_panels (guild_id, channel_id, message_id, title, description, mode, color, require_role_id, enabled, created_at, updated_at, posted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    guildId,
    input.channelId,
    posted.messageId,
    input.title,
    input.description,
    input.mode,
    input.color,
    input.requireRoleId,
    1,
    now,
    now,
    posted.messageId ? now : null,
  );
  const panelId = Number(result.lastInsertRowid);
  replaceEntries(panelId, input.entries);
  return getReactionPanel(guildId, panelId)!;
}

export function updateReactionPanel(guildId: string, id: number, input: ReactionPanelInput, posted: { messageId: string | null } | null): ReactionPanel | null {
  const existing = getReactionPanel(guildId, id);
  if (!existing) return null;
  db.prepare(
    `UPDATE reaction_panels SET channel_id = ?, title = ?, description = ?, mode = ?, color = ?, require_role_id = ?,
       updated_at = ?, message_id = ?, posted_at = ? WHERE guild_id = ? AND id = ?`,
  ).run(
    input.channelId,
    input.title,
    input.description,
    input.mode,
    input.color,
    input.requireRoleId,
    nowIso(),
    posted ? posted.messageId : existing.messageId,
    posted && posted.messageId ? nowIso() : existing.postedAt,
    guildId,
    id,
  );
  replaceEntries(id, input.entries);
  return getReactionPanel(guildId, id);
}

export function setReactionPanelMessage(guildId: string, id: number, messageId: string | null): void {
  db.prepare("UPDATE reaction_panels SET message_id = ?, posted_at = ?, updated_at = ? WHERE guild_id = ? AND id = ?").run(
    messageId,
    messageId ? nowIso() : null,
    nowIso(),
    guildId,
    id,
  );
}

export function setReactionPanelEnabled(guildId: string, id: number, enabled: boolean): void {
  db.prepare("UPDATE reaction_panels SET enabled = ?, updated_at = ? WHERE guild_id = ? AND id = ?").run(
    enabled ? 1 : 0,
    nowIso(),
    guildId,
    id,
  );
}

export function deleteReactionPanel(guildId: string, id: number): boolean {
  const result = db.prepare("DELETE FROM reaction_panels WHERE guild_id = ? AND id = ?").run(guildId, id);
  if (Number(result.changes) === 0) return false;
  db.prepare("DELETE FROM reaction_entries WHERE panel_id = ?").run(id);
  return true;
}

function replaceEntries(panelId: number, entries: { emoji: string; roleId: string; label: string }[]): void {
  db.prepare("DELETE FROM reaction_entries WHERE panel_id = ?").run(panelId);
  const insert = db.prepare("INSERT INTO reaction_entries (panel_id, emoji, role_id, label, position) VALUES (?, ?, ?, ?, ?)");
  entries.forEach((entry, index) => insert.run(panelId, entry.emoji, entry.roleId, entry.label, index));
}

export function findEntryByEmoji(panelId: number, emoji: string): ReactionEntry | null {
  const row = db
    .prepare("SELECT * FROM reaction_entries WHERE panel_id = ? AND emoji = ?")
    .get(panelId, emoji) as EntryRow | undefined;
  return row ? mapEntry(row) : null;
}

export function reactionPanelCount(guildId: string): { total: number; active: number } {
  const row = db
    .prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END) AS active FROM reaction_panels WHERE guild_id = ?")
    .get(guildId) as { total: number | null; active: number | null };
  return { total: Number(row.total ?? 0), active: Number(row.active ?? 0) };
}
