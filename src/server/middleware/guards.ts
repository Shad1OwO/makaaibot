import type { NextFunction, Request, Response } from "express";
import { forbidden, notFound, unauthorized } from "../lib/http.js";
import { idParamSchema } from "../../shared/schemas.js";
import { readSession } from "../auth/session.js";
import { config } from "../config.js";
import { localSession } from "../auth/local.js";

/**
 * Attaches a session to every request.
 * In trust mode (panel only reachable from this machine) a synthetic local session
 * is attached immediately, so no sign-in is needed.
 */
export function attachSession(req: Request, _res: Response, next: NextFunction): void {
  const stored = readSession(req);
  if (stored) {
    req.session = stored;
    next();
    return;
  }
  if (config.trustMode && isLoopback(req)) {
    req.session = localSession();
    next();
    return;
  }
  req.session = null;
  next();
}

export function isLoopbackHost(host: string): boolean {
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
}

/** True when the request originates from this machine (IPv4/IPv6 loopback). */
export function isLoopback(req: Request): boolean {
  const address = req.ip ?? req.socket.remoteAddress ?? "";
  const normalized = address.replace(/^::ffff:/, "");
  return normalized === "127.0.0.1" || normalized === "::1" || normalized === "localhost";
}

export function requireSession(req: Request, _res: Response, next: NextFunction): void {
  if (!req.session && !(req.session = readSession(req))) {
    next(unauthorized());
    return;
  }
  next();
}

export function requireDemoMode(_req: Request, _res: Response, next: NextFunction): void {
  if (!config.demoMode) {
    next(forbidden("Demo tools are disabled on this instance."));
    return;
  }
  next();
}

export function methodGuard(allowed: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!allowed.includes(req.method)) {
      next(forbidden("Method " + req.method + " is not allowed on this resource."));
      return;
    }
    next();
  };
}

/** Resolves the guild id + Discord resources for /api/guilds/:guildId routes. */
export async function requireGuild(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const session = req.session ?? readSession(req) ?? ((config.trustMode && isLoopback(req)) ? localSession() : null);
    if (!session) {
      next(unauthorized());
      return;
    }
    const raw = req.params.guildId;
    const guildId = Array.isArray(raw) ? raw[0] : raw;
    const parsed = idParamSchema.safeParse(guildId);
    if (!parsed.success) {
      next(notFound("Unknown server id"));
      return;
    }
    const { requireGuildAccess } = await import("../services/guilds.js");
    req.session = session;
    req.guildId = parsed.data;
    req.guildResources = await requireGuildAccess(session, parsed.data);
    next();
  } catch (error) {
    next(error);
  }
}
