import { Router } from "express";
import { config, inviteUrl } from "../config.js";
import { readSession, sessionUser } from "../auth/session.js";
import { isLocalSession } from "../auth/local.js";
import type { SessionResponse } from "../../shared/types.js";

export const sessionRouter = Router();

sessionRouter.get("/", (req, res) => {
  const session = req.session ?? readSession(req);
  const body: SessionResponse = {
    user: session ? { ...sessionUser(session), local: isLocalSession(session), mode: config.authMode } : null,
    demoMode: config.demoMode,
    oauthConfigured: config.oauthConfigured,
    inviteUrl: inviteUrl(),
    appName: "CrabLouge",
    version: config.version,
    authMode: config.authMode,
    passwordEnabled: config.passwordMode,
    trustMode: config.trustMode,
  };
  res.json(body);
});
