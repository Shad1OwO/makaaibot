import "dotenv/config";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";

function bool(value: string | undefined, fallback = false): boolean {
  if (value === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

function trimValue(value: string | undefined): string {
  return (value ?? "").trim();
}

const rootDir = process.cwd();
const databasePath = path.resolve(rootDir, trimValue(process.env.DATABASE_PATH) || ".data/crablouge.db");
const clientId = trimValue(process.env.DISCORD_CLIENT_ID);
const clientSecret = trimValue(process.env.DISCORD_CLIENT_SECRET);
const botToken = trimValue(process.env.DISCORD_BOT_TOKEN);

const oauthConfigured = Boolean(clientId && clientSecret);
const panelPassword = trimValue(process.env.PANEL_PASSWORD);
const trustLocal = bool(process.env.PANEL_TRUST_LOCAL);
const trustAllowRemote = bool(process.env.PANEL_TRUST_ALLOW_REMOTE);

/**
 * How people prove who they are.
 *  - discord  : OAuth2 sign-in, per-server Manage Server checks (default)
 *  - password : one shared panel password, full access to every server the bot is in
 *  - trust    : no sign-in at all, only from loopback (single-machine installs)
 *  - demo     : no Discord, sample data
 */
const explicitAuthMode = trimValue(process.env.AUTH_MODE).toLowerCase();
const authModeWarnings: string[] = [];
if (
  explicitAuthMode &&
  explicitAuthMode !== "password" &&
  explicitAuthMode !== "trust" &&
  explicitAuthMode !== "discord" &&
  explicitAuthMode !== "demo"
) {
  authModeWarnings.push(
    `AUTH_MODE="${explicitAuthMode}" is not a known mode (use discord, password, trust or demo) - falling back to auto-detect`,
  );
}
if (explicitAuthMode === "password" && !panelPassword) {
  authModeWarnings.push("AUTH_MODE=password is set but PANEL_PASSWORD is empty - the panel would have no usable password");
}
const authMode: "discord" | "password" | "trust" | "demo" =
  explicitAuthMode === "password" || explicitAuthMode === "trust" || explicitAuthMode === "discord" || explicitAuthMode === "demo"
    ? (explicitAuthMode as "discord" | "password" | "trust" | "demo")
    : trustLocal
      ? "trust"
      : panelPassword
        ? "password"
        : oauthConfigured
          ? "discord"
          : "demo";
/* --------------------------------------------------------------- summarizer */

/**
 * Provider settings are read on every call rather than frozen at import, so a running
 * process can be reconfigured (and tests can point at a fake endpoint safely).
 */
export function summarySettings() {
  const apiKey = trimValue(process.env.SUMMARY_API_KEY || "");
  const baseUrl = (trimValue(process.env.SUMMARY_BASE_URL) || "https://api.openai.com/v1").replace(/\/$/, "");
  const maxMessages = Number(trimValue(process.env.SUMMARY_MAX_MESSAGES) || "200") || 200;
  const maxTokens = Number(trimValue(process.env.SUMMARY_MAX_TOKENS) || "2000") || 2000;
  const allowedChannelIds = trimValue(process.env.SUMMARY_ALLOWED_CHANNEL_IDS)
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  return {
    apiKey,
    baseUrl,
    model: trimValue(process.env.SUMMARY_MODEL) || "gpt-4o-mini",
    maxMessages: Math.min(500, Math.max(10, maxMessages)),
    maxTokens: Math.min(8000, Math.max(300, maxTokens)),
    allowedChannelIds,
    aiEnabled: Boolean(apiKey),
  };
}

const explicitDemo = process.env.DEMO_MODE === undefined || process.env.DEMO_MODE === ""
  ? null
  : bool(process.env.DEMO_MODE);

/** Demo mode: no live Discord connection, everything is backed by seeded sample data. */
const demoMode = explicitDemo ?? !oauthConfigured;

const sessionSecret =
  trimValue(process.env.SESSION_SECRET) ||
  randomBytes(32).toString("hex");

export const config = {
  rootDir,
  port: Number(trimValue(process.env.PORT) || 4310),
  publicUrl: trimValue(process.env.PUBLIC_URL) || "http://localhost:5180",
  databasePath,
  sessionSecret,
  sessionSecretGenerated: !trimValue(process.env.SESSION_SECRET),
  secureCookies: bool(process.env.SECURE_COOKIES),
  isProduction: process.env.NODE_ENV === "production",
  demoMode,
  oauthConfigured,
  authMode,
  panelPassword,
  trustAllowRemote,
  authModeWarnings,
  /** True when a shared password guards the panel. */
  passwordMode: authMode === "password" && Boolean(panelPassword),
  /** True when the panel is open without any sign-in (loopback only). */
  trustMode: authMode === "trust",
  discord: {
    clientId,
    clientSecret,
    botToken,
    redirectUri: trimValue(process.env.DISCORD_REDIRECT_URI) || "http://localhost:4310/auth/discord/callback",
    devGuildId: trimValue(process.env.DISCORD_DEV_GUILD_ID) || null,
  },
  /** Live view of the /summarize provider settings (see summarySettings()). */
  get summary() {
    return summarySettings();
  },
  webDist: path.resolve(rootDir, "dist/web"),
  version: "0.1.0",
};

export const webDistExists = () => existsSync(path.join(config.webDist, "index.html"));

export function inviteUrl(): string | null {
  if (!config.discord.clientId) return null;
  // ViewChannel, ViewAuditLog, ManageRoles, KickMembers, BanMembers, ModerateMembers, SendMessages, EmbedLinks, ReadMessageHistory, ManageMessages
  const permissions = "1099780156550";
  const scopes = "bot%20applications.commands";
  return `https://discord.com/oauth2/authorize?client_id=${config.discord.clientId}&permissions=${permissions}&scope=${scopes}`;
}
