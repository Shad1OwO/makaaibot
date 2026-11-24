import { useEffect, useMemo, useState } from "react";
import { Check, Hash, RotateCcw, ShieldCheck } from "lucide-react";
import type { GuildSettings, LogEvent, SettingsPatch } from "@shared/types";
import { LOG_EVENTS, LOG_EVENT_META } from "@shared/constants";
import { api } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { useApp } from "../state/app";
import { PageHeader } from "../components/PageHeader";
import { Button, Chip, Field, Panel, PanelHeader, Skeleton, Toggle, inputClass, selectClass, textareaClass } from "../components/ui";

const TIMEZONES = [
  "UTC",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Bangkok",
  "Asia/Singapore",
  "Asia/Tokyo",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Australia/Sydney",
];

export function Settings() {
  const { activeGuild, activeGuildId, toast, reloadGuilds } = useApp();
  const data = useAsync(() => (activeGuildId ? api.meta(activeGuildId) : Promise.reject(new Error("no guild"))), [activeGuildId]);
  const [draft, setDraft] = useState<GuildSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (data.data) {
      setDraft(data.data.settings);
      setDirty(false);
    }
  }, [data.data]);

  const channels = data.data?.channels ?? [];
  const roles = useMemo(() => (data.data?.roles ?? []).filter((role) => role.assignable), [data.data]);

  if (!activeGuild) return null;
  if (data.loading && !draft) {
    return (
      <div>
        <PageHeader guild={activeGuild} eyebrow="Settings" title="Server configuration" />
        <div className="grid gap-3 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-[220px]" />
          ))}
        </div>
      </div>
    );
  }
  if (!draft) return null;

  function patch(update: Partial<GuildSettings>) {
    setDraft((current) => (current ? { ...current, ...update } : current));
    setDirty(true);
  }

  async function save() {
    if (!draft) return;
    setBusy(true);
    try {
      const payload: SettingsPatch = {
        locale: draft.locale,
        timezone: draft.timezone,
        modLogEnabled: draft.modLogEnabled,
        modLogChannelId: draft.modLogChannelId,
        dmOnAction: draft.dmOnAction,
        welcomeEnabled: draft.welcomeEnabled,
        welcomeChannelId: draft.welcomeChannelId,
        welcomeMessage: draft.welcomeMessage,
        welcomeDm: draft.welcomeDm,
        autoroleEnabled: draft.autoroleEnabled,
        autoroleRoleIds: draft.autoroleRoleIds,
        loggingEnabled: draft.loggingEnabled,
        loggingChannelId: draft.loggingChannelId,
        loggingEvents: draft.loggingEvents,
        requireReason: draft.requireReason,
        escalationWindowHours: draft.escalationWindowHours,
      };
      await api.saveSettings(activeGuild!.id, payload);
      toast("Settings saved", "ok");
      setDirty(false);
      reloadGuilds();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save settings", "error");
    } finally {
      setBusy(false);
    }
  }

  function toggleLogEvent(event: LogEvent) {
    const events = draft!.loggingEvents.includes(event)
      ? draft!.loggingEvents.filter((value) => value !== event)
      : [...draft!.loggingEvents, event];
    patch({ loggingEvents: events });
  }

  function toggleRole(roleId: string) {
    const next = draft!.autoroleRoleIds.includes(roleId)
      ? draft!.autoroleRoleIds.filter((value) => value !== roleId)
      : [...draft!.autoroleRoleIds, roleId];
    patch({ autoroleRoleIds: next });
  }

  return (
    <div>
      <PageHeader
        guild={activeGuild}
        eyebrow="Settings"
        title="Server configuration"
        subtitle="Channels, policy toggles and the defaults the bot follows on every event."
        actions={
          <>
            {dirty ? <Chip tone="warn">unsaved changes</Chip> : <Chip tone="ok">in sync</Chip>}
            <Button variant="ghost" size="md" onClick={() => { if (data.data) setDraft(data.data.settings); setDirty(false); }} disabled={!dirty}>
              <RotateCcw className="size-3.5" /> Reset
            </Button>
            <Button variant="primary" size="md" loading={busy} onClick={save} disabled={!dirty}>
              <Check className="size-3.5" /> Save
            </Button>
          </>
        }
      />

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel className="animate-rise">
          <PanelHeader title="Moderation policy" hint="How strict the team wants moderation to be." />
          <div className="mt-4 space-y-3">
            <Field label="Moderation log channel">
              {(id) => (
                <select id={id} value={draft.modLogChannelId ?? ""} onChange={(event) => patch({ modLogChannelId: event.target.value || null })} className={selectClass}>
                  <option value="">No channel</option>
                  {channels.filter((channel) => channel.type === "text").map((channel) => (
                    <option key={channel.id} value={channel.id}>#{channel.name}</option>
                  ))}
                </select>
              )}
            </Field>
            <Toggle checked={draft.requireReason} onChange={(value) => patch({ requireReason: value })} label="Require a reason for kicks, bans and timeouts" />
            <Toggle checked={draft.dmOnAction} onChange={(value) => patch({ dmOnAction: value })} label="DM the member when an action is applied" />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Escalation window (hours)">
                {(id) => (
                  <input id={id} type="number" min={0} max={720} value={draft.escalationWindowHours} onChange={(event) => patch({ escalationWindowHours: Math.max(0, Number(event.target.value) || 0) })} className={inputClass} />
                )}
              </Field>
              <Field label="Timezone">
                {(id) => (
                  <select id={id} value={draft.timezone} onChange={(event) => patch({ timezone: event.target.value })} className={selectClass}>
                    {TIMEZONES.map((zone) => (
                      <option key={zone} value={zone}>{zone}</option>
                    ))}
                  </select>
                )}
              </Field>
            </div>
          </div>
        </Panel>

        <Panel className="animate-rise">
          <PanelHeader title="Event logging" hint="Mirror join, leave and moderation events into a channel." />
          <div className="mt-4 space-y-3">
            <Toggle checked={draft.loggingEnabled} onChange={(value) => patch({ loggingEnabled: value })} label="Enable event logging" />
            <Field label="Log channel">
              {(id) => (
                <select id={id} value={draft.loggingChannelId ?? ""} onChange={(event) => patch({ loggingChannelId: event.target.value || null })} className={selectClass}>
                  <option value="">No channel</option>
                  {channels.filter((channel) => channel.type === "text").map((channel) => (
                    <option key={channel.id} value={channel.id}>#{channel.name}</option>
                  ))}
                </select>
              )}
            </Field>
            <div>
              <p className="mb-2 text-[12px] font-medium uppercase tracking-[0.09em] text-fg-dim">Events</p>
              <div className="flex flex-wrap gap-1.5">
                {LOG_EVENTS.map((event) => {
                  const active = draft.loggingEvents.includes(event);
                  return (
                    <button
                      key={event}
                      onClick={() => toggleLogEvent(event)}
                      className={
                        "h-8 rounded-full border px-3 text-[12px] transition-all " +
                        (active ? "border-sea-400/50 bg-sea-400/12 text-sea-300" : "border-line-strong bg-white/[0.025] text-fg-muted hover:text-fg-soft")
                      }
                    >
                      {LOG_EVENT_META[event].label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </Panel>

        <Panel className="animate-rise">
          <PanelHeader title="Welcomer defaults" hint="Used when no welcome automation is configured." />
          <div className="mt-4 space-y-3">
            <Toggle checked={draft.welcomeEnabled} onChange={(value) => patch({ welcomeEnabled: value })} label="Enable welcome message" />
            <Field label="Welcome channel">
              {(id) => (
                <select id={id} value={draft.welcomeChannelId ?? ""} onChange={(event) => patch({ welcomeChannelId: event.target.value || null })} className={selectClass}>
                  <option value="">No channel</option>
                  {channels.filter((channel) => channel.type === "text").map((channel) => (
                    <option key={channel.id} value={channel.id}>#{channel.name}</option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Message template" hint="Variables: {user}, {server}, {memberCount}">
              {(id) => (
                <textarea id={id} value={draft.welcomeMessage} onChange={(event) => patch({ welcomeMessage: event.target.value })} className={textareaClass} />
              )}
            </Field>
            <Toggle checked={draft.welcomeDm} onChange={(value) => patch({ welcomeDm: value })} label="Send welcome message as a DM too" />
          </div>
        </Panel>

        <Panel className="animate-rise">
          <PanelHeader title="Auto roles" hint="Roles granted to members the moment they join." />
          <div className="mt-4 space-y-3">
            <Toggle checked={draft.autoroleEnabled} onChange={(value) => patch({ autoroleEnabled: value })} label="Enable auto roles" />
            <div className="max-h-[210px] space-y-1 overflow-y-auto rounded-[0.7rem] border border-line-strong bg-ink-850/60 p-2">
              {roles.map((role) => {
                const active = draft.autoroleRoleIds.includes(role.id);
                return (
                  <button
                    key={role.id}
                    onClick={() => toggleRole(role.id)}
                    className={
                      "flex w-full items-center gap-2.5 rounded-[0.55rem] px-2 py-1.5 text-left text-[12.5px] transition-colors " +
                      (active ? "bg-crab-500/12 text-crab-300" : "text-fg-muted hover:bg-white/[0.04] hover:text-fg-soft")
                    }
                  >
                    <span className="size-2.5 rounded-full" style={{ background: role.color ? "#" + role.color.toString(16).padStart(6, "0") : "#6b7387" }} />
                    <span className="flex-1 truncate">{role.name}</span>
                    {active ? <Check className="size-3.5" /> : null}
                  </button>
                );
              })}
              {roles.length === 0 ? <p className="px-2 py-1 text-[12px] text-fg-dim">No assignable roles for the bot.</p> : null}
            </div>
            <div className="flex items-center gap-2 rounded-[0.7rem] border border-line bg-white/[0.02] px-3 py-2.5 text-[11.5px] leading-relaxed text-fg-muted">
              <ShieldCheck className="size-3.5 shrink-0 text-fg-dim" />
              The bot only grants roles that sit below its own role in the Discord hierarchy.
            </div>
          </div>
        </Panel>
      </div>

      <Panel className="mt-3 animate-rise">
        <PanelHeader title="Locale and identifiers" hint="Panel display preferences and the raw ids used by the API." />
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <Field label="Panel language">
            {(id) => (
              <select id={id} value={draft.locale} onChange={(event) => patch({ locale: event.target.value })} className={selectClass}>
                <option value="en">English</option>
                <option value="th">Thai</option>
                <option value="de">German</option>
                <option value="fr">French</option>
              </select>
            )}
          </Field>
          <div className="md:col-span-2">
            <p className="mb-1.5 text-[12px] font-medium uppercase tracking-[0.09em] text-fg-dim">Identifiers</p>
            <div className="flex flex-wrap gap-2">
              <Chip tone="neutral">
                <Hash className="size-3" /> guild {draft.guildId}
              </Chip>
              <Chip tone="neutral">updated {draft.updatedAt ? new Date(draft.updatedAt).toLocaleString() : "never"}</Chip>
            </div>
          </div>
        </div>
      </Panel>
    </div>
  );
}
