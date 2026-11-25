import { createApp } from "./app.js";
import { aiProviderWarnings, config } from "./config.js";
import { db, migrate } from "./db/index.js";
import { pruneSessions } from "./auth/session.js";
import { ensureDemoMetaTable, seedDemoData } from "./demo/seed.js";
import { startBot, stopBot } from "./bot.js";
import { summarizerInfo } from "./services/summarizer.js";
import { tarotInfo } from "./services/tarot.js";

/** Human-readable summary of how people get into the panel. */
function describeAuthMode(): string {
  switch (config.authMode) {
    case "trust":
      return "trust mode (no sign-in, this machine only)" + (config.trustAllowRemote ? " + remote allowed" : "");
    case "password":
      return "password mode (PANEL_PASSWORD)";
    case "discord":
      return "Discord OAuth2 sign-in";
    default:
      return "demo workspace only";
  }
}

async function main(): Promise<void> {
  for (const warning of config.authModeWarnings) console.warn("[config] " + warning);
  for (const warning of aiProviderWarnings) console.warn("[config] " + warning);
  migrate();
  ensureDemoMetaTable();
  pruneSessions();
  if (config.demoMode) {
    const seeded = seedDemoData();
    if (seeded) console.log("[demo] sample servers seeded");
  }

  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`[api] CrabLouge listening on http://localhost:${config.port} ${config.demoMode ? "(demo mode)" : ""}`);
    console.log(`[api] panel sign-in: ${describeAuthMode()}`);
    const summary = summarizerInfo();
    const providerLabel = summary.provider === "gemini" ? "Gemini" : "OpenAI-compatible";
    console.log(
      summary.engine === "ai"
        ? `[api] /summarize: AI engine ${summary.model} via ${providerLabel} @ ${summary.baseUrl} ` +
          `(thinking ${summary.thinkingBudget} + answer ${summary.answerTokens} tokens, from ${summary.source})`
        : "[api] /summarize: offline engine (set SUMMARY_API_KEY or GEMINI_API_KEY for AI summaries)",
    );
    const tarot = tarotInfo();
    console.log(
      tarot.interpretation === "ai"
        ? `[api] /draw: AI interpretation via ${tarot.model} (${tarot.provider === "gemini" ? "Gemini" : "OpenAI-compatible"}, ${tarot.language === "th" ? "Thai" : "English"})`
        : `[api] /draw: built-in card meanings (${tarot.language === "th" ? "Thai" : "English"}; set SUMMARY_API_KEY or GEMINI_API_KEY for AI interpretation)`,
    );
    if (config.sessionSecretGenerated) {
      console.warn("[api] SESSION_SECRET is unset - a random one was generated for this run (sessions reset on restart)");
    }
  });

  await startBot();

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`[api] ${signal} received - shutting down`);
    server.close();
    await stopBot();
    try {
      db.close();
    } catch {
      /* already closed */
    }
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error) => {
  console.error("[api] fatal startup error:", error);
  process.exit(1);
});
