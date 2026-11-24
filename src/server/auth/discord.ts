import { config } from "../config.js";
import { unavailable } from "../lib/http.js";

export interface DiscordUser {
  id: string;
  username: string;
  global_name: string | null;
  discriminator: string;
  avatar: string | null;
  bot?: boolean;
}

export interface DiscordGuild {
  id: string;
  name: string;
  icon: string | null;
  owner: boolean;
  permissions: string;
  features?: string[];
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
  scope: string;
}

const API = "https://discord.com/api/v10";

export function avatarUrl(userId: string, avatarHash: string | null): string | null {
  if (!avatarHash) return null;
  const ext = avatarHash.startsWith("a_") ? "gif" : "png";
  return `https://cdn.discordapp.com/avatars/${userId}/${avatarHash}.${ext}?size=128`;
}

export function guildIconUrl(guildId: string, iconHash: string | null): string | null {
  if (!iconHash) return null;
  const ext = iconHash.startsWith("a_") ? "gif" : "png";
  return `https://cdn.discordapp.com/icons/${guildId}/${iconHash}.${ext}?size=128`;
}

async function discordFetch<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(API + path, init);
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw unavailable(`Discord API ${response.status} on ${path}`, body.slice(0, 300) || undefined);
  }
  return (await response.json()) as T;
}

export async function exchangeCode(code: string): Promise<TokenResponse> {
  if (!config.oauthConfigured) throw unavailable("Discord OAuth is not configured");
  const body = new URLSearchParams({
    client_id: config.discord.clientId,
    client_secret: config.discord.clientSecret,
    grant_type: "authorization_code",
    code,
    redirect_uri: config.discord.redirectUri,
  });
  return discordFetch<TokenResponse>("/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
}

export async function refreshToken(token: string): Promise<TokenResponse> {
  const body = new URLSearchParams({
    client_id: config.discord.clientId,
    client_secret: config.discord.clientSecret,
    grant_type: "refresh_token",
    refresh_token: token,
  });
  return discordFetch<TokenResponse>("/oauth2/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
}

export async function fetchMe(accessToken: string): Promise<DiscordUser> {
  return discordFetch<DiscordUser>("/users/@me", {
    headers: { authorization: "Bearer " + accessToken },
  });
}

export async function fetchUserGuilds(accessToken: string): Promise<DiscordGuild[]> {
  return discordFetch<DiscordGuild[]>("/users/@me/guilds", {
    headers: { authorization: "Bearer " + accessToken },
  });
}

/** MANAGE_GUILD (0x20) or ADMINISTRATOR (0x8). */
export function canManage(permissions: string): boolean {
  try {
    const bits = BigInt(permissions);
    return (bits & BigInt(0x20)) !== BigInt(0) || (bits & BigInt(0x8)) !== BigInt(0);
  } catch {
    return false;
  }
}
