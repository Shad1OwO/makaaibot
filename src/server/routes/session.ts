import { Router } from "express";
import { config, inviteUrl } from "../config.js";
import { readSession, sessionUser } from "../auth/session.js";
import type { SessionResponse } from "../../shared/types.js";

export const sessionRouter = Router();

sessionRouter.get("/", (req, res) => {
  const session = readSession(req);
  const body: SessionResponse = {
    user: session ? sessionUser(session) : null,
    demoMode: config.demoMode,
    oauthConfigured: config.oauthConfigured,
    inviteUrl: inviteUrl(),
    appName: "CrabLouge",
    version: config.version,
  };
  res.json(body);
});
