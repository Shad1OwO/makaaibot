import type {
  ApiError,
  Automation,
  AutomationConfig,
  AuditEntry,
  BotStatus,
  GuildSettings,
  GuildSummary,
  MemberRisk,
  ModAction,
  ModCase,
  OverviewStats,
  Paginated,
  SessionResponse,
  SettingsPatch,
} from "@shared/types";

export class ApiRequestError extends Error {
  code: string;
  status: number;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const text = await response.text();
  const payload: unknown = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const error = (payload as ApiError | null)?.error;
    throw new ApiRequestError(
      response.status,
      error?.code ?? "unknown_error",
      error?.message ?? "Request failed (" + response.status + ")",
      error?.details,
    );
  }
  return payload as T;
}

function query(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const asString = search.toString();
  return asString ? "?" + asString : "";
}

export const api = {
  session: () => request<SessionResponse>("/api/session"),
  demoLogin: () => request<{ ok: boolean }>("/auth/demo", { method: "POST", body: "{}" }),
  logout: () => request<{ ok: boolean }>("/auth/logout", { method: "POST", body: "{}" }),
  guilds: () => request<GuildSummary[]>("/api/guilds"),
  overview: (guildId: string) => request<OverviewStats>("/api/guilds/" + guildId + "/overview"),
  meta: (guildId: string) =>
    request<{
      id: string;
      name: string;
      iconUrl: string | null;
      memberCount: number;
      onlineCount: number | null;
      channels: import("@shared/types").GuildChannel[];
      roles: import("@shared/types").GuildRole[];
      members: import("@shared/types").DiscordMember[];
      settings: GuildSettings;
    }>("/api/guilds/" + guildId + "/meta"),
  settings: (guildId: string) => request<GuildSettings>("/api/guilds/" + guildId + "/settings"),
  saveSettings: (guildId: string, patch: SettingsPatch) =>
    request<GuildSettings>("/api/guilds/" + guildId + "/settings", { method: "PATCH", body: JSON.stringify(patch) }),
  cases: (
    guildId: string,
    params: { action?: string; status?: string; search?: string; page?: number; pageSize?: number; userId?: string },
  ) => request<Paginated<ModCase>>("/api/guilds/" + guildId + "/moderation/cases" + query(params)),
  act: (
    guildId: string,
    body: { action: ModAction; userId: string; reason?: string; durationSeconds?: number; notify?: boolean },
  ) => request<ModCase>("/api/guilds/" + guildId + "/moderation/actions", { method: "POST", body: JSON.stringify(body) }),
  revokeCase: (guildId: string, caseId: number, reason?: string) =>
    request<{ ok: boolean; case: ModCase }>("/api/guilds/" + guildId + "/moderation/cases/" + caseId + "/revoke", {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  members: (guildId: string, params: { search?: string; sort?: string; page?: number; pageSize?: number }) =>
    request<Paginated<MemberRisk>>("/api/guilds/" + guildId + "/members" + query(params)),
  automations: (guildId: string) => request<{ items: Automation[] }>("/api/guilds/" + guildId + "/automations"),
  createAutomation: (guildId: string, body: { kind: string; name: string; enabled: boolean; config: AutomationConfig }) =>
    request<Automation>("/api/guilds/" + guildId + "/automations", { method: "POST", body: JSON.stringify(body) }),
  updateAutomation: (
    guildId: string,
    id: number,
    body: { name?: string; enabled?: boolean; config?: AutomationConfig },
  ) => request<Automation>("/api/guilds/" + guildId + "/automations/" + id, { method: "PATCH", body: JSON.stringify(body) }),
  deleteAutomation: (guildId: string, id: number) =>
    request<{ ok: boolean }>("/api/guilds/" + guildId + "/automations/" + id, { method: "DELETE" }),
  audit: (guildId: string, params: { search?: string; page?: number; pageSize?: number }) =>
    request<Paginated<AuditEntry>>("/api/guilds/" + guildId + "/audit" + query(params)),
  bot: () => request<BotStatus & { inviteUrl: string | null; demoSeed: { generatedAt: string | null } | null }>("/api/system/bot"),
  reseed: () => request<{ ok: boolean }>("/api/system/demo/reseed", { method: "POST", body: "{}" }),
};
