import { Router } from "express";
import { automationPatchSchema, automationCreateSchema } from "../../shared/schemas.js";
import { badRequest, notFound, parseBody } from "../lib/http.js";
import {
  automationConfigSchema,
} from "../../shared/schemas.js";
import {
  createAutomation,
  deleteAutomation,
  getAutomation,
  listAutomations,
  updateAutomation,
  writeAudit,
} from "../db/repos.js";
import { AUTOMATION_KIND_META } from "../../shared/constants.js";

export const automationsRouter = Router();

automationsRouter.get("/", (req, res) => {
  const items = listAutomations(req.guildId!);
  res.json({ items, meta: AUTOMATION_KIND_META });
});

automationsRouter.post("/", (req, res, next) => {
  try {
    const input = parseBody(automationCreateSchema, req.body);
    const automation = createAutomation(req.guildId!, {
      kind: input.kind,
      name: input.name,
      enabled: input.enabled,
      config: input.config,
    });
    const session = req.session!;
    writeAudit({
      guildId: req.guildId!,
      actorId: session.userId,
      actorTag: session.username,
      action: "automation.create",
      target: input.name + " (" + input.kind + ")",
      detail: "web panel",
    });
    res.status(201).json(automation);
  } catch (error) {
    next(error);
  }
});

automationsRouter.patch("/:automationId", (req, res, next) => {
  try {
    const id = Number(req.params.automationId);
    if (!Number.isInteger(id) || id <= 0) throw badRequest("Invalid automation id");
    const existing = getAutomation(req.guildId!, id);
    if (!existing) throw notFound("That automation does not exist");
    const patch = parseBody(automationPatchSchema, req.body);

    let config = existing.config;
    if (patch.config !== undefined) {
      const parsed = automationConfigSchema.safeParse(patch.config);
      if (!parsed.success) throw badRequest("Automation config is invalid", parsed.error.flatten());
      if (parsed.data.type !== existing.kind) throw badRequest("Config type must match automation kind " + existing.kind);
      config = parsed.data;
    }

    const updated = updateAutomation(req.guildId!, id, { name: patch.name, enabled: patch.enabled, config });
    const session = req.session!;
    writeAudit({
      guildId: req.guildId!,
      actorId: session.userId,
      actorTag: session.username,
      action: "automation.update",
      target: (updated ?? existing).name,
      detail: patch.enabled === undefined ? "settings changed" : patch.enabled ? "enabled" : "disabled",
    });
    res.json(updated);
  } catch (error) {
    next(error);
  }
});

automationsRouter.delete("/:automationId", (req, res, next) => {
  try {
    const id = Number(req.params.automationId);
    if (!Number.isInteger(id) || id <= 0) throw badRequest("Invalid automation id");
    const existing = getAutomation(req.guildId!, id);
    if (!existing) throw notFound("That automation does not exist");
    deleteAutomation(req.guildId!, id);
    const session = req.session!;
    writeAudit({
      guildId: req.guildId!,
      actorId: session.userId,
      actorTag: session.username,
      action: "automation.delete",
      target: existing.name,
      detail: existing.kind,
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});
