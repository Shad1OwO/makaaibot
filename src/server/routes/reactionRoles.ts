import { Router } from "express";
import { badRequest, notFound, parseBody } from "../lib/http.js";
import { reactionPanelSchema, reactionRepostSchema, reactionToggleSchema } from "../../shared/schemas.js";
import {
  createAndPostPanel,
  deletePanelAndMessage,
  listPanels,
  syncPanelMessage,
  togglePanelEnabled,
  updateAndRepostPanel,
} from "../services/reactionRoles.js";
import { getReactionPanel } from "../db/repos.js";
import { writeAudit } from "../db/repos.js";

export const reactionRolesRouter = Router();

reactionRolesRouter.get("/", (req, res, next) => {
  try {
    res.json({ items: listPanels(req.guildId!) });
  } catch (error) {
    next(error);
  }
});

reactionRolesRouter.post("/", async (req, res, next) => {
  try {
    const input = parseBody(reactionPanelSchema, req.body);
    const { panel, result } = await createAndPostPanel(req.guildId!, input);
    const session = req.session!;
    writeAudit({
      guildId: req.guildId!,
      actorId: session.userId,
      actorTag: session.username,
      action: "reaction.panel.create",
      target: panel.title,
      detail: panel.entries.length + " emoji mappings" + (result.error ? " (" + result.error + ")" : ""),
    });
    res.status(201).json({ panel, posting: result });
  } catch (error) {
    next(error);
  }
});

reactionRolesRouter.patch("/:panelId", async (req, res, next) => {
  try {
    const panelId = Number(req.params.panelId);
    if (!Number.isInteger(panelId) || panelId <= 0) throw badRequest("Invalid panel id");
    if (!getReactionPanel(req.guildId!, panelId)) throw notFound("That panel no longer exists");
    const input = parseBody(reactionPanelSchema, req.body);
    const { panel, result } = await updateAndRepostPanel(req.guildId!, panelId, input);
    const session = req.session!;
    writeAudit({
      guildId: req.guildId!,
      actorId: session.userId,
      actorTag: session.username,
      action: "reaction.panel.update",
      target: panel.title,
      detail: result.error ?? "message refreshed",
    });
    res.json({ panel, posting: result });
  } catch (error) {
    next(error);
  }
});

reactionRolesRouter.post("/:panelId/toggle", (req, res, next) => {
  try {
    const panelId = Number(req.params.panelId);
    if (!Number.isInteger(panelId) || panelId <= 0) throw badRequest("Invalid panel id");
    const body = parseBody(reactionToggleSchema, req.body ?? {});
    const panel = togglePanelEnabled(req.guildId!, panelId, body.enabled);
    if (!panel) throw notFound("That panel no longer exists");
    const session = req.session!;
    writeAudit({
      guildId: req.guildId!,
      actorId: session.userId,
      actorTag: session.username,
      action: "reaction.panel.toggle",
      target: panel.title,
      detail: body.enabled ? "enabled" : "disabled",
    });
    res.json({ panel });
  } catch (error) {
    next(error);
  }
});

reactionRolesRouter.post("/:panelId/repost", async (req, res, next) => {
  try {
    const panelId = Number(req.params.panelId);
    if (!Number.isInteger(panelId) || panelId <= 0) throw badRequest("Invalid panel id");
    parseBody(reactionRepostSchema, req.body ?? {});
    const panel = getReactionPanel(req.guildId!, panelId);
    if (!panel) throw notFound("That panel no longer exists");
    const result = await syncPanelMessage(req.guildId!, panelId, false);
    if (result.error) throw badRequest(result.error);
    const session = req.session!;
    writeAudit({
      guildId: req.guildId!,
      actorId: session.userId,
      actorTag: session.username,
      action: "reaction.panel.repost",
      target: panel.title,
      detail: "message reposted",
    });
    res.json({ panel: getReactionPanel(req.guildId!, panelId), posting: result });
  } catch (error) {
    next(error);
  }
});

reactionRolesRouter.delete("/:panelId", async (req, res, next) => {
  try {
    const panelId = Number(req.params.panelId);
    if (!Number.isInteger(panelId) || panelId <= 0) throw badRequest("Invalid panel id");
    const panel = getReactionPanel(req.guildId!, panelId);
    if (!panel) throw notFound("That panel no longer exists");
    await deletePanelAndMessage(req.guildId!, panelId);
    const session = req.session!;
    writeAudit({
      guildId: req.guildId!,
      actorId: session.userId,
      actorTag: session.username,
      action: "reaction.panel.delete",
      target: panel.title,
      detail: "panel and message removed",
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});
