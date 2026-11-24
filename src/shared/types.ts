import type { AutomationKind, CaseStatus, LogEvent, ModAction } from "./constants.js";

export type { AutomationKind, CaseStatus, LogEvent, ModAction } from "./constants.js";

export interface GuildSummary {
  id: string;
  name: string;
  iconUrl: string | null;
  memberCount: number;
  owner: boolean;
  botPresent: boolean;
  manageable: boolean;
  configuredAt: string | null;
  /** True when this guild is read-only because the signed-in user lacks Manage Server. */
  readOnly: boolean;
}

export interface GuildChannel {
  id: string;
  name: string;
  type: "text" | "voice" | "category" | "announcement" | "forum" | "stage" | "other";
  parentId: string | null;
  position: number;
}

export interface GuildRole {
  id: string;
  name: string;
  color: number;
  position: number;
  managed: boolean;
  assignable: boolean;
}

export interface DiscordMember {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  joinedAt: string | null;
  createdAt: string;
  roles: string[];
  bot: boolean;
  timedOutUntil: string | null;
}

export interface GuildSettings {
  guildId: string;
  locale: string;
  timezone: string;
  modLogChannelId: string | null;
  modLogEnabled: boolean;
  dmOnAction: boolean;
  welcomeEnabled: boolean;
  welcomeChannelId: string | null;
  welcomeMessage: string;
  welcomeDm: boolean;
  autoroleEnabled: boolean;
  autoroleRoleIds: string[];
  loggingEnabled: boolean;
  loggingChannelId: string | null;
  loggingEvents: LogEvent[];
  requireReason: boolean;
  escalationWindowHours: number;
  updatedAt: string;
  updatedBy: string | null;
}

export interface SettingsPatch {
  locale?: string;
  timezone?: string;
  modLogEnabled?: boolean;
  modLogChannelId?: string | null;
  dmOnAction?: boolean;
  welcomeEnabled?: boolean;
  welcomeChannelId?: string | null;
  welcomeMessage?: string;
  welcomeDm?: boolean;
  autoroleEnabled?: boolean;
  autoroleRoleIds?: string[];
  loggingEnabled?: boolean;
  loggingChannelId?: string | null;
  loggingEvents?: LogEvent[];
  requireReason?: boolean;
  escalationWindowHours?: number;
}

export interface ModCase {
  id: number;
  guildId: string;
  action: ModAction;
  targetId: string;
  targetTag: string;
  targetAvatarUrl: string | null;
  moderatorId: string;
  moderatorTag: string;
  reason: string;
  durationSeconds: number | null;
  expiresAt: string | null;
  status: CaseStatus;
  createdAt: string;
  revokedAt: string | null;
  revokedBy: string | null;
  source: "panel" | "discord";
  /** False when the Discord API call failed (record still kept for the audit trail). */
  applied: boolean;
  error: string | null;
}

export interface ModCaseStats {
  total: number;
  last24h: number;
  activeTimeouts: number;
  warns: number;
  bans: number;
  kicks: number;
}

export interface MemberRisk {
  member: DiscordMember;
  caseCount: number;
  warnCount: number;
  lastCaseAt: string | null;
  risk: "clean" | "watch" | "high";
}

export interface Automation {
  id: number;
  guildId: string;
  kind: AutomationKind;
  name: string;
  enabled: boolean;
  config: AutomationConfig;
  triggerCount: number;
  lastTriggeredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AutomationConfig =
  | { type: "welcome"; channelId: string | null; message: string; dm: boolean; embed: boolean }
  | { type: "autorole"; roleIds: string[]; delaySeconds: number }
  | { type: "autoresponder"; trigger: string; match: "contains" | "exact" | "starts"; response: string; reply: boolean }
  | { type: "logging"; channelId: string | null; events: LogEvent[] };

export interface AuditEntry {
  id: number;
  guildId: string;
  actorId: string;
  actorTag: string;
  action: string;
  target: string | null;
  detail: string | null;
  createdAt: string;
}

export interface BotStatus {
  connected: boolean;
  demoMode: boolean;
  tag: string | null;
  avatarUrl: string | null;
  applicationId: string | null;
  guildCount: number;
  uptimeSeconds: number;
  latencyMs: number | null;
  startedAt: string | null;
  lastError: string | null;
  commands: { name: string; description: string }[];
  version: string;
}

export interface OverviewStats {
  memberCount: number;
  onlineCount: number | null;
  botCount: number;
  caseStats: ModCaseStats;
  automationsActive: number;
  automationsTotal: number;
  newMembers7d: number;
  messageCount24h: number;
  activity: ActivityPoint[];
  actionBreakdown: { action: ModAction; count: number }[];
  recentCases: ModCase[];
  recentAudit: AuditEntry[];
  topMembers: { id: string; tag: string; count: number }[];
}

export interface ActivityPoint {
  date: string;
  joins: number;
  leaves: number;
  cases: number;
  messages: number;
}

export interface SessionUser {
  id: string;
  username: string;
  globalName: string | null;
  discriminator: string;
  avatarUrl: string | null;
  demo: boolean;
}

export interface SessionResponse {
  user: SessionUser | null;
  demoMode: boolean;
  oauthConfigured: boolean;
  inviteUrl: string | null;
  appName: string;
  version: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ApiError {
  error: { code: string; message: string; details?: unknown };
}

export interface TemplateVars {
  user: string;
  server: string;
  memberCount: string;
}
