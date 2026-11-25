import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import { config } from "../config.js";
import { db, nowIso } from "../db/index.js";
import type { SessionUser } from "../../shared/types.js";

const COOKIE_NAME = "cl_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface StoredSession {
  sid: string;
  userId: string;
  username: string;
  globalName: string | null;
  discriminator: string;
  avatarUrl: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  tokenExpiresAt: string | null;
  demo: boolean;
  createdAt: string;
  expiresAt: string;
}

interface SessionRow {
  sid: string;
  user_id: string;
  username: string;
  global_name: string | null;
  discriminator: string;
  avatar_url: string | null;
  access_token: string | null;
  refresh_token: string | null;
  token_expires_at: string | null;
  demo: number;
  created_at: string;
  expires_at: string;
}

function mapRow(row: SessionRow): StoredSession {
  return {
    sid: row.sid,
    userId: row.user_id,
    username: row.username,
    globalName: row.global_name,
    discriminator: row.discriminator,
    avatarUrl: row.avatar_url,
    accessToken: row.access_token,
    refreshToken: row.refresh_token,
    tokenExpiresAt: row.token_expires_at,
    demo: Boolean(row.demo),
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

function sign(value: string): string {
  const hmac = createHmac("sha256", config.sessionSecret).update(value).digest("base64url");
  return value + "." + hmac;
}

function unsign(raw: string): string | null {
  const separator = raw.lastIndexOf(".");
  if (separator <= 0) return null;
  const value = raw.slice(0, separator);
  const signature = raw.slice(separator + 1);
  const expected = createHmac("sha256", config.sessionSecret).update(value).digest("base64url");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return null;
  if (!timingSafeEqual(a, b)) return null;
  return value;
}

export function createSession(input: {
  userId: string;
  username: string;
  globalName: string | null;
  discriminator?: string;
  avatarUrl: string | null;
  accessToken?: string | null;
  refreshToken?: string | null;
  tokenExpiresAt?: string | null;
  demo?: boolean;
  /** Shared-password or trust-mode session: no Discord token, full bot-wide access. */
  local?: boolean;
}): StoredSession {
  const sid = randomBytes(24).toString("base64url");
  const now = nowIso();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare(
    `INSERT INTO sessions (sid, user_id, username, global_name, discriminator, avatar_url, access_token, refresh_token,
      token_expires_at, demo, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    sid,
    input.userId,
    input.username,
    input.globalName,
    input.discriminator ?? "0",
    input.avatarUrl,
    input.accessToken ?? null,
    input.refreshToken ?? null,
    input.tokenExpiresAt ?? null,
    input.demo ? 1 : 0,
    now,
    expiresAt,
  );
  return getSession(sid)!;
}

export function getSession(sid: string): StoredSession | null {
  const row = db.prepare("SELECT * FROM sessions WHERE sid = ?").get(sid) as SessionRow | undefined;
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE sid = ?").run(sid);
    return null;
  }
  return mapRow(row);
}

export function destroySession(sid: string): void {
  db.prepare("DELETE FROM sessions WHERE sid = ?").run(sid);
}

export function pruneSessions(): void {
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(nowIso());
}

export const LOCAL_SID_PREFIX = "local:";

/** Create a cookie-backed local (password/trust) session id. */
export function setLocalSessionCookie(res: Response, label: string): void {
  setSessionCookie(res, LOCAL_SID_PREFIX + label);
}

export function setSessionCookie(res: Response, sid: string): void {
  res.cookie(COOKIE_NAME, sign(sid), {
    httpOnly: true,
    sameSite: "lax",
    secure: config.secureCookies,
    maxAge: SESSION_TTL_MS,
    path: "/",
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(COOKIE_NAME, { path: "/" });
}

export function readSession(req: Request): StoredSession | null {
  const raw = req.cookies ? (req.cookies[COOKIE_NAME] as string | undefined) : undefined;
  if (!raw) return null;
  const sid = unsign(raw);
  if (!sid) return null;
  if (sid.startsWith(LOCAL_SID_PREFIX)) {
    // Password/trust sessions live in the cookie only; no database row is needed.
    const { localSession } = localSessionModule();
    return localSession(sid.slice(LOCAL_SID_PREFIX.length) || "local-admin");
  }
  return getSession(sid);
}

/** Lazily import the local session factory to avoid a circular module dependency. */
function localSessionModule(): { localSession: (label?: string) => StoredSession } {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return localAuthFactory;
}

let localAuthFactory: { localSession: (label?: string) => StoredSession } = {
  localSession: () => {
    throw new Error("local auth module was not initialised");
  },
};

export function registerLocalSessionFactory(factory: { localSession: (label?: string) => StoredSession }): void {
  localAuthFactory = factory;
}

export function sessionUser(session: StoredSession): SessionUser {
  return {
    id: session.userId,
    username: session.username,
    globalName: session.globalName,
    discriminator: session.discriminator,
    avatarUrl: session.avatarUrl,
    demo: session.demo,
  };
}
