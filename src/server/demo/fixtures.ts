import type { DiscordMember, GuildChannel, GuildRole, LogEvent, ModAction } from "../../shared/types.js";

interface DemoGuildSpec {
  id: string;
  name: string;
  memberCount: number;
  ownerId: string;
  channels: GuildChannel[];
  roles: GuildRole[];
  members: DemoMemberSpec[];
}

interface DemoMemberSpec {
  id: string;
  username: string;
  displayName: string;
  joinedDaysAgo: number;
  roles: string[];
  bot?: boolean;
  timedOutUntil?: string | null;
}

const text = (id: string, name: string, position: number, parentId: string | null = null): GuildChannel => ({
  id,
  name,
  type: "text",
  parentId,
  position,
});

const voice = (id: string, name: string, position: number, parentId: string | null = null): GuildChannel => ({
  id,
  name,
  type: "voice",
  parentId,
  position,
});

const category = (id: string, name: string, position: number): GuildChannel => ({
  id,
  name,
  type: "category",
  parentId: null,
  position,
});

const role = (id: string, name: string, color: number, position: number, managed = false): GuildRole => ({
  id,
  name,
  color,
  position,
  managed,
  assignable: !managed,
  permissions: "0",
  hoist: position >= 70,
  mentionable: position >= 70,
  everyone: position === 100 && name === "Owner",
});

const member = (id: string, username: string, displayName: string, joinedDaysAgo: number, roles: string[], extra: Partial<DemoMemberSpec> = {}): DiscordMember => ({
  id,
  username,
  displayName,
  avatarUrl: null,
  joinedAt: new Date(Date.now() - joinedDaysAgo * 86400000).toISOString(),
  createdAt: new Date(Date.now() - (joinedDaysAgo + 900) * 86400000).toISOString(),
  roles,
  bot: Boolean(extra.bot),
  timedOutUntil: extra.timedOutUntil ?? null,
});

/* ------------------------------------------------------------------ guild 1 */
const crabShores: DemoGuildSpec = {
  id: "1041728394857263104",
  name: "Crab Shores",
  memberCount: 4821,
  ownerId: "221038475621039104",
  channels: [
    category("1041728394857263105", "START HERE", 0),
    text("1041728394857263108", "welcome", 1, "1041728394857263105"),
    text("1041728394857263110", "rules", 2, "1041728394857263105"),
    text("1041728394857263112", "announcements", 3, "1041728394857263105"),
    category("1041728394857263115", "COMMUNITY", 4),
    text("1041728394857263118", "general", 5, "1041728394857263115"),
    text("1041728394857263120", "introductions", 6, "1041728394857263115"),
    text("1041728394857263122", "showcase", 7, "1041728394857263115"),
    voice("1041728394857263124", "Lounge", 8, "1041728394857263115"),
    category("1041728394857263126", "MODERATION", 9),
    text("1041728394857263128", "mod-log", 10, "1041728394857263126"),
    text("1041728394857263130", "mod-chat", 11, "1041728394857263126"),
    text("1041728394857263132", "bot-spam", 12, "1041728394857263126"),
  ],
  roles: [
    role("1041728394857263104", "Owner", 0xe8354d, 100),
    role("1041728394857263134", "Admin", 0xf0a132, 90),
    role("1041728394857263136", "Moderator", 0x3ec7a6, 80),
    role("1041728394857263138", "Helper", 0x54b8ff, 70),
    role("1041728394857263140", "Member", 0x9aa3b2, 10),
    role("1041728394857263142", "Crab", 0xff7a5c, 5),
    role("1041728394857263144", "Muted", 0x6b7280, 3),
  ],
  members: [
    { id: "221038475621039104", username: "marguerite", displayName: "Marguerite", joinedDaysAgo: 812, roles: ["1041728394857263104"] },
    { id: "221038475621039106", username: "tidecaller", displayName: "Tidecaller", joinedDaysAgo: 640, roles: ["1041728394857263134"] },
    { id: "221038475621039108", username: "harborlight", displayName: "Harbor Light", joinedDaysAgo: 520, roles: ["1041728394857263136", "1041728394857263142"] },
    { id: "221038475621039110", username: "saltwater_jo", displayName: "Saltwater Jo", joinedDaysAgo: 410, roles: ["1041728394857263138"] },
    { id: "221038475621039112", username: "clawdette", displayName: "Clawdette", joinedDaysAgo: 365, roles: ["1041728394857263140", "1041728394857263142"] },
    { id: "221038475621039114", username: "pinchmister", displayName: "Pinch Mister", joinedDaysAgo: 240, roles: ["1041728394857263140"] },
    { id: "221038475621039116", username: "reefrunner", displayName: "Reef Runner", joinedDaysAgo: 180, roles: ["1041728394857263140"] },
    { id: "221038475621039118", username: "brine_and_vinegar", displayName: "Brine & Vinegar", joinedDaysAgo: 96, roles: ["1041728394857263140"] },
    { id: "221038475621039120", username: "pelagic", displayName: "Pelagic", joinedDaysAgo: 61, roles: ["1041728394857263140"], timedOutUntil: new Date(Date.now() + 3 * 3600000).toISOString() },
    { id: "221038475621039122", username: "driftwood", displayName: "Driftwood", joinedDaysAgo: 34, roles: ["1041728394857263140"] },
    { id: "221038475621039124", username: "molter", displayName: "Molter", joinedDaysAgo: 21, roles: ["1041728394857263140"] },
    { id: "221038475621039126", username: "littoral", displayName: "Littoral", joinedDaysAgo: 9, roles: ["1041728394857263140"] },
    { id: "221038475621039128", username: "barnacle_betty", displayName: "Barnacle Betty", joinedDaysAgo: 3, roles: ["1041728394857263140"] },
    { id: "221038475621039130", username: "crab_louge", displayName: "CrabLouge", joinedDaysAgo: 800, roles: ["1041728394857263136"], bot: true },
  ],
};

/* ------------------------------------------------------------------ guild 2 */
const rockpool: DemoGuildSpec = {
  id: "1188902734668296192",
  name: "Rockpool Labs",
  memberCount: 312,
  ownerId: "221038475621039104",
  channels: [
    category("1188902734668296193", "LAB", 0),
    text("1188902734668296195", "logbook", 1, "1188902734668296193"),
    text("1188902734668296197", "general", 2, "1188902734668296193"),
    text("1188902734668296199", "builds", 3, "1188902734668296193"),
    voice("1188902734668296201", "Standup", 4, "1188902734668296193"),
  ],
  roles: [
    role("1188902734668296192", "Lead", 0xe8354d, 100),
    role("1188902734668296203", "Engineer", 0x54b8ff, 60),
    role("1188902734668296205", "Observer", 0x9aa3b2, 10),
  ],
  members: [
    { id: "221038475621039104", username: "marguerite", displayName: "Marguerite", joinedDaysAgo: 300, roles: ["1188902734668296192"] },
    { id: "221038475621039106", username: "tidecaller", displayName: "Tidecaller", joinedDaysAgo: 290, roles: ["1188902734668296203"] },
    { id: "221038475621039132", username: "nori", displayName: "Nori", joinedDaysAgo: 120, roles: ["1188902734668296203"] },
    { id: "221038475621039134", username: "kelpforest", displayName: "Kelp Forest", joinedDaysAgo: 60, roles: ["1188902734668296205"] },
    { id: "221038475621039130", username: "crab_louge", displayName: "CrabLouge", joinedDaysAgo: 295, roles: ["1188902734668296205"], bot: true },
  ],
};

/* ------------------------------------------------------------------ guild 3 */
const tidewater: DemoGuildSpec = {
  id: "992301773884219392",
  name: "Tidewater Guild",
  memberCount: 1204,
  ownerId: "221038475621039106",
  channels: [
    category("992301773884219393", "HALL", 0),
    text("992301773884219395", "greetings", 1, "992301773884219393"),
    text("992301773884219397", "tavern", 2, "992301773884219393"),
    text("992301773884219399", "archives", 3, "992301773884219393"),
  ],
  roles: [
    role("992301773884219392", "Guildmaster", 0xf0a132, 100),
    role("992301773884219401", "Steward", 0x3ec7a6, 70),
    role("992301773884219403", "Guest", 0x9aa3b2, 10),
  ],
  members: [
    { id: "221038475621039106", username: "tidecaller", displayName: "Tidecaller", joinedDaysAgo: 500, roles: ["992301773884219392"] },
    { id: "221038475621039110", username: "saltwater_jo", displayName: "Saltwater Jo", joinedDaysAgo: 400, roles: ["992301773884219401"] },
    { id: "221038475621039136", username: "brackish", displayName: "Brackish", joinedDaysAgo: 40, roles: ["992301773884219403"] },
    { id: "221038475621039130", username: "crab_louge", displayName: "CrabLouge", joinedDaysAgo: 495, roles: ["992301773884219403"], bot: true },
  ],
};

export const DEMO_GUILDS: DemoGuildSpec[] = [crabShores, rockpool, tidewater];

export const DEMO_USER = {
  id: "221038475621039104",
  username: "marguerite",
  globalName: "Marguerite",
  discriminator: "0",
  avatarUrl: null,
};

export function demoGuildMeta(guildId: string) {
  const guild = DEMO_GUILDS.find((item) => item.id === guildId);
  return guild ?? null;
}

export function demoMembers(guildId: string): DiscordMember[] {
  const guild = demoGuildMeta(guildId);
  if (!guild) return [];
  return guild.members.map((spec) =>
    member(spec.id, spec.username, spec.displayName, spec.joinedDaysAgo, spec.roles, {
      bot: spec.bot,
      timedOutUntil: spec.timedOutUntil ?? null,
    }),
  );
}

export function demoRoles(guildId: string): GuildRole[] {
  return demoGuildMeta(guildId)?.roles ?? [];
}

export function demoChannels(guildId: string): GuildChannel[] {
  return demoGuildMeta(guildId)?.channels ?? [];
}

export function demoMember(guildId: string, userId: string): DiscordMember | null {
  return demoMembers(guildId).find((item) => item.id === userId) ?? null;
}

/** Deterministic pseudo-random generator so demo data is stable across boots. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

export const DEMO_CASE_SEED: { daysAgo: number; action: ModAction; target: string; reason: string; moderator: string; duration?: number }[] = [
  { daysAgo: 0.2, action: "timeout", target: "221038475621039120", reason: "Spamming the showcase channel after a warning.", moderator: "221038475621039108", duration: 3600 },
  { daysAgo: 1, action: "warn", target: "221038475621039118", reason: "Passive-aggressive replies in a help thread.", moderator: "221038475621039110" },
  { daysAgo: 1.4, action: "ban", target: "221038475621039140", reason: "Advertising a scam Discord invite in DMs.", moderator: "221038475621039106" },
  { daysAgo: 2, action: "kick", target: "221038475621039142", reason: "Repeated slurs after two warnings.", moderator: "221038475621039108" },
  { daysAgo: 2.6, action: "warn", target: "221038475621039122", reason: "Posting uncredited art in showcase.", moderator: "221038475621039110" },
  { daysAgo: 3, action: "timeout", target: "221038475621039124", reason: "Arguing with moderators in mod-chat.", moderator: "221038475621039108", duration: 7200 },
  { daysAgo: 4, action: "unban", target: "221038475621039144", reason: "Appeal accepted, account cleared.", moderator: "221038475621039104" },
  { daysAgo: 5, action: "warn", target: "221038475621039126", reason: "Bypassing the automod link filter.", moderator: "221038475621039106" },
  { daysAgo: 6, action: "kick", target: "221038475621039146", reason: "Trolling introductions.", moderator: "221038475621039108" },
  { daysAgo: 8, action: "warn", target: "221038475621039112", reason: "Pinging @everyone in general.", moderator: "221038475621039110" },
  { daysAgo: 11, action: "ban", target: "221038475621039148", reason: "Ban evasion (alt of case #4).", moderator: "221038475621039106" },
  { daysAgo: 14, action: "timeout", target: "221038475621039116", reason: "Spoiling a release in general.", moderator: "221038475621039108", duration: 1800 },
];

export const DEMO_LOG_EVENTS: LogEvent[] = ["member_join", "member_leave", "message_delete", "mod_action"];
