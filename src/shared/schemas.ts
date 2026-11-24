import { z } from "zod";
import { AUTOMATION_KINDS, CHANNEL_KINDS, CHANNEL_NAME_MAX, LOG_EVENTS, MAX_AUTORESPONDER_TRIGGER, MAX_CASE_REASON, MAX_TEMPLATE, MOD_ACTIONS, ROLE_NAME_MAX, SLOWMODE_MAX } from "./constants.js";

const snowflake = z.string().regex(/^\d{6,20}$/, "Expected a Discord snowflake id");
const optionalSnowflake = z.union([snowflake, z.null()]);

export const logEventSchema = z.enum(LOG_EVENTS);
export const automationKindSchema = z.enum(AUTOMATION_KINDS);
export const modActionSchema = z.enum(MOD_ACTIONS);

export const settingsPatchSchema = z
  .object({
    locale: z.string().min(2).max(20).optional(),
    timezone: z.string().min(1).max(60).optional(),
    modLogEnabled: z.boolean().optional(),
    modLogChannelId: optionalSnowflake.optional(),
    dmOnAction: z.boolean().optional(),
    welcomeEnabled: z.boolean().optional(),
    welcomeChannelId: optionalSnowflake.optional(),
    welcomeMessage: z.string().max(MAX_TEMPLATE).optional(),
    welcomeDm: z.boolean().optional(),
    autoroleEnabled: z.boolean().optional(),
    autoroleRoleIds: z.array(snowflake).max(10).optional(),
    loggingEnabled: z.boolean().optional(),
    loggingChannelId: optionalSnowflake.optional(),
    loggingEvents: z.array(logEventSchema).max(LOG_EVENTS.length).optional(),
    requireReason: z.boolean().optional(),
    escalationWindowHours: z.number().int().min(0).max(720).optional(),
  })
  .strict();

export const modActionBodySchema = z
  .object({
    action: modActionSchema,
    userId: snowflake,
    reason: z.string().trim().max(MAX_CASE_REASON).optional(),
    durationSeconds: z.number().int().min(60).max(60 * 60 * 24 * 28).optional(),
    /** Message the member sees when they are warned (optional). */
    notify: z.boolean().optional(),
  })
  .strict();

export const caseRevokeSchema = z.object({ reason: z.string().trim().max(MAX_CASE_REASON).optional() }).strict();

export const caseListQuerySchema = z
  .object({
    action: z.union([modActionSchema, z.literal("all")]).default("all"),
    status: z.enum(["all", "active", "expired", "revoked"]).default("all"),
    search: z.string().trim().max(200).default(""),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(5).max(100).default(20),
    userId: snowflake.optional(),
  })
  .strict();

export const memberListQuerySchema = z
  .object({
    search: z.string().trim().max(200).default(""),
    sort: z.enum(["joined", "name", "risk"]).default("joined"),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(5).max(200).default(25),
  })
  .strict();

export const automationConfigSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("welcome"), channelId: optionalSnowflake, message: z.string().max(MAX_TEMPLATE), dm: z.boolean(), embed: z.boolean() }),
  z.object({ type: z.literal("autorole"), roleIds: z.array(snowflake).max(10), delaySeconds: z.number().int().min(0).max(3600) }),
  z
    .object({
      type: z.literal("autoresponder"),
      trigger: z.string().trim().min(1).max(MAX_AUTORESPONDER_TRIGGER),
      match: z.enum(["contains", "exact", "starts"]),
      response: z.string().trim().min(1).max(MAX_TEMPLATE),
      reply: z.boolean(),
    })
    .strict(),
  z.object({ type: z.literal("logging"), channelId: optionalSnowflake, events: z.array(logEventSchema).max(LOG_EVENTS.length) }),
]);

export const automationCreateSchema = z
  .object({
    kind: automationKindSchema,
    name: z.string().trim().min(1).max(60),
    enabled: z.boolean().default(true),
    config: z.unknown(),
  })
  .strict()
  .transform((value, ctx) => {
    const config = automationConfigSchema.safeParse(value.config);
    if (!config.success) {
      ctx.addIssue({ code: "custom", message: "Automation config does not match its kind", path: ["config"] });
      return z.NEVER;
    }
    if (config.data.type !== value.kind) {
      ctx.addIssue({ code: "custom", message: `Config type "${config.data.type}" does not match kind "${value.kind}"`, path: ["config", "type"] });
      return z.NEVER;
    }
    return { ...value, config: config.data };
  });

export const automationPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    enabled: z.boolean().optional(),
    config: z.unknown().optional(),
  })
  .strict();

export const auditQuerySchema = z
  .object({
    search: z.string().trim().max(200).default(""),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(5).max(100).default(25),
  })
  .strict();

export const idParamSchema = z.string().regex(/^\d{6,20}$/);

export type SettingsPatchInput = z.infer<typeof settingsPatchSchema>;
export type ModActionInput = z.infer<typeof modActionBodySchema>;
export type AutomationCreateInput = z.infer<typeof automationCreateSchema>;
export type AutomationPatchInput = z.infer<typeof automationPatchSchema>;

/* ------------------------------------------------------- server structure */

const channelName = z
  .string()
  .trim()
  .min(1, "Channel name is required")
  .max(CHANNEL_NAME_MAX)
  .refine((value) => !/^[#\s]|\s$/.test(value), "Channel names cannot start with # or whitespace");

const topic = z.string().max(1024, "Topics are limited to 1024 characters");

export const channelCreateSchema = z
  .object({
    name: channelName,
    kind: z.enum(CHANNEL_KINDS),
    parentId: optionalSnowflake,
    topic: topic.optional(),
    nsfw: z.boolean().optional(),
    slowmodeSeconds: z.number().int().min(0).max(SLOWMODE_MAX).optional(),
    userLimit: z.number().int().min(0).max(99).optional(),
  })
  .strict()
  .refine((value) => value.kind === "category" || value.parentId !== undefined, {
    message: "Pick a category (or explicitly choose none)",
    path: ["parentId"],
  })
  .refine((value) => !(value.kind === "category" && value.parentId), {
    message: "Categories cannot be nested inside another category",
    path: ["parentId"],
  });

export const channelPatchSchema = z
  .object({
    name: channelName.optional(),
    topic: z.union([topic, z.null()]).optional(),
    nsfw: z.boolean().optional(),
    slowmodeSeconds: z.number().int().min(0).max(SLOWMODE_MAX).optional(),
    userLimit: z.number().int().min(0).max(99).optional(),
    parentId: optionalSnowflake.optional(),
  })
  .strict();

const permissionsBitfield = z
  .string()
  .regex(/^\d{1,20}$/, "Permissions must be a decimal bitfield")
  .refine((value) => {
    try {
      return BigInt(value) >= 0n;
    } catch {
      return false;
    }
  }, "Permissions bitfield is out of range");

const roleName = z.string().trim().min(1, "Role name is required").max(ROLE_NAME_MAX);
const roleColor = z.number().int().min(0).max(0xffffff);

export const roleCreateSchema = z
  .object({
    name: roleName,
    color: roleColor,
    hoist: z.boolean(),
    mentionable: z.boolean(),
    permissions: permissionsBitfield,
  })
  .strict();

export const rolePatchSchema = z
  .object({
    name: roleName.optional(),
    color: roleColor.optional(),
    hoist: z.boolean().optional(),
    mentionable: z.boolean().optional(),
    permissions: permissionsBitfield.optional(),
  })
  .strict();

export const reorderSchema = z
  .object({
    items: z
      .array(z.object({ id: snowflake, position: z.number().int().min(0).max(9999) }).strict())
      .min(1)
      .max(200),
  })
  .strict();

const emojiValue = z.string().trim().min(1, "An emoji is required").max(64);

export const reactionPanelSchema = z
  .object({
    channelId: snowflake,
    title: z.string().trim().min(1, "Give the panel a title").max(120),
    description: z.string().trim().max(1500).default(""),
    mode: z.enum(["single", "multiple"]),
    color: z.number().int().min(0).max(0xffffff),
    requireRoleId: optionalSnowflake,
    entries: z
      .array(
        z.object({
          emoji: emojiValue,
          roleId: snowflake,
          label: z.string().trim().max(100).default(""),
        }).strict(),
      )
      .min(1, "Add at least one emoji to role mapping")
      .max(20, "Discord allows 20 reactions per message"),
  })
  .strict()
  .superRefine((value, ctx) => {
    const emojis = value.entries.map((entry) => entry.emoji);
    const duplicates = emojis.filter((emoji, index) => emojis.indexOf(emoji) !== index);
    for (const emoji of duplicates) {
      ctx.addIssue({ code: "custom", message: "Duplicate emoji: " + emoji, path: ["entries"] });
    }
    const roles = value.entries.map((entry) => entry.roleId);
    if (value.mode === "single" && new Set(roles).size !== roles.length) {
      ctx.addIssue({ code: "custom", message: "Single-pick panels need one unique role per emoji", path: ["entries"] });
    }
  });

export const reactionToggleSchema = z.object({ enabled: z.boolean() }).strict();
export const reactionRepostSchema = z.object({}).strict().default({});

export const deleteConfirmSchema = z
  .object({
    /** Must equal the channel/role name; guards against misclicks. */
    confirm: z.string().min(1).max(120),
  })
  .strict();

export type ChannelCreateInput = z.infer<typeof channelCreateSchema>;
export type ChannelPatchInput = z.infer<typeof channelPatchSchema>;
export type RoleCreateInput = z.infer<typeof roleCreateSchema>;
export type RolePatchInput = z.infer<typeof rolePatchSchema>;

export type ReactionPanelPayload = z.infer<typeof reactionPanelSchema>;
