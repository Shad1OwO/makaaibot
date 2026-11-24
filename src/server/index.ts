import { createApp } from "./app.js";
import { config } from "./config.js";
import { db, migrate } from "./db/index.js";
import { pruneSessions } from "./auth/session.js";
import { ensureDemoMetaTable, seedDemoData } from "./demo/seed.js";
import { startBot, stopBot } from "./bot.js";

async function main(): Promise<void> {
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
