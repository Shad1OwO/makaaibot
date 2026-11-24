import { ChannelType, PermissionFlagsBits, type Guild } from "discord.js";
import type { ChannelCreateInput, ChannelPatchInput, RoleCreateInput, RolePatchInput } from "../../shared/schemas.js";
import type { GuildChannel, GuildRole, StructureCapabilities } from "../../shared/types.js";
import {
  demoCreateChannel,
  demoCreateRole,
  demoDeleteChannel,
  demoDeleteRole,
  demoPatchChannel,
  demoPatchRole,
  demoReorderChannels,
  demoReorderRoles,
  demoStructure,
} from "../demo/structure.js";
import { demoChannels, demoGuildMeta, demoRoles } from "../demo/fixtures.js";
import { demoResources, isLive, liveGuild, mapChannels, mapRoles } from "../bot.js";

export const MISSING_MANAGE_CHANNELS = "The bot needs the Manage Channels permission for that";
export const MISSING_MANAGE_ROLES = "The bot needs the Manage Roles permission for that";
export const ROLE_HIERARCHY =
  "That role sits at or above the bot role, so Discord would refuse the change. Move the bot role higher first.";

const REASON = "CrabLouge server builder";

function channelKindForCreate(kind: ChannelCreateInput["kind"]): ChannelType {
  switch (kind) {
    case "voice":
      return ChannelType.GuildVoice;
    case "category":
      return ChannelType.GuildCategory;
    case "announcement":
      return ChannelType.GuildAnnouncement;
    case "forum":
      return ChannelType.GuildForum;
    default:
      return ChannelType.GuildText;
  }
}

export async function getStructureCapabilities(guildId: string): Promise<StructureCapabilities> {
  if (!isLive()) {
    return { demo: true, manageChannels: true, manageRoles: true, botRolePosition: null, blocked: [] };
  }
  const guild = await liveGuild(guildId);
  if (!guild) {
    return {
      demo: false,
      manageChannels: false,
      manageRoles: false,
      botRolePosition: null,
      blocked: ["The bot is not in that server"],
    };
  }
  const me = guild.members.me;
  const manageChannels = Boolean(me?.permissions.has(PermissionFlagsBits.ManageChannels));
  const manageRoles = Boolean(me?.permissions.has(PermissionFlagsBits.ManageRoles));
  const blocked: string[] = [];
  if (!manageChannels) blocked.push("The bot is missing the Manage Channels permission");
    if (!manageRoles) blocked.push("The bot is missing the Manage Roles permission");
  return {
    demo: false,
    manageChannels,
    manageRoles,
    botRolePosition: me?.roles.highest.position ?? null,
    blocked,
  };
}

function assertChannels(caps: StructureCapabilities): void {
  if (caps.demo) return;
  if (!caps.manageChannels) throw new Error(MISSING_MANAGE_CHANNELS);
}

function assertRoles(caps: StructureCapabilities): void {
  if (caps.demo) return;
  if (!caps.manageRoles) throw new Error(MISSING_MANAGE_ROLES);
}

function demoState(guildId: string) {
  return demoStructure(guildId, demoChannels(guildId), demoRoles(guildId));
}

function requireGuildOrThrow(guild: Guild | null): Guild {
  if (!guild) throw new Error("The bot is not in that server");
  return guild;
}

/* ---------------------------------------------------------------- channels */

export async function createChannelOp(guildId: string, input: ChannelCreateInput): Promise<void> {
  const caps = await getStructureCapabilities(guildId);
  assertChannels(caps);
  if (!isLive()) {
    if (!demoGuildMeta(guildId)) throw new Error("That server is not part of the demo data");
    demoCreateChannel(guildId, demoState(guildId), input);
    return;
  }
  const guild = requireGuildOrThrow(await liveGuild(guildId));
  if (input.parentId) {
    const parent = guild.channels.cache.get(input.parentId);
    if (!parent || parent.type !== ChannelType.GuildCategory) throw new Error("That category no longer exists");
  }
  const textLike = input.kind === "text" || input.kind === "announcement";
  const payload = {
    name: input.name,
    type: channelKindForCreate(input.kind),
    parent: input.parentId ?? undefined,
    topic: textLike ? input.topic : undefined,
    nsfw: textLike ? input.nsfw : undefined,
    rateLimitPerUser: input.kind === "text" ? input.slowmodeSeconds : undefined,
    userLimit: input.kind === "voice" ? input.userLimit : undefined,
    reason: REASON,
  };
  // Cast keeps the discriminated create overload out of the way: fields that do not
  // apply to the chosen kind are simply undefined.
  await guild.channels.create(payload as never);
}

export async function patchChannelOp(guildId: string, channelId: string, patch: ChannelPatchInput): Promise<void> {
  const caps = await getStructureCapabilities(guildId);
  assertChannels(caps);
  if (!isLive()) {
    demoPatchChannel(demoState(guildId), channelId, patch);
    return;
  }
  const guild = requireGuildOrThrow(await liveGuild(guildId));
  const channel = guild.channels.cache.get(channelId);
  if (!channel) throw new Error("Unknown Channel: that channel no longer exists");
  if (patch.parentId !== undefined && patch.parentId) {
    const parent = guild.channels.cache.get(patch.parentId);
    if (!parent || parent.type !== ChannelType.GuildCategory) throw new Error("That category no longer exists");
  }
  const target = channel as unknown as {
    setName: (name: string, reason?: string) => Promise<unknown>;
  };
  if (patch.name !== undefined) await target.setName(patch.name, REASON);
  if (patch.topic !== undefined && "setTopic" in channel) {
    await (channel as unknown as { setTopic: (topic: string | null, reason?: string) => Promise<unknown> }).setTopic(
      patch.topic,
      REASON,
    );
  }
  if (patch.nsfw !== undefined && "setNSFW" in channel) {
    await (channel as unknown as { setNSFW: (nsfw: boolean, reason?: string) => Promise<unknown> }).setNSFW(patch.nsfw, REASON);
  }
  if (patch.slowmodeSeconds !== undefined && "setRateLimitPerUser" in channel) {
    await (
      channel as unknown as { setRateLimitPerUser: (seconds: number, reason?: string) => Promise<unknown> }
    ).setRateLimitPerUser(patch.slowmodeSeconds, REASON);
  }
  if (patch.userLimit !== undefined && "setUserLimit" in channel) {
    await (channel as unknown as { setUserLimit: (limit: number, reason?: string) => Promise<unknown> }).setUserLimit(
      patch.userLimit,
      REASON,
    );
  }
  if (patch.parentId !== undefined && "setParent" in channel) {
    await (
      channel as unknown as { setParent: (parent: string | null, options?: { lockPermissions?: boolean }) => Promise<unknown> }
    ).setParent(patch.parentId, { lockPermissions: false });
  }
}

export async function reorderChannelsOp(guildId: string, items: { id: string; position: number }[]): Promise<void> {
  const caps = await getStructureCapabilities(guildId);
  assertChannels(caps);
  if (!isLive()) {
    demoReorderChannels(demoState(guildId), items);
    return;
  }
  const guild = requireGuildOrThrow(await liveGuild(guildId));
  for (const item of items) {
    const channel = guild.channels.cache.get(item.id);
    if (!channel || !("setPosition" in channel)) continue;
    await (
      channel as unknown as { setPosition: (position: number, options?: { relative?: boolean }) => Promise<unknown> }
    ).setPosition(item.position, { relative: false });
  }
}

export async function deleteChannelOp(guildId: string, channelId: string): Promise<string> {
  const caps = await getStructureCapabilities(guildId);
  assertChannels(caps);
  if (!isLive()) return demoDeleteChannel(demoState(guildId), channelId);
  const guild = requireGuildOrThrow(await liveGuild(guildId));
  const channel = guild.channels.cache.get(channelId);
  if (!channel) throw new Error("Unknown Channel: that channel no longer exists");
  const name = channel.name;
  await channel.delete(REASON);
  return name;
}

/* ------------------------------------------------------------------- roles */

export async function createRoleOp(guildId: string, input: RoleCreateInput): Promise<void> {
  const caps = await getStructureCapabilities(guildId);
  assertRoles(caps);
  if (!isLive()) {
    demoCreateRole(guildId, demoState(guildId), input);
    return;
  }
  const guild = requireGuildOrThrow(await liveGuild(guildId));
  await guild.roles.create({
    name: input.name,
    color: input.color,
    hoist: input.hoist,
    mentionable: input.mentionable,
    permissions: BigInt(input.permissions),
    reason: REASON,
  });
}

export async function patchRoleOp(guildId: string, roleId: string, patch: RolePatchInput): Promise<void> {
  const caps = await getStructureCapabilities(guildId);
  assertRoles(caps);
  if (!isLive()) {
    demoPatchRole(demoState(guildId), roleId, patch);
    return;
  }
  const guild = requireGuildOrThrow(await liveGuild(guildId));
  const role = guild.roles.cache.get(roleId);
  if (!role) throw new Error("Unknown Role: that role no longer exists");
  if (role.managed) throw new Error("Discord manages that role for an integration, so it cannot be edited here");
  if (caps.botRolePosition !== null && role.position >= caps.botRolePosition) throw new Error(ROLE_HIERARCHY);
  if (patch.name !== undefined) await role.setName(patch.name, REASON);
  if (patch.color !== undefined) await role.setColor(patch.color, REASON);
  if (patch.hoist !== undefined) await role.setHoist(patch.hoist, REASON);
  if (patch.mentionable !== undefined) await role.setMentionable(patch.mentionable, REASON);
  if (patch.permissions !== undefined) await role.setPermissions(BigInt(patch.permissions), REASON);
}

export async function deleteRoleOp(guildId: string, roleId: string): Promise<string> {
  const caps = await getStructureCapabilities(guildId);
  assertRoles(caps);
  if (!isLive()) return demoDeleteRole(demoState(guildId), roleId);
  const guild = requireGuildOrThrow(await liveGuild(guildId));
  const role = guild.roles.cache.get(roleId);
  if (!role) throw new Error("Unknown Role: that role no longer exists");
  if (role.id === guild.id) throw new Error("The @everyone role cannot be deleted");
  if (role.managed) throw new Error("Discord manages that role for an integration, so it cannot be deleted");
  if (caps.botRolePosition !== null && role.position >= caps.botRolePosition) throw new Error(ROLE_HIERARCHY);
  await role.delete(REASON);
  return role.name;
}

export async function reorderRolesOp(guildId: string, items: { id: string; position: number }[]): Promise<void> {
  const caps = await getStructureCapabilities(guildId);
  assertRoles(caps);
  if (!isLive()) {
    demoReorderRoles(demoState(guildId), items);
    return;
  }
  const guild = requireGuildOrThrow(await liveGuild(guildId));
  if (caps.botRolePosition !== null) {
    for (const item of items) {
      const role = guild.roles.cache.get(item.id);
      if (role && role.id !== guild.id && item.position >= caps.botRolePosition) throw new Error(ROLE_HIERARCHY);
    }
  }
  for (const item of items) {
    const role = guild.roles.cache.get(item.id);
    if (!role || role.id === guild.id) continue;
    await role.setPosition(item.position, { relative: false });
  }
}

/* --------------------------------------------------------------- snapshot */

export async function structureSnapshot(guildId: string): Promise<{
  capabilities: StructureCapabilities;
  channels: GuildChannel[];
  roles: GuildRole[];
}> {
  const capabilities = await getStructureCapabilities(guildId);
  if (capabilities.demo) {
    const resources = demoResources(guildId);
    if (!resources) throw new Error("That server is not part of the demo data");
    return { capabilities, channels: resources.channels, roles: resources.roles };
  }
  // Only channels + roles are needed here; skip the member fetch that the panel otherwise does.
  const guild = requireGuildOrThrow(await liveGuild(guildId));
  return { capabilities, channels: mapChannels(guild), roles: mapRoles(guild) };
}

export function roleAtOrAboveBot(caps: StructureCapabilities, role: GuildRole): boolean {
  return caps.botRolePosition !== null && role.position >= caps.botRolePosition;
}

export { mapRoles };
