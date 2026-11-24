import { bumpActivity } from "../db/index.js";

export function bumpActivitySafe(guildId: string, field: "joins" | "leaves" | "cases" | "messages", amount = 1): void {
  try {
    bumpActivity(guildId, field, amount);
  } catch (error) {
    console.warn("[activity] failed to record activity:", error);
  }
}
