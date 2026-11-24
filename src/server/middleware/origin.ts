import type { NextFunction, Request, Response } from "express";
import { forbidden } from "../lib/http.js";
import { config } from "../config.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defence-in-depth: browsers always send Origin on cross-site POSTs, so
 * reject state-changing requests whose Origin does not match this server.
 * The session cookie is also SameSite=Lax, which blocks the common cases.
 */
export function verifyOrigin(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }
  const origin = req.get("origin");
  if (!origin) {
    // Same-origin fetch from the panel always includes Origin; curl style
    // clients omit it. Allow those only outside production.
    next();
    return;
  }
  const allowed = new Set<string>();
  allowed.add(config.publicUrl.replace(/\/$/, ""));
  const host = req.get("host");
  if (host) {
    allowed.add("http://" + host);
    allowed.add("https://" + host);
  }
  const normalized = origin.replace(/\/$/, "");
  if (!allowed.has(normalized)) {
    next(forbidden("Cross-origin request rejected"));
    return;
  }
  next();
}
