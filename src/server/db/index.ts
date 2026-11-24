import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { config } from "../config.js";
import { SCHEMA_SQL, SCHEMA_VERSION } from "./schema.js";

mkdirSync(path.dirname(config.databasePath), { recursive: true });

export const db = new DatabaseSync(config.databasePath);

db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");
db.exec("PRAGMA busy_timeout = 5000;");

export function migrate(): void {
  const version = Number((db.prepare("PRAGMA user_version").get() as { user_version?: number } | undefined)?.user_version ?? 0);
  if (version < 1) {
    db.exec(SCHEMA_SQL);
  }
  if (version < 2) {
    // v2 adds reaction role panels; CREATE TABLE IF NOT EXISTS keeps this idempotent.
    db.exec(SCHEMA_SQL);
  }
  if (version !== SCHEMA_VERSION) {
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  }
}

export function withTransaction<T>(fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function todayKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** Best-effort daily activity counter used by the overview dashboard. */
export function bumpActivity(guildId: string, field: "joins" | "leaves" | "cases" | "messages", amount = 1): void {
  const date = todayKey();
  db.prepare(
    `INSERT INTO activity_daily (guild_id, date, joins, leaves, cases, messages)
     VALUES (?, ?, 0, 0, 0, 0)
     ON CONFLICT(guild_id, date) DO NOTHING`,
  ).run(guildId, date);
  db.prepare(`UPDATE activity_daily SET ${field} = ${field} + ? WHERE guild_id = ? AND date = ?`).run(
    amount,
    guildId,
    date,
  );
}
