import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { config } from "../config.js";
import { registerLocalSessionFactory, sessionUser } from "./session.js";
import type { StoredSession } from "./session.js";


// Hand the factory to session.ts so a signed local cookie resolves without a DB row.
registerLocalSessionFactory({ localSession });

/** A session that exists without a Discord round trip (password or trust mode). */
export function localSession(label = "local-admin"): StoredSession {
  const now = new Date().toISOString();
  const expires = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  return {
    sid: "local:" + label,
    userId: "local-panel",
    username: label,
    globalName: config.authMode === "trust" ? "Local operator" : "Panel admin",
    discriminator: "0",
    avatarUrl: null,
    accessToken: null,
    refreshToken: null,
    tokenExpiresAt: null,
    demo: config.demoMode,
    createdAt: now,
    expiresAt: expires,
  };
}

export function localSessionUser(session: StoredSession) {
  return { ...sessionUser(session), local: true, mode: config.authMode };
}

/** True when the session did not come from Discord (password or trust mode). */
export function isLocalSession(session: { userId: string } | null | undefined): boolean {
  return Boolean(session && session.userId === "local-panel");
}

/* ------------------------------------------------------------- passwords */

const SCRYPT_KEYLEN = 64;

/** Hash a panel password with a per-install salt. Format: scrypt$salt$hash */
export function hashPassword(password: string, salt = randomBytes(16).toString("hex")): string {
  const hash = scryptSync(password, salt, SCRYPT_KEYLEN).toString("hex");
  return "scrypt$" + salt + "$" + hash;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = parts[1] ?? "";
  const expected = parts[2] ?? "";
  const actual = scryptSync(password, salt, SCRYPT_KEYLEN).toString("hex");
  const a = Buffer.from(actual, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Accepts PANEL_PASSWORD as a plain password or as a pre-hashed scrypt value. */
export function checkPanelPassword(password: string): boolean {
  const configured = config.panelPassword;
  if (!configured) return false;
  if (configured.startsWith("scrypt$")) return verifyPassword(password, configured);
  // Plain comparison, but constant-time on equal-length buffers.
  const a = Buffer.from(password);
  const b = Buffer.from(configured);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Simple in-process throttle: 5 attempts per 10 minutes per IP. */
const attempts = new Map<string, { count: number; firstAt: number }>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

export function canAttempt(ip: string): boolean {
  const entry = attempts.get(ip);
  if (!entry) return true;
  if (Date.now() - entry.firstAt > WINDOW_MS) {
    attempts.delete(ip);
    return true;
  }
  return entry.count < MAX_ATTEMPTS;
}

export function recordAttempt(ip: string, success: boolean): void {
  if (success) {
    attempts.delete(ip);
    return;
  }
  const entry = attempts.get(ip);
  if (!entry || Date.now() - entry.firstAt > WINDOW_MS) {
    attempts.set(ip, { count: 1, firstAt: Date.now() });
    return;
  }
  entry.count += 1;
}

export function resetAttempts(): void {
  attempts.clear();
}
