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
