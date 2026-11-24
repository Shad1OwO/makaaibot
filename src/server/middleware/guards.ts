import type { NextFunction, Request, Response } from "express";
import { forbidden, notFound, unauthorized } from "../lib/http.js";
import { idParamSchema } from "../../shared/schemas.js";
import { readSession } from "../auth/session.js";
import { config } from "../config.js";

/** Attaches the session (if any) to the request without enforcing auth. */
export function attachSession(req: Request, _res: Response, next: NextFunction): void {
  req.session = readSession(req);
  next();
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
    const session = req.session ?? readSession(req);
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
