import { Router } from "express";
import { badRequest, conflict, parseBody, parseQuery } from "../lib/http.js";
import { caseListQuerySchema, caseRevokeSchema, modActionBodySchema } from "../../shared/schemas.js";
import { ACTION_META } from "../../shared/constants.js";
import {
  activeTimeoutCase,
  createCase,
  getCase,
  getSettings,
  listCases,
  refreshExpiredCases,
  setCaseStatus,
  writeAudit,
} from "../db/repos.js";
import { bumpActivitySafe } from "../services/activity.js";
import { getGuildMember, notifyMember, performAction } from "../bot.js";
import type { ModCase, Paginated } from "../../shared/types.js";

export const moderationRouter = Router();

moderationRouter.get("/cases", (req, res, next) => {
  try {
    const query = parseQuery(caseListQuerySchema, req.query);
    const result = listCases(
      req.guildId!,
      { action: query.action, status: query.status, search: query.search, userId: query.userId },
      query.page,
      query.pageSize,
    );
    const body: Paginated<ModCase> = {
      items: result.items,
      total: result.total,
      page: query.page,
      pageSize: query.pageSize,
    };
    res.json(body);
  } catch (error) {
    next(error);
  }
});

moderationRouter.post("/actions", async (req, res, next) => {
  try {
    const input = parseBody(modActionBodySchema, req.body);
    const session = req.session!;
    const guildId = req.guildId!;
    const settings = getSettings(guildId);

    if (settings.requireReason && !input.reason && input.action !== "warn") {
      throw badRequest("A reason is required before you can " + ACTION_META[input.action].label.toLowerCase() + " a member.");
    }
    if (input.action === "timeout" && !input.durationSeconds) {
      throw badRequest("Pick a timeout duration.");
    }

    const member = await getGuildMember(guildId, input.userId);
    if (!member) throw badRequest("That member is not in this server.");

    if (input.action === "untimeout" && !activeTimeoutCase(guildId, input.userId) && !member.timedOutUntil) {
      throw conflict("That member is not currently timed out.");
    }

    const result = await performAction({
      guildId,
      action: input.action,
      targetId: member.id,
      targetTag: member.username,
      reason: input.reason ?? "",
      durationSeconds: input.durationSeconds ?? null,
    });

    const record = createCase({
      guildId,
      action: input.action,
      targetId: member.id,
      targetTag: member.username,
      targetAvatarUrl: member.avatarUrl,
      moderatorId: session.userId,
      moderatorTag: session.globalName ?? session.username,
      reason: input.reason ?? "No reason provided",
      durationSeconds: input.durationSeconds ?? null,
      source: "panel",
      applied: result.applied,
      error: result.error,
    });

    if (input.action === "untimeout" && result.applied) {
      const active = activeTimeoutCase(guildId, member.id);
      if (active) setCaseStatus(guildId, active.id, "revoked", session.userId);
    }

    writeAudit({
      guildId,
      actorId: session.userId,
      actorTag: session.username,
      action: "moderation." + input.action,
      target: member.username,
      detail: input.reason ?? "no reason",
    });
    bumpActivitySafe(guildId, "cases");

    if (settings.dmOnAction && result.applied) {
      await notifyMember(guildId, member.id, input.action, input.reason ?? "", input.durationSeconds ?? null).catch(() => undefined);
    }

    res.status(result.applied ? 201 : 202).json(record);
  } catch (error) {
    next(error);
  }
});

moderationRouter.post("/cases/:caseId/revoke", (req, res, next) => {
  try {
    const caseId = Number(req.params.caseId);
    if (!Number.isInteger(caseId) || caseId <= 0) throw badRequest("Invalid case id");
    const payload = parseBody(caseRevokeSchema, req.body ?? {});
    const existing = getCase(req.guildId!, caseId);
    if (!existing) throw badRequest("That case does not exist");
    if (existing.status !== "active") throw conflict("That case is already " + existing.status);
    const session = req.session!;
    refreshExpiredCases(req.guildId!);
    setCaseStatus(req.guildId!, caseId, "revoked", session.userId);
    writeAudit({
      guildId: req.guildId!,
      actorId: session.userId,
      actorTag: session.username,
      action: "case.revoke",
      target: "#" + caseId + " " + existing.targetTag,
      detail: payload.reason ?? "revoked from panel",
    });
    res.json({ ok: true, case: getCase(req.guildId!, caseId) });
  } catch (error) {
    next(error);
  }
});
