import { config } from "../config.js";
import { forbidden, notFound, unavailable } from "../lib/http.js";
import type { DiscordGuild } from "../auth/discord.js";
import { canManage, fetchUserGuilds, guildIconUrl } from "../auth/discord.js";
import type { StoredSession } from "../auth/session.js";
import type { GuildResources } from "../bot.js";
import { botGuildIds, getGuildResources, isLive } from "../bot.js";
import { DEMO_GUILDS } from "../demo/fixtures.js";
import { getGuildRow, upsertGuild } from "../db/repos.js";
import { isLocalSession } from "../auth/local.js";
export { isLocalSession };
import type { GuildSummary } from "../../shared/types.js";

/** In demo mode all sample servers behave as fully manageable. */
function demoGuilds(): DiscordGuild[] {
  return DEMO_GUILDS.map((guild) => ({
    id: guild.id,
    name: guild.name,
    icon: null,
    owner: true,
    permissions: "2147483647",
  }));
}

/** Servers the bot itself is in, as plain guild records (used for local sessions). */
export function botGuildsAsDiscordGuilds(): DiscordGuild[] {
  return botGuildIds().map((id) => ({
    id,
    name: getGuildRow(id)?.name ?? "Discord server",
    icon: null,
    owner: false,
    // A local operator is trusted with everything the bot can do, so report full permissions.
    permissions: "2147483647",
  }));
}

export async function listUserGuilds(session: StoredSession): Promise<GuildSummary[]> {
  // Local logins (password mode / trust mode) manage everything the bot can reach.
  if (isLocalSession(session)) {
    if (!isLive()) {
      return demoGuilds()
        .map((guild) => ({
          id: guild.id,
          name: guild.name,
          iconUrl: null,
          memberCount: getGuildRow(guild.id)?.member_count ?? 0,
          owner: true,
          botPresent: true,
          manageable: true,
          configuredAt: getGuildRow(guild.id)?.joined_at ?? null,
          readOnly: false,
        }))
        .sort((a, b) => b.memberCount - a.memberCount);
    }
    const guilds = botGuildsAsDiscordGuilds();
    const summaries: GuildSummary[] = [];
    for (const guild of guilds) {
      const resources = await getGuildResources(guild.id);
      if (!resources) continue;
      upsertGuild({
        id: guild.id,
        name: resources.name,
        iconUrl: null,
        ownerId: null,
        memberCount: resources.memberCount,
        botPresent: true,
      });
      const row = getGuildRow(guild.id);
      summaries.push({
        id: guild.id,
        name: resources.name,
        iconUrl: resources.iconUrl,
        memberCount: resources.memberCount,
        owner: false,
        botPresent: true,
        manageable: true,
        configuredAt: row?.joined_at ?? null,
        readOnly: false,
      });
    }
    return summaries.sort((a, b) => b.memberCount - a.memberCount);
  }

  let guilds: DiscordGuild[];
  if (session.demo || !session.accessToken || !config.oauthConfigured) {
    if (session.demo) guilds = demoGuilds();
    else throw unavailable("Sign in again - the session has no Discord access token");
  } else {
    guilds = await fetchUserGuilds(session.accessToken);
  }

  const botIds = new Set(botGuildIds());
  const rows = new Map<string, string | null>();
  const summaries: GuildSummary[] = [];

  for (const guild of guilds) {
    const manageable = canManage(guild.permissions);
    if (!manageable && !isLive() && !session.demo) continue;
    const existing = getGuildRow(guild.id);
    const botPresent = session.demo ? true : botIds.has(guild.id);
    if (manageable) {
      const resources = await getGuildResources(guild.id);
      if (resources) {
        upsertGuild({
          id: guild.id,
          name: guild.name,
          iconUrl: guildIconUrl(guild.id, guild.icon),
          ownerId: null,
          memberCount: resources.memberCount,
          botPresent,
        });
      }
    }
    rows.set(guild.id, existing?.joined_at ?? null);
    summaries.push({
      id: guild.id,
      name: guild.name,
      iconUrl: session.demo ? null : guildIconUrl(guild.id, guild.icon),
      memberCount: existing?.member_count ?? 0,
      owner: guild.owner,
      botPresent,
      manageable,
      configuredAt: existing?.joined_at ?? null,
      readOnly: !manageable,
    });
  }

  return summaries.sort((a, b) => b.memberCount - a.memberCount);
}

export async function requireGuildAccess(session: StoredSession, guildId: string): Promise<GuildResources> {
  // Local logins trust the bot: anything the bot can see is fair game.
  if (isLocalSession(session)) {
    if (!session.demo && !botGuildIds().includes(guildId)) throw notFound("The bot is not in that server");
    const resources = await getGuildResources(guildId);
    if (!resources) throw notFound(session.demo ? "That server is not part of the demo data" : "The bot is not in that server");
    upsertGuild({
      id: guildId,
      name: resources.name,
      iconUrl: resources.iconUrl,
      ownerId: null,
      memberCount: resources.memberCount,
      botPresent: true,
    });
    return resources;
  }

  if (session.demo) {
    const resources = await getGuildResources(guildId);
    if (!resources) throw notFound("That server is not part of the demo data");
    const existing = getGuildRow(guildId);
    upsertGuild({
      id: guildId,
      name: resources.name,
      iconUrl: null,
      ownerId: null,
      memberCount: resources.memberCount,
      botPresent: true,
    });
    return resources;
  }

  if (!session.accessToken) throw unavailable("Sign in again - the session has no Discord access token");
  const guilds = await fetchUserGuilds(session.accessToken);
  const guild = guilds.find((entry) => entry.id === guildId);
  if (!guild) throw forbidden("You are not a member of that server");
  if (!canManage(guild.permissions)) throw forbidden("You need the Manage Server permission for that server");
  const resources = await getGuildResources(guildId);
  if (!resources) throw notFound("The bot is not in that server yet");
  upsertGuild({
    id: guildId,
    name: resources.name,
    iconUrl: guildIconUrl(guild.id, guild.icon),
    ownerId: guild.owner ? session.userId : null,
    memberCount: resources.memberCount,
    botPresent: true,
  });
  return resources;
}
