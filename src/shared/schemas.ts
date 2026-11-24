import { z } from "zod";
import { AUTOMATION_KINDS, LOG_EVENTS, MAX_AUTORESPONDER_TRIGGER, MAX_CASE_REASON, MAX_TEMPLATE, MOD_ACTIONS } from "./constants.js";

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
