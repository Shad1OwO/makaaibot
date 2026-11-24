import { migrate } from "./index.js";
import { ensureDemoMetaTable, resetDemoData } from "../demo/seed.js";
import { config } from "../config.js";

migrate();
ensureDemoMetaTable();
if (!config.demoMode) {
  console.error("[seed] Refusing to seed: DEMO_MODE is off. Seeding only runs against the demo workspace.");
  process.exit(1);
}
resetDemoData();
console.log("[seed] Demo workspace regenerated at", config.databasePath);
