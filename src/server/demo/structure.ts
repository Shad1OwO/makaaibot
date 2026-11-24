
import type { GuildChannel, GuildRole } from "../../shared/types.js";
import type { ChannelKind } from "../../shared/constants.js";

interface DemoState {
  channels: GuildChannel[];
  roles: GuildRole[];
  nextChannelId: number;
  nextRoleId: number;
}

const state = new Map<string, DemoState>();

function seedState(guildId: string, channels: GuildChannel[], roles: GuildRole[]): DemoState {
  return {
    channels: channels.map((channel) => ({ ...channel })),
    roles: roles.map((role) => ({ ...role })),
    nextChannelId: 1,
    nextRoleId: 1,
  };
}

export function demoStructure(guildId: string, baseChannels: GuildChannel[], baseRoles: GuildRole[]): DemoState {
  let entry = state.get(guildId);
  if (!entry) {
    entry = seedState(guildId, baseChannels, baseRoles);
    state.set(guildId, entry);
  }
  return entry;
}

export function resetDemoStructure(guildId?: string): void {
  if (guildId) state.delete(guildId);
  else state.clear();
}

function syntheticId(guildId: string, prefix: string, sequence: number): string {
  const tail = String(sequence).padStart(4, "0");
  return guildId.slice(0, 12) + tail + prefix;
}

export function demoCreateChannel(guildId: string, entry: DemoState, input: import("../../shared/schemas.js").ChannelCreateInput): GuildChannel {
  const id = syntheticId(guildId, "9", entry.nextChannelId++);
  const position = entry.channels.length + 1;
  const channel: GuildChannel = {
    id,
    name: input.name,
    type: input.kind === "category" ? "category" : input.kind,
    parentId: input.kind === "category" ? null : input.parentId ?? null,
    position,
    topic: input.kind === "text" || input.kind === "announcement" ? input.topic ?? null : undefined,
    nsfw: input.kind === "text" || input.kind === "announcement" ? Boolean(input.nsfw) : undefined,
    slowmodeSeconds: input.kind === "text" ? input.slowmodeSeconds ?? 0 : undefined,
    userLimit: input.kind === "voice" ? input.userLimit ?? 0 : undefined,
  };
  entry.channels.push(channel);
  return channel;
}

export function demoPatchChannel(entry: DemoState, channelId: string, patch: import("../../shared/schemas.js").ChannelPatchInput): GuildChannel {
  const channel = entry.channels.find((item) => item.id === channelId);
  if (!channel) throw new Error("That channel no longer exists");
  if (patch.name !== undefined) channel.name = patch.name;
  if (patch.topic !== undefined) channel.topic = patch.topic;
  if (patch.nsfw !== undefined) channel.nsfw = patch.nsfw;
  if (patch.slowmodeSeconds !== undefined) channel.slowmodeSeconds = patch.slowmodeSeconds;
  if (patch.userLimit !== undefined) channel.userLimit = patch.userLimit;
  if (patch.parentId !== undefined) channel.parentId = patch.parentId;
  return channel;
}

export function demoDeleteChannel(entry: DemoState, channelId: string): string {
  const index = entry.channels.findIndex((item) => item.id === channelId);
  if (index === -1) throw new Error("That channel no longer exists");
  const [removed] = entry.channels.splice(index, 1);
  for (const child of entry.channels) {
    if (child.parentId === channelId) child.parentId = null;
  }
  return removed!.name;
}

export function demoReorderChannels(entry: DemoState, items: { id: string; position: number }[]): void {
  for (const item of items) {
    const channel = entry.channels.find((entryChannel) => entryChannel.id === item.id);
    if (channel) channel.position = item.position;
  }
  entry.channels.sort((a, b) => a.position - b.position);
}

export function demoCreateRole(guildId: string, entry: DemoState, input: import("../../shared/schemas.js").RoleCreateInput): GuildRole {
  const id = syntheticId(guildId, "7", entry.nextRoleId++);
  const role: GuildRole = {
    id,
    name: input.name,
    color: input.color,
    position: Math.max(1, ...entry.roles.map((role) => role.position)) - 1,
    managed: false,
    assignable: true,
    permissions: input.permissions,
    hoist: input.hoist,
    mentionable: input.mentionable,
    everyone: false,
  };
  entry.roles.push(role);
  entry.roles.sort((a, b) => b.position - a.position);
  return role;
}

export function demoPatchRole(entry: DemoState, roleId: string, patch: import("../../shared/schemas.js").RolePatchInput): GuildRole {
  const role = entry.roles.find((item) => item.id === roleId);
  if (!role) throw new Error("That role no longer exists");
  if (role.managed) throw new Error("Discord manages that role for an integration; it cannot be edited here");
  if (patch.name !== undefined) role.name = patch.name;
  if (patch.color !== undefined) role.color = patch.color;
  if (patch.hoist !== undefined) role.hoist = patch.hoist;
  if (patch.mentionable !== undefined) role.mentionable = patch.mentionable;
  if (patch.permissions !== undefined) role.permissions = patch.permissions;
  return role;
}

export function demoDeleteRole(entry: DemoState, roleId: string): string {
  const index = entry.roles.findIndex((item) => item.id === roleId);
  if (index === -1) throw new Error("That role no longer exists");
  const role = entry.roles[index]!;
  if (role.everyone) throw new Error("The @everyone role cannot be deleted");
  if (role.managed) throw new Error("Discord manages that role for an integration; it cannot be deleted");
  entry.roles.splice(index, 1);
  return role.name;
}

export function demoReorderRoles(entry: DemoState, items: { id: string; position: number }[]): void {
  for (const item of items) {
    const role = entry.roles.find((entryRole) => entryRole.id === item.id);
    if (role && !role.everyone) role.position = item.position;
  }
  entry.roles.sort((a, b) => b.position - a.position);
}

export type { DemoState };
export type { ChannelKind };
