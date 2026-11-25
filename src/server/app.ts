import express from "express";
import cookieParser from "cookie-parser";
import path from "node:path";
import { existsSync } from "node:fs";
import { config } from "./config.js";

function isLoopbackAddress(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    return isLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}

function isLoopbackHost(host: string): boolean {
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
}
import { HttpError } from "./lib/http.js";
import { attachSession, isLoopback, requireGuild, requireSession } from "./middleware/guards.js";
import { verifyOrigin } from "./middleware/origin.js";
import { authRouter } from "./auth/routes.js";
import { sessionRouter } from "./routes/session.js";
import { guildsRouter } from "./routes/guilds.js";
import { automationsRouter } from "./routes/automations.js";
import { auditRouter } from "./routes/audit.js";
import { membersRouter } from "./routes/members.js";
import { moderationRouter } from "./routes/moderation.js";
import { settingsRouter } from "./routes/settings.js";
import { systemRouter } from "./routes/system.js";
import { structureRouter } from "./routes/structure.js";
import { reactionRolesRouter } from "./routes/reactionRoles.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  // Trust mode is a single-machine convenience: refuse non-loopback callers outright.
  if (config.trustMode && !config.trustAllowRemote) {
    app.use((req, res, next) => {
      const origin = req.get("origin");
      const localOrigin = !origin || isLoopbackAddress(origin);
      if (!isLoopback(req) || !localOrigin) {
        res.status(403).json({
          error: {
            code: "loopback_only",
            message:
              "This panel runs in trust mode, which accepts connections from this machine only. Set AUTH_MODE=password (or discord) to allow remote access.",
          },
        });
        return;
      }
      next();
    });
  }
  app.use(express.json({ limit: "256kb" }));
  app.use(cookieParser());
  app.use(verifyOrigin);
  app.use(attachSession);

  const scoped = (suffix: string, router: express.Router) => {
    app.use("/api/guilds/:guildId/" + suffix, requireGuild, router);
  };

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, demoMode: config.demoMode, version: config.version, uptime: Math.round(process.uptime()) });
  });
  app.use("/api/session", sessionRouter);
  app.use("/auth", authRouter);
  app.use("/api/system", systemRouter);

  // Everything below requires a session.
  app.use("/api/guilds", requireSession, guildsRouter);
  scoped("settings", settingsRouter);
  scoped("moderation", moderationRouter);
  scoped("members", membersRouter);
  scoped("automations", automationsRouter);
  scoped("audit", auditRouter);
  scoped("structure", structureRouter);
  scoped("reaction-roles", reactionRolesRouter);

  const dist = path.join(config.webDist, "index.html");
  if (existsSync(dist)) {
    app.use(express.static(config.webDist, { index: false, maxAge: "1h" }));
    app.use((_req, res) => {
      res.sendFile(dist);
    });
  } else {
    app.get("/", (_req, res) => {
      res
        .type("text/plain")
        .send("CrabLouge API is running. The panel is served by Vite in development (http://localhost:5180).");
    });
  }

  app.use((_req, res) => {
    res.status(404).json({ error: { code: "not_found", message: "Unknown endpoint" } });
  });

  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: { code: error.code, message: error.message, details: error.details } });
      return;
    }
    console.error("[api] unhandled error:", error);
    res.status(500).json({ error: { code: "internal_error", message: "Something went wrong on the server" } });
  });

  return app;
}
