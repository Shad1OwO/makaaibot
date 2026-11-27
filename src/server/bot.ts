import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  type ChatInputCommandInteraction,
  Client,
  type Guild,
  type GuildMember,
  type Interaction,
  ChannelType,
  DiscordAPIError,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  MessageFlags,
  Partials,
  PermissionFlagsBits,
} from 'discord.js';
import { config, tarotSettings } from './config.js';
import { bumpActivity } from './db/index.js';
import { activeTimeoutCase, createCase, enabledAutomations, getSettings, markAutomationTriggered, writeAudit } from './db/repos.js';
import { demoChannels, demoGuildMeta, demoMember, demoMembers, demoRoles } from './demo/fixtures.js';
import type { ChannelCreateInput, ChannelPatchInput, RoleCreateInput, RolePatchInput } from '../shared/schemas.js';
import { demoStructure } from './demo/structure.js';
import { handleReactionEvent } from './services/reactionRoles.js';
import { buildCommands } from './bot-commands.js';
import { drawCards, interpretReading, readingLanguage, readingSignature, renderReading, readingText, splitForFields, spreadByKey, spreadLabel, SPREADS, TarotError, type ReadingText } from './services/tarot.js';
import { buildSummaryEmbed, collectMessages, isAllowedChannel, parseMessageCount, relativeWindow, summarize, SUMMARY_LIMITS } from './services/summarizer.js';
export * from './services/structure.js';
import type { DiscordMember, GuildChannel, GuildRole, ModAction } from '../shared/types.js';

const PERMANENT_TIMEOUT_MS = 28 * 24 * 60 * 60 * 1000;

export interface BotState {
  connected: boolean;
  tag: string | null;
  avatarUrl: string | null;
  applicationId: string | null;
  guildCount: number;
  startedAt: string | null;
  latencyMs: number | null;
  lastError: string | null;
  readyAt: string | null;
}

const state: BotState = {
  connected: false, tag: null, avatarUrl: null, applicationId: null,
  guildCount: 0, startedAt: null, latencyMs: null, lastError: null, readyAt: null,
};

let client: Client | null = null;
let lastHeartbeat = Date.now();
export const botState = state;

function channelKind(type: ChannelType): GuildChannel['type'] {
  switch (type) {
    case ChannelType.GuildText: return 'text';
    case ChannelType.GuildVoice: return 'voice';
    case ChannelType.GuildCategory: return 'category';
    case ChannelType.GuildAnnouncement: return 'announcement';
    case ChannelType.GuildForum: return 'forum';
    case ChannelType.GuildStageVoice: return 'stage';
    default: return 'other';
  }
}

function mapMember(member: GuildMember): DiscordMember {
  const until = 'communicationDisabledUntilTimestamp' in member ? member.communicationDisabledUntilTimestamp : null;
  return {
    id: member.id,
    username: member.user.username,
    displayName: member.user.globalName ?? member.user.username,
    avatarUrl: member.user.displayAvatarURL({ size: 64 }),
    joinedAt: member.joinedAt ? member.joinedAt.toISOString() : null,
    createdAt: member.user.createdAt.toISOString(),
    roles: Array.from(member.roles.cache.keys()),
    bot: member.user.bot,
    timedOutUntil: until ? new Date(until).toISOString() : null,
  };
}

export function mapRoles(guild: Guild): GuildRole[] {
  return Array.from(guild.roles.cache.values())
    .sort((a, b) => b.position - a.position)
    .map((role) => ({
      id: role.id,
      name: role.name,
      color: role.colors.primaryColor,
      position: role.position,
      managed: role.managed,
      assignable: !role.managed && role.id !== guild.id,
      permissions: role.permissions.bitfield.toString(),
      hoist: role.hoist,
      mentionable: role.mentionable,
      everyone: role.id === guild.id,
    }));
}

export function mapChannels(guild: Guild): GuildChannel[] {
  return Array.from(guild.channels.cache.values())
    .filter((channel) => 'rawPosition' in channel)
    .sort((a, b) => Number(a.rawPosition ?? 0) - Number(b.rawPosition ?? 0))
    .map((channel) => {
      const textLike = 'topic' in channel;
      const voiceLike = 'userLimit' in channel;
      return {
        id: channel.id,
        name: channel.name,
        type: channelKind(channel.type),
        parentId: 'parentId' in channel ? ((channel.parentId as string | null) ?? null) : null,
        position: Number(('rawPosition' in channel ? channel.rawPosition : 0) ?? 0),
        topic: textLike ? ((channel as { topic?: string | null }).topic ?? null) : undefined,
        nsfw: 'nsfw' in channel ? Boolean((channel as { nsfw?: boolean }).nsfw) : undefined,
        slowmodeSeconds: 'rateLimitPerUser' in channel ? Number((channel as { rateLimitPerUser?: number }).rateLimitPerUser ?? 0) : undefined,
        userLimit: voiceLike ? Number((channel as { userLimit?: number }).userLimit ?? 0) : undefined,
      };
    });
}

export interface GuildResources {
  guildId: string;
  name: string;
  iconUrl: string | null;
  memberCount: number;
  channels: GuildChannel[];
  roles: GuildRole[];
  members: DiscordMember[];
  onlineCount: number | null;
  botPresent: boolean;
}

export function demoResources(guildId: string): GuildResources | null {
  const meta = demoGuildMeta(guildId);
  if (!meta) return null;
  const overlay = demoStructure(guildId, demoChannels(guildId), demoRoles(guildId));
  return {
    guildId,
    name: meta.name,
    iconUrl: null,
    memberCount: meta.memberCount,
    channels: [...overlay.channels].sort((a, b) => a.position - b.position),
    roles: [...overlay.roles].sort((a, b) => b.position - a.position),
    members: demoMembers(guildId),
    onlineCount: Math.floor(meta.memberCount * 0.18) + 12,
    botPresent: true,
  };
}

export async function liveGuild(guildId: string): Promise<Guild | null> {
  if (!client || !client.isReady()) return null;
  const cached = client.guilds.cache.get(guildId);
  if (cached) return cached;
  const fetched = await client.guilds.fetch(guildId).catch(() => null);
  return fetched ?? null;
}

export function isLive(): boolean {
  return Boolean(client && client.isReady());
}

export async function getGuildResources(guildId: string): Promise<GuildResources | null> {
  if (!isLive()) return demoResources(guildId);
  const guild = await liveGuild(guildId);
  if (!guild) return null;
  if (guild.members.cache.size < Math.min(guild.memberCount, 50)) {
    await guild.members.fetch({ limit: 1000 }).catch(() => undefined);
  }
  const members = Array.from(guild.members.cache.values()).slice(0, 1000).map(mapMember);
  return {
    guildId: guild.id,
    name: guild.name,
    iconUrl: guild.iconURL({ size: 128 }),
    memberCount: guild.memberCount,
    channels: mapChannels(guild),
    roles: mapRoles(guild),
    members,
    onlineCount: guild.members.cache.filter((member) => member.presence && member.presence.status !== 'offline').size || null,
    botPresent: true,
  };
}

export async function getGuildMember(guildId: string, userId: string): Promise<DiscordMember | null> {
  if (!isLive()) return demoMember(guildId, userId);
  const guild = await liveGuild(guildId);
  if (!guild) return null;
  const member = await guild.members.fetch(userId).catch(() => null);
  return member ? mapMember(member) : null;
}

export interface ActionRequest {
  guildId: string;
  action: ModAction;
  targetId: string;
  targetTag: string;
  reason: string;
  durationSeconds: number | null;
}

export interface ActionResult {
  applied: boolean;
  error: string | null;
}

function describeDiscordError(error: unknown): string {
  if (error instanceof DiscordAPIError) {
    const message = error.message || 'Discord API rejected the request';
    return 'Discord API error ' + error.code + ': ' + message;
  }
  if (error instanceof Error) return error.message;
  return 'Unknown Discord error';
}

export async function performAction(input: ActionRequest): Promise<ActionResult> {
  // Demo mode (no live client): simulate success so the audit trail stays realistic.
  if (!isLive()) return { applied: true, error: null };
  const guild = await liveGuild(input.guildId);
  if (!guild) return { applied: false, error: 'The bot is not in that server' };
  const reason = input.reason || 'No reason provided via CrabLouge';
  try {
    switch (input.action) {
      case 'ban':
        await guild.members.ban(input.targetId, { reason });
        break;
      case 'unban':
        await guild.bans.remove(input.targetId, reason);
        break;
      case 'kick': {
        const member = await guild.members.fetch(input.targetId).catch(() => null);
        if (!member) return { applied: false, error: 'That member is not in the server' };
        await member.kick(reason);
        break;
      }
      case 'timeout': {
        const member = await guild.members.fetch(input.targetId).catch(() => null);
        if (!member) return { applied: false, error: 'That member is not in the server' };
        const durationMs = Math.min((input.durationSeconds || 600) * 1000, PERMANENT_TIMEOUT_MS);
        await member.timeout(durationMs, reason);
        break;
      }
      case 'untimeout': {
        const member = await guild.members.fetch(input.targetId).catch(() => null);
        if (!member) return { applied: false, error: 'That member is not in the server' };
        await member.timeout(null, reason);
        break;
      }
      case 'warn':
        break;
      default:
        return { applied: false, error: 'Unsupported action' };
    }
    return { applied: true, error: null };
  } catch (error) {
    return { applied: false, error: describeDiscordError(error) };
  }
}

function formatDuration(seconds: number): string {
  if (seconds % 86400 === 0) return (seconds / 86400) + 'd';
  if (seconds % 3600 === 0) return (seconds / 3600) + 'h';
  if (seconds % 60 === 0) return (seconds / 60) + 'm';
  return seconds + 's';
}

export async function notifyMember(guildId: string, userId: string, action: ModAction, reason: string, durationSeconds: number | null): Promise<void> {
  if (!isLive()) return;
  const guild = await liveGuild(guildId);
  if (!guild) return;
  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member) return;
  const verb = action === 'timeout' ? 'timed out' : action === 'ban' ? 'banned' : action === 'kick' ? 'kicked' : 'warned';
  const duration = durationSeconds ? ' for ' + formatDuration(durationSeconds) : '';
  const line = 'You were **' + verb + '** in **' + guild.name + '**' + duration + '.' + (reason ? '\nReason: ' + reason : '');
  await member.send({ content: line }).catch(() => undefined);
}

async function sendLog(guildId: string, content: string): Promise<void> {
  if (!isLive()) return;
  const guild = await liveGuild(guildId);
  if (!guild) return;
  const settings = getSettings(guildId);
  const channelId = settings.loggingChannelId;
  if (!channelId) return;
  const channel = guild.channels.cache.get(channelId);
  if (!channel || !channel.isTextBased() || channel.isDMBased()) return;
  await channel.send({ content, allowedMentions: { parse: [] } }).catch(() => undefined);
}

function renderTemplate(template: string, values: { user: string; server: string; memberCount: string }): string {
  return template
    .split('{user}').join(values.user)
    .split('{server}').join(values.server)
    .split('{memberCount}').join(values.memberCount)
    .split('{count}').join(values.memberCount);
}

async function runWelcome(guild: Guild, member: GuildMember): Promise<void> {
  const automations = enabledAutomations(guild.id, 'welcome');
  for (const automation of automations) {
    const cfg = automation.config;
    if (cfg.type !== 'welcome' || !cfg.channelId) continue;
    const channel = guild.channels.cache.get(cfg.channelId);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) continue;
    const values = { user: member.user.globalName || member.user.username, server: guild.name, memberCount: String(guild.memberCount) };
    const text = renderTemplate(cfg.message || 'Welcome {user}!', values);
    await channel.send({ content: text, allowedMentions: { parse: cfg.embed ? [] : ['users'] } }).catch(() => undefined);
    markAutomationTriggered(automation.id);
    if (cfg.dm) {
      await member.send({ content: text, allowedMentions: { parse: [] } }).catch(() => undefined);
    }
  }
}

async function runAutorole(guild: Guild, member: GuildMember): Promise<void> {
  const automations = enabledAutomations(guild.id, 'autorole');
  for (const automation of automations) {
    const cfg = automation.config;
    if (cfg.type !== 'autorole') continue;
    const roleIds = cfg.roleIds.filter((id) => guild.roles.cache.has(id));
    if (roleIds.length === 0) continue;
    const apply = async (): Promise<void> => {
      await member.roles.add(roleIds, 'CrabLouge autorole').catch(() => undefined);
      markAutomationTriggered(automation.id);
    };
    const delay = Math.min(cfg.delaySeconds || 0, 3600);
    if (delay > 0) setTimeout(() => { void apply(); }, delay * 1000);
    else await apply();
  }
}

async function runAutoresponders(guildId: string, content: string, send: (text: string) => Promise<unknown>): Promise<void> {
  const automations = enabledAutomations(guildId, 'autoresponder');
  const normalized = content.trim().toLowerCase();
  for (const automation of automations) {
    const cfg = automation.config;
    if (cfg.type !== 'autoresponder') continue;
    const trigger = cfg.trigger.toLowerCase();
    const matched = cfg.match === 'exact'
      ? normalized === trigger
      : cfg.match === 'starts'
        ? normalized.startsWith(trigger)
        : normalized.includes(trigger);
    if (!matched) continue;
    markAutomationTriggered(automation.id);
    await send(cfg.response).catch(() => undefined);
  }
}

function parseDuration(input: string | null): number | null {
  if (!input) return null;
  const match = /^(\d+)(s|m|h|d)$/.exec(input.trim().toLowerCase());
  if (!match) return null;
  const value = Number(match[1]);
  const unit = match[2];
  const factor = unit === 's' ? 1 : unit === 'm' ? 60 : unit === 'h' ? 3600 : 86400;
  return value * factor;
}

async function registerCommands(readyClient: Client): Promise<void> {
  if (!readyClient.application) return;
  const commands = buildCommands();
  if (config.discord.devGuildId) {
    const guild = await readyClient.guilds.fetch(config.discord.devGuildId).catch(() => null);
    if (guild) {
      await guild.commands.set(commands).catch((error) => console.warn('[bot] guild command registration failed:', error));
      return;
    }
  }
  await readyClient.application.commands.set(commands).catch((error) => console.warn('[bot] command registration failed:', error));
}

function canUseModeration(interaction: ChatInputCommandInteraction): boolean {
  if (!interaction.inCachedGuild()) return false;
  return interaction.member.permissions.has(PermissionFlagsBits.Administrator)
    || interaction.member.permissions.has(PermissionFlagsBits.ModerateMembers);
}

async function handleMod(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.inCachedGuild()) {
    await interaction.reply({ content: 'Use this command inside a server.', flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const guild = interaction.guild;
  const actor = interaction.member;
  const actorTag = actor.user.globalName || actor.user.username;
  if (!canUseModeration(interaction)) {
    await interaction.editReply('You need the Moderate Members permission for that.');
    return;
  }

  if (interaction.options.getSubcommand() === 'history') {
    const target = interaction.options.getUser('user', true);
    const current = activeTimeoutCase(guild.id, target.id);
    if (!current) {
      await interaction.editReply('No active timeout for ' + target.username + '. Open the CrabLouge panel for the full case history.');
      return;
    }
    const until = current.expiresAt ? '<t:' + Math.floor(new Date(current.expiresAt).getTime() / 1000) + ':R>' : 'soon';
    await interaction.editReply(target.username + ' has an active timeout (case #' + current.id + ') that expires ' + until + '.');
    return;
  }

  const actionName = interaction.options.getSubcommand() as 'ban' | 'kick' | 'timeout' | 'warn';
  const target = interaction.options.getUser('user', true);
  const reason = interaction.options.getString('reason') || '';
  const settings = getSettings(guild.id);
  if (settings.requireReason && !reason && actionName !== 'warn') {
    await interaction.editReply('A reason is required for that action. Add the reason option and try again.');
    return;
  }
  const duration = actionName === 'timeout' ? parseDuration(interaction.options.getString('duration')) || 600 : null;
  const member = await guild.members.fetch(target.id).catch(() => null);
  if (!member) {
    await interaction.editReply(target.username + ' is not in this server.');
    return;
  }

  const result = await performAction({
    guildId: guild.id,
    action: actionName,
    targetId: target.id,
    targetTag: target.username,
    reason,
    durationSeconds: duration,
  });
  createCase({
    guildId: guild.id,
    action: actionName,
    targetId: target.id,
    targetTag: target.username,
    targetAvatarUrl: target.displayAvatarURL({ size: 64 }),
    moderatorId: actor.id,
    moderatorTag: actorTag,
    reason: reason || 'No reason provided',
    durationSeconds: duration,
    source: 'discord',
    applied: result.applied,
    error: result.error,
  });
  writeAudit({
    guildId: guild.id,
    actorId: actor.id,
    actorTag,
    action: 'moderation.' + actionName,
    target: target.username,
    detail: reason || 'no reason',
  });
  bumpActivity(guild.id, 'cases');
  await sendLog(guild.id, '**' + actionName.toUpperCase() + '** ' + target.username + ' by ' + actorTag + (reason ? ' - ' + reason : ''));
  await interaction.editReply(
    result.applied
      ? target.username + ' -> ' + actionName + ' applied. Case logged in CrabLouge.'
      : 'Action failed: ' + result.error,
  );
}

/** Deadline for /summarize: the provider's own timeout plus room for message fetching. */
function summarizeTimeoutMs(): number {
  return config.summary.requestTimeoutMs + 15_000;
}

/** Shared cooldown so a channel cannot be summarised repeatedly by one user. */
const summaryCooldowns = new Map<string, number>();
const SUMMARY_COOLDOWN_MS = 30_000;

async function handleSummarize(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.inGuild()) {
    await interaction.reply({ content: 'Run this inside a text channel in a server.', flags: MessageFlags.Ephemeral });
    return;
  }
  const channel = interaction.channel;
  if (!channel || !channel.isTextBased() || channel.isDMBased()) {
    await interaction.reply({ content: 'This command only works in server text channels.', flags: MessageFlags.Ephemeral });
    return;
  }
  if (!isAllowedChannel(channel.id)) {
    await interaction.reply({
      content: 'Summaries are limited to specific channels on this server.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const requested = parseMessageCount(interaction.options.getInteger('messages') ?? 20);
  const isPrivate = interaction.options.getBoolean('private') ?? false;

  const cooldownKey = interaction.guildId + ':' + channel.id;
  const last = summaryCooldowns.get(cooldownKey) ?? 0;
  if (Date.now() - last < SUMMARY_COOLDOWN_MS) {
    const wait = Math.ceil((SUMMARY_COOLDOWN_MS - (Date.now() - last)) / 1000);
    await interaction.reply({ content: 'Slow down - try again in ' + wait + 's.', flags: MessageFlags.Ephemeral });
    return;
  }
  summaryCooldowns.set(cooldownKey, Date.now());

  await interaction.deferReply({ flags: isPrivate ? MessageFlags.Ephemeral : undefined });

  try {
    const { messages, reachedStart } = await collectMessages(channel, interaction.id, requested);
    if (messages.length < SUMMARY_LIMITS.min) {
      await interaction.editReply({
        content: 'Not enough readable messages above this command (need at least ' + SUMMARY_LIMITS.min + (reachedStart ? ' before the channel start' : '') + ').',
      });
      return;
    }

    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), summarizeTimeoutMs()));
    const result = await Promise.race([
      summarize(messages, reachedStart, { channelName: channel.name, guildName: interaction.guild?.name }),
      timeout,
    ]);
    if (!result) {
      await interaction.editReply('The summarizer took too long. Try again with fewer messages.');
      return;
    }
    if (result.aiError) {
      // The provider failed; the offline engine answered, and the reply must say so.
      console.warn('[bot] /summarize fell back to the offline engine:', result.aiError);
    }

    await interaction.editReply({ embeds: [buildSummaryEmbed(result)], allowedMentions: { parse: [] } });
  } catch (error) {
    console.error('[bot] summarize failed:', error);
    await interaction
      .editReply('Could not summarise this channel: ' + (error instanceof Error ? error.message : 'unknown error'))
      .catch(() => undefined);
  }
}

/** Deadline for /draw: the OurTarot draw plus the provider's timeout, with margin. */
function drawTimeoutMs(): number {
  return config.summary.requestTimeoutMs + 20_000;
}

/** Discord caps one embed field at 1024 characters; long readings are split on paragraph edges. */
function interpretationFields(text: string, copy: ReadingText): { name: string; value: string }[] {
  return splitForFields(text).map((value, index) => ({
    name: index === 0 ? copy.interpretation : copy.interpretationCont,
    value,
  }));
}

async function handleDraw(interaction: ChatInputCommandInteraction): Promise<void> {
  const spreadKey = interaction.options.getString('spread') ?? 'three';
  const spread = spreadByKey(spreadKey) ?? SPREADS[1]!;
  const question = interaction.options.getString('question')?.trim() ?? '';
  const isPrivate = interaction.options.getBoolean('private') ?? false;
  const settings = tarotSettings();

  // Thai by default (OURTAROT_LANGUAGE / settings.tarot.language switch it).
  const language = readingLanguage();

  // Reversals: the option wins when given, otherwise the configured default applies.
  // The rate is a percentage in Discord (0-100) and a fraction on the API (0..1).
  const reversedEnabled = interaction.options.getBoolean('reversed') ?? settings.reversedEnabled;
  const ratePercent = interaction.options.getInteger('rate');
  const reversedRate = ratePercent === null ? settings.reversedRate : ratePercent / 100;

  await interaction.deferReply({ flags: isPrivate ? MessageFlags.Ephemeral : undefined });

  try {
    const cards = await drawCards({ count: spread.count, reversedEnabled, reversedRate });
    const copy = readingText(language);

    // A whole-deck read is a full description, not a 78-point interpretation: the model gets
    // the cards and is asked for the shape of the deck instead of a paragraph per card.
    const interpretation = await Promise.race([
      interpretReading(spread, cards, question, language),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), drawTimeoutMs())),
    ]);

    const embed = new EmbedBuilder()
      .setTitle(copy.title + spreadLabel(spread, language))
      .setColor(0x8f6bff)
      .setDescription(renderReading(spread, cards, language));

    if (question) embed.addFields({ name: copy.question, value: question.slice(0, 200) });
    if (interpretation?.text) embed.addFields(interpretationFields(interpretation.text, copy));

    // The orientation mix is part of the reading, and reversals are opt-in on the API,
    // so the reply always states which mode produced these cards.
    const reversedCount = cards.filter((card) => card.reversed).length;
    embed.addFields({
      name: copy.cardsHeader,
      value: copy.cardCount(cards.length, reversedCount, reversedEnabled ? reversedRate : null),
    });

    // Never present a fallback reading as an AI one.
    if (!interpretation) {
      console.warn('[bot] /draw interpretation timed out after ' + drawTimeoutMs() + 'ms');
      embed.setFooter({ text: copy.footerTimeout });
    } else if (interpretation.aiError) {
      console.warn('[bot] /draw fell back to the built-in meanings:', interpretation.aiError);
      embed.setFooter({ text: copy.footerLocalBecauseAiFailed });
    } else if (interpretation.engine === 'local') {
      embed.setFooter({ text: copy.footerLocal });
    } else {
      embed.setFooter({ text: copy.footerAi + (config.summary.model || 'AI') });
    }

    await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
    console.log(
      '[bot] /draw ' + interaction.user.username + ' -> ' + readingSignature(cards) +
        ' (' + (interpretation ? interpretation.engine : 'timeout') + ', ' + language +
        ', reversed ' + reversedCount + '/' + cards.length +
        ', rate ' + (reversedEnabled ? reversedRate : 'off') + ')',
    );
  } catch (error) {
    const message = language === 'th'
      ? error instanceof TarotError
        ? error.code === 'not_configured'
          ? 'คำสั่งดูไพ่ยังไม่ได้ตั้งค่า (ไม่พบ OURTAROT_API_KEY)'
          : error.code === 'rate_limited'
            ? 'ไพ่ถูกเรียกบ่อยเกินไป รออีกสักครู่แล้วลองใหม่'
            : 'ตอนนี้เปิดไพ่ไม่ได้: ' + error.message
        : 'ตอนนี้เปิดไพ่ไม่ได้'
      : error instanceof TarotError
        ? error.code === 'not_configured'
          ? 'Tarot drawing is not configured on this bot (OURTAROT_API_KEY missing).'
          : error.code === 'rate_limited'
            ? 'The cards are being asked for too often - try again in a minute.'
            : 'The cards are unavailable right now: ' + error.message
        : 'The cards are unavailable right now.';
    console.error('[bot] /draw failed:', error instanceof Error ? error.message : error);
    await interaction.editReply(message).catch(() => undefined);
  }
}

async function handleInteraction(interaction: Interaction): Promise<void> {
  if (!interaction.isChatInputCommand()) return;
  if (interaction.commandName === 'mod') {
    await handleMod(interaction);
    return;
  }
  if (interaction.commandName === 'summarize') {
    await handleSummarize(interaction);
    return;
  }
  if (interaction.commandName === 'draw') {
    await handleDraw(interaction);
    return;
  }
  if (interaction.commandName === 'crab') {
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setLabel('Open the panel').setStyle(ButtonStyle.Link).setURL(config.publicUrl),
    );
    await interaction.reply({
      content: 'CrabLouge keeps the moderation log, automations and settings for **' + (interaction.guild ? interaction.guild.name : 'this server') + '** in one panel.',
      components: [row],
      flags: MessageFlags.Ephemeral,
    });
  }
}

async function wireEvents(readyClient: Client): Promise<void> {
  readyClient.on(Events.GuildMemberAdd, (member) => {
    void (async () => {
      bumpActivity(member.guild.id, 'joins');
      const settings = getSettings(member.guild.id);
      if (settings.loggingEnabled && settings.loggingEvents.includes('member_join')) {
        await sendLog(member.guild.id, '**Join** ' + member.user.username + ' (' + member.id + ')');
      }
      if (settings.welcomeEnabled) await runWelcome(member.guild, member);
      if (settings.autoroleEnabled) await runAutorole(member.guild, member);
    })().catch((error) => console.error('[bot] member join handler failed:', error));
  });
  readyClient.on(Events.GuildMemberRemove, (member) => {
    void (async () => {
      bumpActivity(member.guild.id, 'leaves');
      const settings = getSettings(member.guild.id);
      if (settings.loggingEnabled && settings.loggingEvents.includes('member_leave')) {
        await sendLog(member.guild.id, '**Leave** ' + member.user.username + ' (' + member.id + ')');
      }
    })().catch((error) => console.error('[bot] member leave handler failed:', error));
  });
  readyClient.on(Events.MessageCreate, (message) => {
    if (!message.inGuild() || message.author.bot) return;
    bumpActivity(message.guildId, 'messages');
    void runAutoresponders(message.guildId, message.content, (text) =>
      message.reply({ content: text, allowedMentions: { parse: [] } }),
    ).catch(() => undefined);
  });
  readyClient.on(Events.MessageDelete, (message) => {
    void (async () => {
      const guildId = message.guildId;
      if (!guildId) return;
      const settings = getSettings(guildId);
      if (!settings.loggingEnabled || !settings.loggingEvents.includes('message_delete')) return;
      const author = message.author ? message.author.username : 'unknown author';
      const channelName = message.channel && 'name' in message.channel ? message.channel.name : 'unknown';
      await sendLog(guildId, '**Delete** ' + author + ' in #' + channelName);
    })().catch(() => undefined);
  });
  readyClient.on(Events.MessageUpdate, (_oldMessage, newMessage) => {
    void (async () => {
      if (!newMessage.inGuild() || (newMessage.author && newMessage.author.bot)) return;
      const settings = getSettings(newMessage.guildId);
      if (!settings.loggingEnabled || !settings.loggingEvents.includes('message_edit')) return;
      const author = newMessage.author ? newMessage.author.username : 'unknown';
      const channelName = 'name' in newMessage.channel ? newMessage.channel.name : 'unknown';
      await sendLog(newMessage.guildId, '**Edit** ' + author + ' in #' + channelName);
    })().catch(() => undefined);
  });
  readyClient.on(Events.MessageReactionAdd, (reaction, user) => {
    void handleReactionEvent(reaction, user, true).catch((error) => console.error('[bot] reaction add failed:', error));
  });
  readyClient.on(Events.MessageReactionRemove, (reaction, user) => {
    void handleReactionEvent(reaction, user, false).catch((error) => console.error('[bot] reaction remove failed:', error));
  });
  readyClient.on(Events.InteractionCreate, (interaction) => {
    void handleInteraction(interaction).catch((error) => console.error('[bot] interaction failed:', error));
  });
  readyClient.on(Events.Error, (error) => {
    state.lastError = error.message;
    console.error('[bot] error:', error.message);
  });
}

export async function startBot(): Promise<void> {
  if (!config.discord.botToken) {
    if (!config.demoMode) state.lastError = 'DISCORD_BOT_TOKEN is not set';
    return;
  }
  if (client) return;
  const instance = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.GuildModeration,
      GatewayIntentBits.GuildMessageReactions,
    ],
    partials: [Partials.GuildMember, Partials.Channel, Partials.Message, Partials.Reaction, Partials.User],
  });
  client = instance;
  await wireEvents(instance);

  instance.on(Events.ClientReady, (ready) => {
    void (async () => {
      state.connected = true;
      state.tag = ready.user.tag;
      state.avatarUrl = ready.user.displayAvatarURL({ size: 128 });
      state.applicationId = ready.user.id;
      state.guildCount = ready.guilds.cache.size;
      state.startedAt = new Date().toISOString();
      state.readyAt = new Date().toISOString();
      state.lastError = null;
      lastHeartbeat = Date.now();
      await registerCommands(ready);
      console.log('[bot] online as ' + ready.user.tag + ' in ' + ready.guilds.cache.size + ' server(s)');
    })().catch((error) => console.error('[bot] ready handler failed:', error));
  });
  instance.on(Events.ShardDisconnect, (event) => {
    state.connected = false;
    state.lastError = 'Disconnected (code ' + event.code + ')';
  });
  instance.on(Events.ShardReconnecting, () => {
    state.connected = true;
  });

  const heartbeat = setInterval(() => {
    lastHeartbeat = Date.now();
    state.latencyMs = client && client.isReady() ? Math.max(1, Math.round(client.ws.ping)) : null;
    if (client && client.isReady()) state.guildCount = client.guilds.cache.size;
  }, 15000);
  heartbeat.unref();

  try {
    await instance.login(config.discord.botToken);
  } catch (error) {
    state.connected = false;
    state.lastError = error instanceof Error ? error.message : 'Login failed';
    console.error('[bot] login failed:', state.lastError);
  }
}

export async function stopBot(): Promise<void> {
  if (!client) return;
  await client.destroy();
  client = null;
  state.connected = false;
}

export function botGuildIds(): string[] {
  if (!client || !client.isReady()) return [];
  return Array.from(client.guilds.cache.keys());
}

export function botStatusSnapshot(): { state: BotState; uptimeSeconds: number; lastHeartbeatAgeSec: number } {
  const startedAt = state.startedAt ? new Date(state.startedAt).getTime() : null;
  const uptimeSeconds = startedAt ? Math.max(0, Math.floor((Date.now() - startedAt) / 1000)) : 0;
  return { state, uptimeSeconds, lastHeartbeatAgeSec: Math.floor((Date.now() - lastHeartbeat) / 1000) };
}