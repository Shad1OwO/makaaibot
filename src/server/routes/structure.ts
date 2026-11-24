import { Router } from "express";
import { HttpError, badRequest, conflict, forbidden, notFound, parseBody } from "../lib/http.js";
import {
  channelCreateSchema,
  channelPatchSchema,
  deleteConfirmSchema,
  reorderSchema,
  roleCreateSchema,
  rolePatchSchema,
} from "../../shared/schemas.js";
import {
  createChannelOp,
  createRoleOp,
  deleteChannelOp,
  deleteRoleOp,
  MISSING_MANAGE_CHANNELS,
  MISSING_MANAGE_ROLES,
  patchChannelOp,
  patchRoleOp,
  reorderChannelsOp,
  reorderRolesOp,
  ROLE_HIERARCHY,
  structureSnapshot,
} from "../services/structure.js";
import { writeAudit } from "../db/repos.js";

export const structureRouter = Router();

/** Discord errors are surfaced as 409 with the raw message so the panel can explain them. */
function translate(error: unknown): never {
  if (error instanceof HttpError) throw error;
  const message = error instanceof Error ? error.message : "Discord rejected the change";
  if (message === MISSING_MANAGE_CHANNELS || message === MISSING_MANAGE_ROLES) throw forbidden(message);
  if (message === ROLE_HIERARCHY) throw conflict(message);
  if (/Unknown Channel|Unknown Role/i.test(message)) throw notFound(message);
  if (/Missing Permissions|Missing Access/i.test(message)) throw forbidden(message);
  throw conflict(message);
}

structureRouter.get("/", async (req, res, next) => {
  try {
    const snapshot = await structureSnapshot(req.guildId!);
    res.json(snapshot);
  } catch (error) {
    next(error);
  }
});

/* ---------------------------------------------------------------- channels */

structureRouter.post("/channels", async (req, res, next) => {
  try {
    const input = parseBody(channelCreateSchema, req.body);
    await createChannelOp(req.guildId!, input);
    const session = req.session!;
    writeAudit({
      guildId: req.guildId!,
      actorId: session.userId,
      actorTag: session.username,
      action: "structure.channel.create",
      target: (input.kind === "category" ? "category " : "#") + input.name,
      detail: "via panel",
    });
    res.status(201).json(await structureSnapshot(req.guildId!));
  } catch (error) {
    try { translate(error); } catch (translated) { next(translated); }
  }
});

structureRouter.patch("/channels/:channelId", async (req, res, next) => {
  try {
    const patch = parseBody(channelPatchSchema, req.body);
    await patchChannelOp(req.guildId!, req.params.channelId!, patch);
    const session = req.session!;
    writeAudit({
      guildId: req.guildId!,
      actorId: session.userId,
      actorTag: session.username,
      action: "structure.channel.edit",
      target: "channel " + req.params.channelId,
      detail: Object.keys(patch).join(", ") || "no changes",
    });
    res.json(await structureSnapshot(req.guildId!));
  } catch (error) {
    try { translate(error); } catch (translated) { next(translated); }
  }
});

structureRouter.delete("/channels/:channelId", async (req, res, next) => {
  try {
    const body = parseBody(deleteConfirmSchema, req.body ?? {});
    const snapshot = await structureSnapshot(req.guildId!);
    const channel = snapshot.channels.find((item: { id: string }) => item.id === req.params.channelId);
    if (!channel) throw notFound("That channel no longer exists");
    if (body.confirm !== channel.name) {
      throw badRequest("Type the channel name exactly to confirm: " + channel.name);
    }
    const deleted = await deleteChannelOp(req.guildId!, req.params.channelId!);
    const session = req.session!;
    writeAudit({
      guildId: req.guildId!,
      actorId: session.userId,
      actorTag: session.username,
      action: "structure.channel.delete",
      target: "#" + deleted,
      detail: "via panel",
    });
    res.json(await structureSnapshot(req.guildId!));
  } catch (error) {
    try { translate(error); } catch (translated) { next(translated); }
  }
});

structureRouter.post("/channels/reorder", async (req, res, next) => {
  try {
    const { items } = parseBody(reorderSchema, req.body);
    await reorderChannelsOp(req.guildId!, items);
    const session = req.session!;
    writeAudit({
      guildId: req.guildId!,
      actorId: session.userId,
      actorTag: session.username,
      action: "structure.channel.reorder",
      target: items.length + " channels",
      detail: "via panel",
    });
    res.json(await structureSnapshot(req.guildId!));
  } catch (error) {
    try { translate(error); } catch (translated) { next(translated); }
  }
});

/* ------------------------------------------------------------------- roles */

structureRouter.post("/roles", async (req, res, next) => {
  try {
    const input = parseBody(roleCreateSchema, req.body);
    await createRoleOp(req.guildId!, input);
    const session = req.session!;
    writeAudit({
      guildId: req.guildId!,
      actorId: session.userId,
      actorTag: session.username,
      action: "structure.role.create",
      target: input.name,
      detail: "via panel",
    });
    res.status(201).json(await structureSnapshot(req.guildId!));
  } catch (error) {
    try { translate(error); } catch (translated) { next(translated); }
  }
});

structureRouter.patch("/roles/:roleId", async (req, res, next) => {
  try {
    const patch = parseBody(rolePatchSchema, req.body);
    await patchRoleOp(req.guildId!, req.params.roleId!, patch);
    const session = req.session!;
    writeAudit({
      guildId: req.guildId!,
      actorId: session.userId,
      actorTag: session.username,
      action: "structure.role.edit",
      target: "role " + req.params.roleId,
      detail: Object.keys(patch).join(", ") || "no changes",
    });
    res.json(await structureSnapshot(req.guildId!));
  } catch (error) {
    try { translate(error); } catch (translated) { next(translated); }
  }
});

structureRouter.delete("/roles/:roleId", async (req, res, next) => {
  try {
    const body = parseBody(deleteConfirmSchema, req.body ?? {});
    const snapshot = await structureSnapshot(req.guildId!);
    const role = snapshot.roles.find((item: { id: string }) => item.id === req.params.roleId);
    if (!role) throw notFound("That role no longer exists");
    if (body.confirm !== role.name) {
      throw badRequest("Type the role name exactly to confirm: " + role.name);
    }
    const deleted = await deleteRoleOp(req.guildId!, req.params.roleId!);
    const session = req.session!;
    writeAudit({
      guildId: req.guildId!,
      actorId: session.userId,
      actorTag: session.username,
      action: "structure.role.delete",
      target: deleted,
      detail: "via panel",
    });
    res.json(await structureSnapshot(req.guildId!));
  } catch (error) {
    try { translate(error); } catch (translated) { next(translated); }
  }
});

structureRouter.post("/roles/reorder", async (req, res, next) => {
  try {
    const { items } = parseBody(reorderSchema, req.body);
    await reorderRolesOp(req.guildId!, items);
    const session = req.session!;
    writeAudit({
      guildId: req.guildId!,
      actorId: session.userId,
      actorTag: session.username,
      action: "structure.role.reorder",
      target: items.length + " roles",
      detail: "via panel",
    });
    res.json(await structureSnapshot(req.guildId!));
  } catch (error) {
    try { translate(error); } catch (translated) { next(translated); }
  }
});
