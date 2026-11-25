import { Router } from "express";
import { config, inviteUrl } from "../config.js";
import { botStatusSnapshot, isLive, botGuildIds } from "../bot.js";
import { demoSeedInfo, resetDemoData, seedDemoData } from "../demo/seed.js";
import { requireDemoMode, requireSession } from "../middleware/guards.js";
import { buildCommands } from "../bot-commands.js";
import { summarizerInfo } from "../services/summarizer.js";
import { tarotInfo } from "../services/tarot.js";
import type { BotStatus } from "../../shared/types.js";

export const systemRouter = Router();

systemRouter.get("/bot", (req, res) => {
  const snapshot = botStatusSnapshot();
  const state = snapshot.state;
  const session = req.session;
  const status: BotStatus = {
    connected: isLive() && state.connected,
    demoMode: config.demoMode,
    tag: state.tag,
    avatarUrl: state.avatarUrl,
    applicationId: state.applicationId,
    guildCount: isLive() ? botGuildIds().length : 0,
    uptimeSeconds: snapshot.uptimeSeconds,
    latencyMs: state.latencyMs,
    startedAt: state.startedAt,
    lastError: state.lastError,
    commands: buildCommands().map((command) => ({ name: command.name, description: command.description })),
    version: config.version,
    summarizer: summarizerInfo(),
    tarot: tarotInfo(),
  };
  res.json({
    ...status,
    inviteUrl: inviteUrl(),
    demoSeed: session?.demo ? demoSeedInfo() : null,
  });
});

systemRouter.post("/demo/reseed", requireSession, requireDemoMode, (_req, res) => {
  resetDemoData();
  res.json({ ok: true, seed: demoSeedInfo() });
});

systemRouter.post("/demo/unseed", requireSession, requireDemoMode, (_req, res) => {
  seedDemoData(true);
  res.json({ ok: true });
});
