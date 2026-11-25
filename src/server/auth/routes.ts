import { Router } from "express";
import { config, inviteUrl } from "../config.js";
import { badRequest, forbidden, unavailable } from "../lib/http.js";
import { createSession, setSessionCookie, clearSessionCookie, readSession, destroySession as dropSession } from "./session.js";
import { authorizeUrl, createState, verifyState } from "./tokens.js";
import { avatarUrl, exchangeCode, fetchMe, fetchUserGuilds } from "./discord.js";
import { DEMO_USER } from "../demo/fixtures.js";
import { canAttempt, checkPanelPassword, localSessionUser, recordAttempt } from "./local.js";
import { setLocalSessionCookie } from "./session.js";
import { clientIp } from "../lib/http.js";
import { seedDemoData } from "../demo/seed.js";

export const authRouter = Router();

authRouter.get("/discord", (req, res, next) => {
  try {
    if (!config.oauthConfigured) {
      throw unavailable("Discord OAuth is not configured. Run the panel in demo mode instead.");
    }
    const redirectTo = typeof req.query.next === "string" ? req.query.next : "/";
    const state = createState("oauth", redirectTo);
    res.redirect(authorizeUrl(state));
  } catch (error) {
    next(error);
  }
});

authRouter.get("/discord/callback", async (req, res) => {
  const code = typeof req.query.code === "string" ? req.query.code : null;
  const state = verifyState(typeof req.query.state === "string" ? req.query.state : undefined);
  if (!state || state.kind !== "oauth") {
    res.redirect("/?auth=state_invalid");
    return;
  }
  if (!code) {
    const reason = typeof req.query.error_description === "string" ? req.query.error_description : "cancelled";
    res.redirect("/?auth=" + encodeURIComponent(reason));
    return;
  }
  if (!config.oauthConfigured) {
    res.redirect("/?auth=not_configured");
    return;
  }
  try {
    const tokens = await exchangeCode(code);
    const me = await fetchMe(tokens.access_token);
    const session = createSession({
      userId: me.id,
      username: me.username,
      globalName: me.global_name,
      discriminator: me.discriminator ?? "0",
      avatarUrl: avatarUrl(me.id, me.avatar),
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      tokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
      demo: false,
    });
    setSessionCookie(res, session.sid);
    res.redirect(state.redirectTo || "/");
  } catch (error) {
    console.error("[auth] callback failed:", error);
    res.redirect("/?auth=failed");
  }
});

/** Shared-password sign-in. Only active when AUTH_MODE resolves to "password". */
authRouter.post("/password", (req, res, next) => {
  try {
    if (!config.passwordMode) {
      throw forbidden("Password sign-in is not enabled on this panel.");
    }
    const ip = clientIp(req);
    if (!canAttempt(ip)) {
      throw forbidden("Too many attempts. Wait a few minutes and try again.");
    }
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!password) {
      throw badRequest("Enter the panel password.");
    }
    const ok = checkPanelPassword(password);
    recordAttempt(ip, ok);
    if (!ok) {
      throw forbidden("That password is not correct.");
    }
    setLocalSessionCookie(res, "panel-admin");
    res.json({ ok: true, mode: "password" });
  } catch (error) {
    next(error);
  }
});

/** Trust mode: no credential at all; only reachable from loopback. */
authRouter.get("/trust", (req, res, next) => {
  try {
    if (!config.trustMode) {
      throw forbidden("This panel requires a sign-in.");
    }
    setLocalSessionCookie(res, "local-admin");
    res.redirect("/");
  } catch (error) {
    next(error);
  }
});

authRouter.post("/demo", async (req, res, next) => {
  try {
    if (!config.demoMode) {
      throw forbidden("Demo login is disabled - this panel is connected to Discord.");
    }
    if (config.demoMode) {
      const seeded = seedDemoData();
      if (seeded) console.log("[demo] sample servers seeded on first demo sign-in");
    }
    const session = createSession({
      userId: DEMO_USER.id,
      username: DEMO_USER.username,
      globalName: DEMO_USER.globalName,
      discriminator: DEMO_USER.discriminator,
      avatarUrl: DEMO_USER.avatarUrl,
      demo: true,
    });
    setSessionCookie(res, session.sid);
    res.json({ ok: true, mode: "demo" });
  } catch (error) {
    next(error);
  }
});

authRouter.post("/logout", (req, res, next) => {
  try {
    const session = readSession(req);
    if (session) dropSession(session.sid);
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

authRouter.get("/invite", (_req, res) => {
  res.redirect(inviteUrl() ?? "/");
});
