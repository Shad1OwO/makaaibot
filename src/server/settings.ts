import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/** Shape of the optional settings.json file in the project root. */
export interface CrabSettings {
  summarizer?: {
    /** "openai" (default) for any OpenAI-compatible endpoint, or "gemini". */
    provider?: string;
    /** OpenAI-compatible base URL, e.g. https://api.openai.com/v1 */
    baseUrl?: string;
    /** Gemini API base URL, e.g. https://generativelanguage.googleapis.com/v1beta */
    geminiBaseUrl?: string;
    model?: string;
    /** Token budget reserved for hidden reasoning/thinking (0 = provider default). */
    thinkingBudget?: number;
    /** Token budget reserved for the visible answer. */
    answerTokens?: number;
    /** Legacy single knob: total output tokens. Used when the split budgets are absent. */
    maxTokens?: number;
    /** Reasoning effort hint for providers that honour it: minimal | low | medium | high. */
    reasoningEffort?: string;
    /** How many previous messages /summarize may read. */
    maxMessages?: number;
    /** Channel allow-list (ids). */
    allowedChannelIds?: string[];
    /** How long one provider request may run before it is aborted. */
    requestTimeoutSeconds?: number;
  };
  tarot?: {
    /** "th" (default) or "en": language for /draw card names and interpretations. */
    language?: string;
    /** Whether drawn cards may be reversed (default true). */
    reversedEnabled?: boolean;
    /** Chance (0..1) that a card is reversed when reversals are on (default 0.5). */
    reversedRate?: number;
  };
}

let cached: { file: string; mtime: number; value: CrabSettings } | null = null;
let warnedFor: string | null = null;

export function settingsPath(rootDir: string): string {
  const configured = (process.env.CRABLOUGE_SETTINGS_FILE ?? "").trim();
  return path.resolve(rootDir, configured || "settings.json");
}

/**
 * Read settings.json, re-reading only when the file changes so edits apply without a restart.
 * A malformed file is reported once and ignored - a typo must never stop the bot from booting.
 */
export function loadSettings(rootDir: string): CrabSettings {
  const file = settingsPath(rootDir);
  if (!existsSync(file)) {
    cached = { file, mtime: 0, value: {} };
    return cached.value;
}
  let mtime = 0;
  try {
    mtime = statSync(file).mtimeMs;
  } catch {
    return cached?.file === file ? cached.value : {};
  }
  if (cached && cached.file === file && cached.mtime === mtime) return cached.value;

  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as CrabSettings;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("settings.json must contain a JSON object");
    }
    cached = { file, mtime, value: parsed };
    warnedFor = null;
    return parsed;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    if (warnedFor !== file + String(mtime)) {
      console.warn("[settings] ignoring " + path.basename(file) + ": " + detail);
      warnedFor = file + String(mtime);
    }
    cached = { file, mtime, value: {} };
    return cached.value;
  }
}

/** Test/CLI helper: drop the cache so the next load re-reads the file. */
export function resetSettingsCache(): void {
  cached = null;
  warnedFor = null;
}

export const SETTINGS_TEMPLATE: CrabSettings = {
  summarizer: {
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    thinkingBudget: 0,
    answerTokens: 2000,
    reasoningEffort: "medium",
    maxMessages: 200,
    allowedChannelIds: [],
  },
};

