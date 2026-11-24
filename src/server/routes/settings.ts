import { Router } from "express";
import { parseBody } from "../lib/http.js";
import { settingsPatchSchema } from "../../shared/schemas.js";
import { getSettings, updateSettings, writeAudit } from "../db/repos.js";
import type { SettingsPatch } from "../../shared/types.js";

export const settingsRouter = Router();

const FIELD_LABELS: Record<keyof SettingsPatch, string> = {
  locale: "locale",
  timezone: "timezone",
  modLogEnabled: "mod log toggle",
  modLogChannelId: "mod log channel",
  dmOnAction: "DM on action",
  welcomeEnabled: "welcomer toggle",
  welcomeChannelId: "welcome channel",
  welcomeMessage: "welcome message",
  welcomeDm: "welcome DM",
  autoroleEnabled: "autorole toggle",
  autoroleRoleIds: "autorole roles",
  loggingEnabled: "logging toggle",
  loggingChannelId: "logging channel",
  loggingEvents: "logged events",
  requireReason: "require reason",
  escalationWindowHours: "escalation window",
};

settingsRouter.get("/", (req, res) => {
  res.json(getSettings(req.guildId!));
});

settingsRouter.patch("/", (req, res, next) => {
  try {
    const patch = parseBody(settingsPatchSchema, req.body);
    const session = req.session!;
    const changed = Object.keys(patch) as (keyof SettingsPatch)[];
    const next_ = updateSettings(req.guildId!, patch, session.userId);
    writeAudit({
      guildId: req.guildId!,
      actorId: session.userId,
      actorTag: session.username,
      action: "settings.update",
      target: changed.map((key) => FIELD_LABELS[key] ?? key).join(", "),
      detail: "web panel",
    });
    res.json(next_);
  } catch (error) {
    next(error);
  }
});
