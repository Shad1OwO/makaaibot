export const APP_NAME = "CrabLouge";
export const APP_TAGLINE = "Discord server control, without the tab hunt.";

export const MOD_ACTIONS = ["ban", "kick", "timeout", "warn", "unban", "untimeout"] as const;
export type ModAction = (typeof MOD_ACTIONS)[number];

export const CASE_STATUSES = ["active", "expired", "revoked"] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export const AUTOMATION_KINDS = ["welcome", "autorole", "autoresponder", "logging"] as const;
export type AutomationKind = (typeof AUTOMATION_KINDS)[number];

export const LOG_EVENTS = [
  "member_join",
  "member_leave",
  "message_delete",
  "message_edit",
  "mod_action",
] as const;
export type LogEvent = (typeof LOG_EVENTS)[number];

export const AUTOMATION_KIND_META: Record<
  AutomationKind,
  { label: string; blurb: string; icon: string; accent: string }
> = {
  welcome: {
    label: "Welcomer",
    blurb: "Greet new members in a channel with a templated message.",
    icon: "hand",
    accent: "emerald",
  },
  autorole: {
    label: "Auto role",
    blurb: "Grant roles automatically the moment someone joins.",
    icon: "shield",
    accent: "violet",
  },
  autoresponder: {
    label: "Auto responder",
    blurb: "Answer trigger phrases in chat, instantly or as a reply.",
    icon: "messages",
    accent: "amber",
  },
  logging: {
    label: "Event logging",
    blurb: "Mirror joins, leaves, deletions and mod actions into a channel.",
    icon: "activity",
    accent: "sky",
  },
};

export const LOG_EVENT_META: Record<LogEvent, { label: string; icon: string }> = {
  member_join: { label: "Member joins", icon: "user-plus" },
  member_leave: { label: "Member leaves", icon: "user-minus" },
  message_delete: { label: "Messages deleted", icon: "trash" },
  message_edit: { label: "Messages edited", icon: "pencil" },
  mod_action: { label: "Mod actions", icon: "gavel" },
};

export const ACTION_META: Record<
  ModAction,
  { label: string; verb: string; tone: "danger" | "warn" | "info" | "ok"; icon: string; duration: boolean }
> = {
  ban: { label: "Ban", verb: "banned", tone: "danger", icon: "ban", duration: false },
  unban: { label: "Unban", verb: "unbanned", tone: "ok", icon: "undo", duration: false },
  kick: { label: "Kick", verb: "kicked", tone: "warn", icon: "door", duration: false },
  timeout: { label: "Timeout", verb: "timed out", tone: "warn", icon: "clock", duration: true },
  untimeout: { label: "Timeout lifted", verb: "had their timeout lifted", tone: "ok", icon: "clock", duration: false },
  warn: { label: "Warning", verb: "warned", tone: "info", icon: "alert", duration: false },
};

export const ALLOWED_MENTION_REPLIES = false;

export const MAX_CASE_REASON = 320;
export const MAX_TEMPLATE = 1500;
export const MAX_AUTORESPONDER_TRIGGER = 120;

/* ------------------------------------------------------- server structure */

export const CHANNEL_KINDS = ["text", "voice", "category", "announcement", "forum"] as const;
export type ChannelKind = (typeof CHANNEL_KINDS)[number];

export const CHANNEL_KIND_META: Record<ChannelKind, { label: string; icon: string; blurb: string }> = {
  text: { label: "Text", icon: "hash", blurb: "Messages, threads and files" },
  voice: { label: "Voice", icon: "volume", blurb: "Live voice and stage rooms" },
  category: { label: "Category", icon: "folder", blurb: "Groups channels in the sidebar" },
  announcement: { label: "Announcement", icon: "megaphone", blurb: "Followable broadcast channel" },
  forum: { label: "Forum", icon: "messages", blurb: "Threaded topic boards" },
};

/** Subset of Discord permissions the panel exposes for editing. */
export const PERMISSION_FLAGS = [
  { key: "ViewChannel", label: "View channels", bit: 1n << 10n, group: "general" },
  { key: "ManageChannels", label: "Manage channels", bit: 1n << 4n, group: "general" },
  { key: "ManageRoles", label: "Manage roles", bit: 1n << 28n, group: "general" },
  { key: "ViewAuditLog", label: "View audit log", bit: 1n << 7n, group: "general" },
  { key: "SendMessages", label: "Send messages", bit: 1n << 11n, group: "text" },
  { key: "SendMessagesInThreads", label: "Send in threads", bit: 1n << 38n, group: "text" },
  { key: "EmbedLinks", label: "Embed links", bit: 1n << 14n, group: "text" },
  { key: "AttachFiles", label: "Attach files", bit: 1n << 15n, group: "text" },
  { key: "ReadMessageHistory", label: "Read history", bit: 1n << 16n, group: "text" },
  { key: "MentionEveryone", label: "Mention everyone", bit: 1n << 17n, group: "text" },
  { key: "ManageMessages", label: "Manage messages", bit: 1n << 13n, group: "text" },
  { key: "AddReactions", label: "Add reactions", bit: 1n << 6n, group: "text" },
  { key: "Connect", label: "Connect", bit: 1n << 20n, group: "voice" },
  { key: "Speak", label: "Speak", bit: 1n << 21n, group: "voice" },
  { key: "MuteMembers", label: "Mute members", bit: 1n << 22n, group: "voice" },
  { key: "MoveMembers", label: "Move members", bit: 1n << 24n, group: "voice" },
  { key: "KickMembers", label: "Kick members", bit: 1n << 1n, group: "moderation" },
  { key: "BanMembers", label: "Ban members", bit: 1n << 2n, group: "moderation" },
  { key: "ModerateMembers", label: "Timeout members", bit: 1n << 40n, group: "moderation" },
  { key: "Administrator", label: "Administrator", bit: 1n << 3n, group: "danger" },
] as const;

export const SLOWMODE_MAX = 21600;
export const CHANNEL_NAME_MAX = 100;
export const ROLE_NAME_MAX = 100;
