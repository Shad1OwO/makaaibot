import { randomBytes } from "node:crypto";

export function newId(prefix = ""): string {
  const id = randomBytes(12).toString("base64url");
  return prefix ? `${prefix}_${id}` : id;
}

export function isSnowflake(value: unknown): value is string {
  return typeof value === "string" && /^\d{6,20}$/.test(value);
}
