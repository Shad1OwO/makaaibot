import "dotenv/config";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { loadSettings } from "./settings.js";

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

/* ------------------------------------------------------------------- tarot */

export interface TarotSettings {
  /** Full endpoint URL, e.g. https://ourtarot.vercel.app/api/draw. */
  apiUrl: string;
  apiKey: string;
  enabled: boolean;
  /** Language for card names, positions and the interpretation: th (default) or en. */
  language: "th" | "en";
  /** Whether drawn cards may be reversed by default. */
  reversedEnabled: boolean;
  /** Chance (0..1) that a card is reversed when reversals are on. */
  reversedRate: number;
}

/**
 * Resolve the draw endpoint.
 *
 * The API is documented with a full URL (https://ourtarot.vercel.app/api/draw) but older
 * installs only set the host. Both forms are accepted so a .env written either way works.
 */
function resolveTarotUrl(raw: string): string {
  const value = raw.trim().replace(/\/$/, "");
  if (!value) return "https://ourtarot.vercel.app/api/draw";
  return value.endsWith("/api/draw") ? value : value + "/api/draw";
}

/** /draw settings, resolved per call so .env edits apply without a rebuild. */
export function tarotSettings(): TarotSettings {
  const file = loadSettings(rootDir).tarot ?? {};
  const apiKey = (process.env.OURTAROT_API_KEY ?? "").trim();
  const apiUrl = resolveTarotUrl(
    process.env.OURTAROT_API_URL ?? process.env.OURTAROT_API_BASE_URL ?? "",
  );

  const raw = (trimValue(process.env.OURTAROT_LANGUAGE) || String(file.language ?? "")).trim().toLowerCase();
  // Thai is the default: the bot was built for a Thai-speaking server, and an unset value
  // must not silently switch to English.
  const language: "th" | "en" = raw === "en" || raw === "english" ? "en" : "th";

  // Reversals are on by default: the API only flips cards when asked, and a deck that can
  // never be reversed is not a tarot reading. Setting 0 turns them off entirely.
  const rawReversed = trimValue(process.env.OURTAROT_REVERSED_ENABLED) || String(file.reversedEnabled ?? "");
  const reversedEnabled = rawReversed === "" ? true : ["1", "true", "yes", "on"].includes(rawReversed.trim().toLowerCase());
  const rawRate = num(trimValue(process.env.OURTAROT_REVERSED_RATE)) ?? num(file.reversedRate);
  const reversedRate = Math.min(1, Math.max(0, rawRate ?? 0.5));

  return { apiUrl, apiKey, enabled: Boolean(apiKey), language, reversedEnabled, reversedRate };
}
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

/** Which wire format and endpoint backs the AI features. */
export type AiProvider = "openai" | "gemini";

/**
 * Misconfigurations worth saying out loud at boot.
 *
 * A silent fallback would leave the operator believing Gemini is answering when it is not,
 * which is exactly the kind of quiet wrong result this project avoids elsewhere.
 */
export const aiProviderWarnings: string[] = [];

/**
 * Provider settings are read on every call rather than frozen at import, so a running
 * process can be reconfigured (and tests can point at a fake endpoint safely).
 */
export interface SummarizerSettings {
  /** "openai" = any OpenAI-compatible /chat/completions endpoint; "gemini" = Google's generateContent. */
  provider: AiProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
  /** Tokens reserved for hidden reasoning. 0 means "let the provider decide". */
  thinkingBudget: number;
  /** Tokens reserved for the visible answer. */
  answerTokens: number;
  /** Sum sent to the provider as max_tokens. */
  maxTokens: number;
  /** Optional hint some providers honour: minimal | low | medium | high. */
  reasoningEffort: string | null;
  maxMessages: number;
  allowedChannelIds: string[];
  aiEnabled: boolean;
  /** How long one provider request may run before it is aborted. */
  requestTimeoutMs: number;
  /** Where the non-secret values came from, for logs. */
  source: "env" | "settings.json" | "defaults";
}

function num(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = String(value ?? "").trim();
  if (text === "") return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Resolve /summarize provider settings on every call.
 * Precedence: environment variable > settings.json > built-in default.
 * Budgets are split so the hidden thinking cannot eat the answer, which is what made
 * reasoning models return an empty reply.
 */
export function summarySettings(): SummarizerSettings {
  const file = loadSettings(rootDir).summarizer ?? {};
  const envValue = (key: string) => trimValue(process.env[key]);

  // Gemini is picked by an explicit AI_PROVIDER=gemini, by a GEMINI_API_KEY with no
  // SUMMARY_API_KEY, or by a model name that only Gemini serves. Anything else stays on the
  // OpenAI-compatible path it has always used.
  const geminiKey = envValue("GEMINI_API_KEY") || envValue("GOOGLE_API_KEY");
  const requestedProvider = (envValue("AI_PROVIDER") || String(file.provider ?? "")).toLowerCase();
  const openAiModel = envValue("SUMMARY_MODEL") || file.model || "";
  const geminiModel = envValue("GEMINI_MODEL") || (/^gemini[-.]/i.test(openAiModel) ? openAiModel : "");
  // Gemini wins when it is asked for explicitly, when only a Gemini key exists, or when the
  // model name itself is a Gemini one. The OpenAI-compatible path is otherwise untouched, so an
  // existing setup never changes behaviour just by upgrading.
  const wantsGemini =
    requestedProvider === "gemini" ||
    (requestedProvider !== "openai" && (Boolean(geminiModel) || (geminiKey !== "" && envValue("SUMMARY_API_KEY") === "")));
  const provider: AiProvider = wantsGemini && geminiKey ? "gemini" : "openai";

  // Say it once per distinct problem, not on every settings read.
  if (requestedProvider === "gemini" && !geminiKey && !aiProviderWarnings.includes("gemini-no-key")) {
    aiProviderWarnings.push("gemini-no-key");
    aiProviderWarnings.push(
      "AI_PROVIDER=gemini is set but GEMINI_API_KEY is empty - falling back to the OpenAI-compatible provider",
    );
  }
  if (requestedProvider && requestedProvider !== "gemini" && requestedProvider !== "openai" && !aiProviderWarnings.includes("bad-provider")) {
    aiProviderWarnings.push("bad-provider");
    aiProviderWarnings.push('AI_PROVIDER="' + requestedProvider + '" is not a known provider (use openai or gemini) - auto-detecting');
  }

  // Each provider keeps its own base URL: a SUMMARY_BASE_URL pointing at a private OpenAI
  // gateway must never be reused as a Gemini endpoint.
  const openAiBase = envValue("SUMMARY_BASE_URL") || file.baseUrl || "https://api.openai.com/v1";
  const geminiBase = envValue("GEMINI_BASE_URL") || file.geminiBaseUrl || "https://generativelanguage.googleapis.com/v1beta";
  const baseUrl = (provider === "gemini" ? geminiBase : openAiBase).replace(/\/$/, "");
  const model = provider === "gemini" ? geminiModel || "gemini-2.5-flash" : openAiModel || "gpt-4o-mini";
  const apiKey = provider === "gemini" ? geminiKey : envValue("SUMMARY_API_KEY");

  const envThinking = num(envValue("SUMMARY_THINKING_BUDGET"));
  const fileThinking = num(file.thinkingBudget);
  const thinkingBudget = Math.min(16_000, Math.max(0, envThinking ?? fileThinking ?? 0));

  const envAnswer = num(envValue("SUMMARY_ANSWER_TOKENS"));
  const fileAnswer = num(file.answerTokens);
  const legacyMax = num(envValue("SUMMARY_MAX_TOKENS")) ?? num(file.maxTokens);
  const answerTokens = Math.min(16_000, Math.max(128, envAnswer ?? fileAnswer ?? legacyMax ?? 2000));

  const envEffort = (envValue("SUMMARY_REASONING_EFFORT") || file.reasoningEffort || "").toLowerCase();
  const reasoningEffort = ["minimal", "low", "medium", "high"].includes(envEffort) ? envEffort : null;

  const maxMessages = Math.min(500, Math.max(10, num(envValue("SUMMARY_MAX_MESSAGES")) ?? num(file.maxMessages) ?? 200));

  const envChannels = envValue("SUMMARY_ALLOWED_CHANNEL_IDS");
  const allowedChannelIds = envChannels
    ? envChannels.split(",").map((value) => value.trim()).filter(Boolean)
    : (file.allowedChannelIds ?? []).map((value) => String(value).trim()).filter(Boolean);

  const envTimeout = num(envValue("SUMMARY_REQUEST_TIMEOUT_SECONDS"));
  const fileTimeout = num(file.requestTimeoutSeconds);
  // 60s, not 25s: a reasoning model writing seven card paragraphs legitimately takes longer
  // than a one-line summary, and a premature abort looks like a broken command.
  const requestTimeoutMs =
    Math.min(180_000, Math.max(5_000, (envTimeout ?? fileTimeout ?? 60) * 1000));

  // Report which source actually decided the numbers, not merely that env has keys.
  const fromEnv =
    envThinking !== null ||
    envAnswer !== null ||
    Boolean(envValue("SUMMARY_MAX_TOKENS")) ||
    Boolean(envValue("SUMMARY_REASONING_EFFORT")) ||
    Boolean(envValue("SUMMARY_MODEL")) ||
    Boolean(envValue("SUMMARY_BASE_URL")) ||
    Boolean(envValue("SUMMARY_MAX_MESSAGES")) ||
    Boolean(envValue("SUMMARY_ALLOWED_CHANNEL_IDS")) ||
    Boolean(geminiKey) ||
    Boolean(requestedProvider) ||
    envTimeout !== null;
  const fromFile = !fromEnv && Object.keys(file).length > 0;
  const source: SummarizerSettings["source"] = fromEnv ? "env" : fromFile ? "settings.json" : "defaults";

  return {
    provider,
    apiKey,
    baseUrl,
    model,
    thinkingBudget,
    answerTokens,
    maxTokens: Math.min(32_000, thinkingBudget + answerTokens),
    reasoningEffort,
    maxMessages,
    allowedChannelIds,
    aiEnabled: Boolean(apiKey),
    requestTimeoutMs,
    source,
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
