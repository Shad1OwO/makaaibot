import {
  EmbedBuilder,
  PermissionFlagsBits,
  type Guild,
  type GuildMember,
  type Message,
  type MessageReaction,
  type PartialMessageReaction,
  type PartialUser,
  type User,
} from "discord.js";
import type { ReactionEntry, ReactionPanel, ReactionPanelInput } from "../../shared/types.js";
import type { ReactionPanelPayload } from "../../shared/schemas.js";
import {
  createReactionPanel,
  deleteReactionPanel,
  findEntryByEmoji,
  getReactionPanel,
  getReactionPanelByMessage,
  listReactionPanels,
  setReactionPanelEnabled,
  setReactionPanelMessage,
  updateReactionPanel,
} from "../db/repos.js";
import { isLive, liveGuild } from "../bot.js";

export const MISSING_ROLE_PERMISSION = "The bot needs the Manage Roles permission to hand out roles";

/** Resolve a stored emoji ("<:name:id>" style or a unicode char) into text Discord accepts. */
function resolveEmoji(emoji: string): string {
  const custom = /^([a-zA-Z0-9_-]+):(\d{6,20})$/.exec(emoji);
  if (custom) return "<" + custom[1] + ":" + custom[2] + ">";
  return emoji;
}

/** Normalise a gateway reaction back to the stored form so lookups match. */
function normalizeReaction(reaction: MessageReaction | PartialMessageReaction): string {
  if (reaction.emoji.id) return String(reaction.emoji.name) + ":" + reaction.emoji.id;
  return reaction.emoji.name ?? "";
}

function buildEmbed(panel: ReactionPanel): EmbedBuilder {
  const embed = new EmbedBuilder().setTitle(panel.title).setColor(panel.color);
  if (panel.description.trim().length > 0) embed.setDescription(panel.description);
  if (panel.entries.length > 0) {
    const lines = panel.entries.map((entry) => {
      const label = entry.label.trim() || "role";
      return resolveEmoji(entry.emoji) + "  ->  **" + label + "**";
    });
    embed.addFields({ name: "Pick your roles", value: lines.join("\n") });
  }
  embed.setFooter({
    text:
      panel.mode === "single"
        ? "Pick one role - reacting to a second emoji swaps it"
        : "React to any emoji below to toggle that role",
  });
  return embed;
}

function panelChannel(guild: Guild, channelId: string) {
  const channel = guild.channels.cache.get(channelId);
  if (!channel || !channel.isTextBased() || channel.isDMBased()) return null;
  return channel;
}

export interface PostResult {
  posted: boolean;
  messageId: string | null;
  error: string | null;
}

async function syncReactions(message: Message, entries: ReactionEntry[]): Promise<void> {
  const wanted = new Set(entries.map((entry) => entry.emoji));
  for (const entry of entries) {
    await message.react(resolveEmoji(entry.emoji)).catch(() => undefined);
  }
  for (const reaction of message.reactions.cache.values()) {
    const emoji = normalizeReaction(reaction);
    if (wanted.has(emoji)) continue;
    await reaction.remove().catch(() => undefined);
  }
}

/** Create or refresh the Discord message that backs a panel. */
export async function syncPanelMessage(guildId: string, panelId: number, reuseMessage = false): Promise<PostResult> {
  // Demo mode: persist the panel but never touch Discord.
  if (!isLive()) return { posted: false, messageId: null, error: null };
  const guild = await liveGuild(guildId);
  if (!guild) return { posted: false, messageId: null, error: "The bot is not in that server" };
  const panel = getReactionPanel(guildId, panelId);
  if (!panel) return { posted: false, messageId: null, error: "Panel not found" };

  const me = guild.members.me;
  if (!me || !me.permissions.has(PermissionFlagsBits.ManageRoles)) {
    return { posted: false, messageId: null, error: MISSING_ROLE_PERMISSION };
  }

  const channel = panelChannel(guild, panel.channelId);
  if (!channel) return { posted: false, messageId: null, error: "That channel is not available to the bot" };

  const embed = buildEmbed(panel);

  // Reuse the existing message when editing so reactions users already added survive.
  if (reuseMessage && panel.messageId) {
    const existing = await channel.messages.fetch(panel.messageId).catch(() => null);
    if (existing) {
      await existing.edit({ embeds: [embed] });
      await syncReactions(existing, panel.entries);
      return { posted: true, messageId: existing.id, error: null };
    }
  }

  // Posting fresh: remove the old message first so no ghost panel is left behind.
  if (panel.messageId) {
    const old = await channel.messages.fetch(panel.messageId).catch(() => null);
    if (old) await old.delete().catch(() => undefined);
  }

  const message = await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
  await syncReactions(message, panel.entries);
  setReactionPanelMessage(guildId, panelId, message.id);
  return { posted: true, messageId: message.id, error: null };
}

function toPanelInput(input: ReactionPanelPayload): ReactionPanelInput {
  return {
    channelId: input.channelId,
    title: input.title,
    description: input.description,
    mode: input.mode,
    color: input.color,
    requireRoleId: input.requireRoleId ?? null,
    entries: input.entries.map((entry) => ({ emoji: entry.emoji, roleId: entry.roleId, label: entry.label })),
  };
}

/** Store a panel and post it. Returns the persisted panel plus posting outcome. */
export async function createAndPostPanel(guildId: string, input: ReactionPanelPayload): Promise<{ panel: ReactionPanel; result: PostResult }> {
  const panel = createReactionPanel(guildId, toPanelInput(input), { messageId: null });
  const result = await syncPanelMessage(guildId, panel.id, false);
  return { panel: getReactionPanel(guildId, panel.id) ?? panel, result };
}

export async function updateAndRepostPanel(
  guildId: string,
  panelId: number,
  input: ReactionPanelPayload,
): Promise<{ panel: ReactionPanel; result: PostResult }> {
  const existing = getReactionPanel(guildId, panelId);
  if (!existing) throw new Error("That panel no longer exists");
  const channelChanged = existing.channelId !== input.channelId;
  updateReactionPanel(guildId, panelId, toPanelInput(input), null);
  const result = await syncPanelMessage(guildId, panelId, !channelChanged);
  return { panel: getReactionPanel(guildId, panelId) ?? existing, result };
}

/** Delete the Discord message and the stored panel. */
export async function deletePanelAndMessage(guildId: string, panelId: number): Promise<void> {
  const panel = getReactionPanel(guildId, panelId);
  if (!panel) throw new Error("That panel no longer exists");
  if (isLive() && panel.messageId) {
    const guild = await liveGuild(guildId);
    const channel = guild ? panelChannel(guild, panel.channelId) : null;
    if (channel) {
      const message = await channel.messages.fetch(panel.messageId).catch(() => null);
      if (message) await message.delete().catch(() => undefined);
    }
  }
  deleteReactionPanel(guildId, panelId);
}

export function togglePanelEnabled(guildId: string, panelId: number, enabled: boolean): ReactionPanel | null {
  const panel = getReactionPanel(guildId, panelId);
  if (!panel) return null;
  setReactionPanelEnabled(guildId, panelId, enabled);
  return getReactionPanel(guildId, panelId);
}

export function listPanels(guildId: string): ReactionPanel[] {
  return listReactionPanels(guildId);
}

async function applyRole(member: GuildMember, roleId: string, add: boolean): Promise<void> {
  if (add) await member.roles.add(roleId, "CrabLouge reaction role").catch(() => undefined);
  else await member.roles.remove(roleId, "CrabLouge reaction role").catch(() => undefined);
}

/** Handle a reaction add/remove from the gateway. */
export async function handleReactionEvent(
  reaction: MessageReaction | PartialMessageReaction,
  user: User | PartialUser,
  adding: boolean,
): Promise<void> {
  if (user.bot) return;
  let full = reaction;
  if (reaction.partial) {
    const fetched = await reaction.fetch().catch(() => null);
    if (!fetched) return;
    full = fetched;
  }
  const panel = getReactionPanelByMessage(full.message.id);
  if (!panel || !panel.enabled) return;
  const emoji = normalizeReaction(full);
  const entry = findEntryByEmoji(panel.id, emoji);
  if (!entry) return;
  const guild = full.message.guild;
  if (!guild) return;
  const member = await guild.members.fetch(user.id).catch(() => null);
  if (!member) return;

  // Optional gate role: only members who already hold it may pick.
  if (panel.requireRoleId && !member.roles.cache.has(panel.requireRoleId)) {
    await full.users.remove(user.id).catch(() => undefined);
    return;
  }

  if (panel.mode === "single" && adding) {
    for (const other of panel.entries) {
      if (other.id === entry.id) continue;
      await applyRole(member, other.roleId, false);
      const otherReaction = full.message.reactions.cache.get(resolveEmoji(other.emoji));
      if (otherReaction) await otherReaction.users.remove(user.id).catch(() => undefined);
    }
  }

  await applyRole(member, entry.roleId, adding);
}

export function describePanelError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Could not update the panel";
}
