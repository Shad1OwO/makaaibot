import type { AutomationKind, CaseStatus, LogEvent, ModAction } from "./constants.js";

export type { AutomationKind, CaseStatus, ChannelKind, LogEvent, ModAction } from "./constants.js";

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
  /** Only present on text-like channels. */
  topic?: string | null;
  nsfw?: boolean;
  slowmodeSeconds?: number;
  /** Only present on voice channels. */
  userLimit?: number;
}

export interface GuildRole {
  id: string;
  name: string;
  color: number;
  position: number;
  managed: boolean;
  assignable: boolean;
  /** Decimal bitfield of the role's permissions. */
  permissions: string;
  hoist: boolean;
  mentionable: boolean;
  /** True for the implicit @everyone role (its id equals the guild id). */
  everyone?: boolean;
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
  /** Which /summarize engine is active and where it points. */
  summarizer?: {
    engine: "ai" | "local";
    /** Which wire format answers: an OpenAI-compatible endpoint or Google Gemini. */
    provider: "openai" | "gemini";
    model: string | null;
    baseUrl: string | null;
    maxMessages: number;
    /** Tokens reserved for hidden reasoning. */
    thinkingBudget: number;
    /** Tokens reserved for the visible answer. */
    answerTokens: number;
    /** reasoning_effort hint sent to the provider, when configured. */
    reasoningEffort: string | null;
    /** Seconds one provider request may run before it is aborted. */
    requestTimeoutSeconds: number;
    /** Which source supplied the values: env, settings.json or defaults. */
    source: "env" | "settings.json" | "defaults";
  };
  /** Whether /draw readings get an AI interpretation, and in which language. */
  tarot?: {
    interpretation: "ai" | "local";
    provider: "openai" | "gemini";
    model: string | null;
    language: "th" | "en";
    /** Whether cards may come back reversed, and how often. */
    reversedEnabled: boolean;
    reversedRate: number;
    /** Whether OURTAROT_API_KEY is set. */
    configured: boolean;
  };
}

export interface OverviewStats {
  memberCount: number;
  onlineCount: number | null;
  botCount: number;
  caseStats: ModCaseStats;
  automationsActive: number;
  automationsTotal: number;
  /** Total reaction role panels configured in this server. */
  reactionPanels: number;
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
  /** True for shared-password / trust-mode logins that never touched Discord. */
  local?: boolean;
  mode?: "discord" | "password" | "trust" | "demo";
}

export type AuthMode = "discord" | "password" | "trust" | "demo";

export interface SessionResponse {
  user: SessionUser | null;
  demoMode: boolean;
  oauthConfigured: boolean;
  inviteUrl: string | null;
  appName: string;
  version: string;
  authMode: AuthMode;
  /** Password login is available. */
  passwordEnabled: boolean;
  /** No sign-in needed (loopback trust mode). */
  trustMode: boolean;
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

export type ReactionMode = "single" | "multiple";

export interface ReactionEntry {
  id: number;
  panelId: number;
  /** Unicode emoji or a custom emoji in the form name:id. */
  emoji: string;
  roleId: string;
  label: string;
  position: number;
}

export interface ReactionPanel {
  id: number;
  guildId: string;
  channelId: string;
  messageId: string | null;
  title: string;
  description: string;
  mode: ReactionMode;
  color: number;
  requireRoleId: string | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  postedAt: string | null;
  entries: ReactionEntry[];
}

export interface ReactionPanelInput {
  channelId: string;
  title: string;
  description: string;
  mode: ReactionMode;
  color: number;
  requireRoleId: string | null;
  entries: { emoji: string; roleId: string; label: string }[];
}

export interface StructureCapabilities {
  /** Panel is demo mode: mutations are simulated against sample data. */
  demo: boolean;
  manageChannels: boolean;
  manageRoles: boolean;
  /** Bot role position; roles at or above it cannot be edited. */
  botRolePosition: number | null;
  /** Reasons the builder is unavailable, if any. */
  blocked: string[];
}

export interface ServerStructure {
  channels: GuildChannel[];
  roles: GuildRole[];
  capabilities: StructureCapabilities;
}

export interface ChannelCreateInput {
  name: string;
  kind: import("./constants.js").ChannelKind;
  parentId: string | null;
  topic?: string;
  nsfw?: boolean;
  slowmodeSeconds?: number;
  userLimit?: number;
}

export interface ChannelPatchInput {
  name?: string;
  topic?: string | null;
  nsfw?: boolean;
  slowmodeSeconds?: number;
  userLimit?: number;
  parentId?: string | null;
}

export interface RoleCreateInput {
  name: string;
  color: number;
  hoist: boolean;
  mentionable: boolean;
  permissions: string;
}

export interface RolePatchInput {
  name?: string;
  color?: number;
  hoist?: boolean;
  mentionable?: boolean;
  permissions?: string;
}
