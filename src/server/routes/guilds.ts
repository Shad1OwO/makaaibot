import { Router } from "express";
import { unauthorized } from "../lib/http.js";
import { readSession } from "../auth/session.js";
import { listUserGuilds, requireGuildAccess } from "../services/guilds.js";
import { requireGuild } from "../middleware/guards.js";
import {
  activitySeries,
  automationCounts,
  actionBreakdown,
  caseStats,
  getSettings,
  guildCounts,
  recentAudit,
  recentCases,
  reactionPanelCount,
  topTargets,
} from "../db/repos.js";
import type { OverviewStats } from "../../shared/types.js";

export const guildsRouter = Router();

guildsRouter.get("/", async (req, res, next) => {
  try {
    const session = req.session ?? readSession(req);
    if (!session) throw unauthorized();
    res.json(await listUserGuilds(session));
  } catch (error) {
    next(error);
  }
});

guildsRouter.get("/:guildId/overview", requireGuild, (req, res) => {
  const resources = req.guildResources!;
  const guildId = req.guildId!;
  const stats = caseStats(guildId);
  const automations = automationCounts(guildId);
  const counts = guildCounts(guildId);
  const series = activitySeries(guildId, 14);
  const overview: OverviewStats = {
    memberCount: resources.memberCount,
    onlineCount: resources.onlineCount,
    botCount: resources.members.filter((member) => member.bot).length,
    caseStats: stats,
    automationsActive: automations.active,
    reactionPanels: reactionPanelCount(guildId).total,
    automationsTotal: automations.total,
    newMembers7d: counts.joins7d,
    messageCount24h: counts.messages24h,
    activity: series,
    actionBreakdown: actionBreakdown(guildId),
    recentCases: recentCases(guildId, 8),
    recentAudit: recentAudit(guildId, 8),
    topMembers: topTargets(guildId, 5),
  };
  res.json(overview);
});

guildsRouter.get("/:guildId/meta", requireGuild, (req, res) => {
  const resources = req.guildResources!;
  const settings = getSettings(req.guildId!);
  res.json({
    id: resources.guildId,
    name: resources.name,
    iconUrl: resources.iconUrl,
    memberCount: resources.memberCount,
    onlineCount: resources.onlineCount,
    channels: resources.channels,
    roles: resources.roles,
    members: resources.members,
    settings,
  });
});
