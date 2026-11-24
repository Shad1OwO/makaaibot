import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { config } from "../config.js";

export type OAuthStateKind = "oauth" | "demo";

interface StatePayload {
  kind: OAuthStateKind;
  nonce: string;
  issuedAt: number;
  redirectTo: string;
}

function base64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

/** Self-contained signed OAuth state - no server-side storage needed. */
export function createState(kind: OAuthStateKind, redirectTo = "/"): string {
  const payload: StatePayload = {
    kind,
    nonce: randomBytes(16).toString("base64url"),
    issuedAt: Date.now(),
    redirectTo: redirectTo.startsWith("/") ? redirectTo : "/",
  };
  const body = base64url(JSON.stringify(payload));
  const mac = createHmac("sha256", config.sessionSecret).update(body).digest("base64url");
  return body + "." + mac;
}

export function verifyState(raw: string | undefined): StatePayload | null {
  if (!raw) return null;
  const separator = raw.lastIndexOf(".");
  if (separator <= 0) return null;
  const body = raw.slice(0, separator);
  const mac = raw.slice(separator + 1);
  const expected = createHmac("sha256", config.sessionSecret).update(body).digest("base64url");
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as StatePayload;
    // State tokens are only valid for 10 minutes.
    if (!Number.isFinite(payload.issuedAt) || Date.now() - payload.issuedAt > 600_000) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Small helper to build the Discord authorize URL. */
export function authorizeUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: config.discord.clientId,
    response_type: "code",
    scope: "identify guilds",
    redirect_uri: config.discord.redirectUri,
    state,
    prompt: "consent",
  });
  return "https://discord.com/oauth2/authorize?" + params.toString();
}
