import { useMemo, useState } from "react";
import { Activity, ArrowRight, MessageSquare, Plus, Power, Shield, Sparkles, Trash2, UserPlus } from "lucide-react";
import type { Automation, AutomationConfig, AutomationKind } from "@shared/types";
import { AUTOMATION_KIND_META } from "@shared/constants";
import { api } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { useApp } from "../state/app";
import { PageHeader } from "../components/PageHeader";
import { Button, Chip, EmptyState, Panel, PanelHeader, Skeleton, Toggle } from "../components/ui";
import { relativeTime } from "../lib/format";

const ICONS: Record<AutomationKind, typeof Sparkles> = {
  welcome: UserPlus,
  autorole: Shield,
  autoresponder: MessageSquare,
  logging: Activity,
};

const DEFAULT_CONFIG: Record<AutomationKind, AutomationConfig> = {
  welcome: { type: "welcome", channelId: null, message: "Welcome to {server}, {user}! You are member #{memberCount}.", dm: false, embed: false },
  autorole: { type: "autorole", roleIds: [], delaySeconds: 0 },
  autoresponder: { type: "autoresponder", trigger: "how do i get roles", match: "contains", response: "Check the pinned message in #rules.", reply: true },
  logging: { type: "logging", channelId: null, events: ["member_join", "member_leave", "mod_action"] },
};

export function Automations() {
  const { activeGuild, activeGuildId, toast } = useApp();
  const list = useAsync(() => (activeGuildId ? api.automations(activeGuildId) : Promise.reject(new Error("no guild"))), [activeGuildId]);
  const meta = useAsync(() => (activeGuildId ? api.meta(activeGuildId) : Promise.reject(new Error("no guild"))), [activeGuildId]);
  const [filter, setFilter] = useState<AutomationKind | "all">("all");
  const [editorFor, setEditorFor] = useState<number | "new" | null>(null);

  const items = useMemo(() => {
    const all = list.data?.items ?? [];
    return filter === "all" ? all : all.filter((item) => item.kind === filter);
  }, [list.data, filter]);

  if (!activeGuild) return null;
  const channels = meta.data?.channels ?? [];
  const roles = meta.data?.roles ?? [];

  async function toggleAutomation(automation: Automation) {
    try {
      await api.updateAutomation(activeGuild!.id, automation.id, { enabled: !automation.enabled });
      toast(automation.name + (automation.enabled ? " disabled" : " enabled"), "ok");
      list.reload();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update automation", "error");
    }
  }

  async function removeAutomation(automation: Automation) {
    try {
      await api.deleteAutomation(activeGuild!.id, automation.id);
      toast(automation.name + " deleted", "ok");
      list.reload();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not delete automation", "error");
    }
  }

  const kinds: (AutomationKind | "all")[] = ["all", "welcome", "autorole", "autoresponder", "logging"];

  return (
    <div>
      <PageHeader
        guild={activeGuild}
        eyebrow="Automations"
        title="Join flows and responders"
        subtitle="Configure what happens when someone joins, leaves, talks or gets moderated."
        actions={
          <Button variant="primary" size="md" onClick={() => setEditorFor("new")}>
            <Plus className="size-3.5" /> New automation
          </Button>
        }
      >
        <div className="flex flex-wrap gap-1.5">
          {kinds.map((kind) => (
            <button
              key={kind}
              onClick={() => setFilter(kind)}
              className={
                "h-8 rounded-full border px-3 text-[12px] transition-all duration-200 " +
                (filter === kind
                  ? "border-crab-500/50 bg-crab-500/12 text-crab-300"
                  : "border-line-strong bg-white/[0.025] text-fg-muted hover:bg-white/[0.06] hover:text-fg-soft")
              }
            >
              {kind === "all" ? "All" : AUTOMATION_KIND_META[kind].label}
            </button>
          ))}
        </div>
      </PageHeader>

      {editorFor ? (
        <AutomationEditor
          guildId={activeGuild.id}
          channels={channels}
          roles={roles}
          existing={editorFor === "new" ? null : list.data?.items.find((item) => item.id === editorFor) ?? null}
          onClose={() => setEditorFor(null)}
          onSaved={() => {
            setEditorFor(null);
            list.reload();
          }}
        />
      ) : null}

      {list.loading && !list.data ? (
        <div className="grid gap-3 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-[150px]" />
          ))}
        </div>
      ) : null}

      <div className="grid gap-3 md:grid-cols-2">
        {items.map((automation) => {
          const Icon = ICONS[automation.kind];
          const info = AUTOMATION_KIND_META[automation.kind];
          return (
            <Panel key={automation.id} hover className="animate-rise">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <span className="grid size-8 place-items-center rounded-[0.6rem] border border-line-strong bg-white/[0.04]">
                    <Icon className="size-4 text-crab-400" />
                  </span>
                  <div>
                    <p className="font-display text-[13.5px] font-semibold text-fg">{automation.name}</p>
                    <p className="text-[11px] uppercase tracking-[0.1em] text-fg-dim">{info.label}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => void toggleAutomation(automation)}
                    className={
                      "rounded-[0.55rem] border p-1.5 transition-colors " +
                      (automation.enabled
                        ? "border-[#1d5142] bg-[#0f2a24] text-[#77e3bf] hover:bg-[#13362d]"
                        : "border-line-strong bg-white/[0.03] text-fg-dim hover:text-fg-muted")
                    }
                    title={automation.enabled ? "Disable" : "Enable"}
                  >
                    <Power className="size-3.5" />
                  </button>
                  <button
                    onClick={() => setEditorFor(automation.id)}
                    className="rounded-[0.55rem] border border-line-strong bg-white/[0.03] p-1.5 text-fg-dim transition-colors hover:text-fg-soft"
                    title="Edit"
                  >
                    <ArrowRight className="size-3.5" />
                  </button>
                  <button
                    onClick={() => void removeAutomation(automation)}
                    className="rounded-[0.55rem] border border-line-strong bg-white/[0.03] p-1.5 text-fg-dim transition-colors hover:border-[#5b232b] hover:text-[#ff9f9a]"
                    title="Delete"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>

              <p className="mt-3 min-h-[34px] text-[12px] leading-relaxed text-fg-muted">{describeConfig(automation.config, channels, roles)}</p>

              <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
                <Chip tone={automation.enabled ? "ok" : "neutral"}>{automation.enabled ? "live" : "paused"}</Chip>
                <span className="text-[11px] text-fg-dim">
                  {automation.triggerCount} triggers
                  {automation.lastTriggeredAt ? " - last " + relativeTime(automation.lastTriggeredAt) : ""}
                </span>
              </div>
            </Panel>
          );
        })}
      </div>

      {items.length === 0 && list.data ? (
        <EmptyState
          title="No automations in this filter"
          hint="Add a welcome flow or an auto responder - it will run on the next matching event."
          action={
            <Button variant="primary" size="sm" onClick={() => setEditorFor("new")}>
              <Plus className="size-3.5" /> New automation
            </Button>
          }
        />
      ) : null}
    </div>
  );
}

function channelName(channels: { id: string; name: string }[], id: string | null): string {
  if (!id) return "no channel";
  return "#" + (channels.find((channel) => channel.id === id)?.name ?? id);
}

function describeConfig(
  config: AutomationConfig,
  channels: { id: string; name: string }[],
  roles: { id: string; name: string }[],
): string {
  if (config.type === "welcome") {
    return "Posts in " + channelName(channels, config.channelId) + (config.dm ? " and DMs the member" : "") + ": " + config.message;
  }
  if (config.type === "autorole") {
    const names = config.roleIds.map((id) => roles.find((role) => role.id === id)?.name ?? id).join(", ") || "no roles";
    return "Grants " + names + (config.delaySeconds ? " after " + config.delaySeconds + "s" : " immediately") + ".";
  }
  if (config.type === "autoresponder") {
    return "When a message " + (config.match === "exact" ? "is exactly" : config.match === "starts" ? "starts with" : "contains") + ' "' + config.trigger + '" - replies: ' + config.response;
  }
  return "Mirrors " + config.events.join(", ") + " into " + channelName(channels, config.channelId) + ".";
}

function AutomationEditor({
  guildId,
  channels,
  roles,
  existing,
  onClose,
  onSaved,
}: {
  guildId: string;
  channels: { id: string; name: string }[];
  roles: { id: string; name: string; assignable: boolean }[];
  existing: Automation | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useApp();
  const [kind, setKind] = useState<AutomationKind>(existing?.kind ?? "autoresponder");
  const [name, setName] = useState(existing?.name ?? "New automation");
  const [enabled, setEnabled] = useState(existing?.enabled ?? true);
  const [config, setConfig] = useState<AutomationConfig>(existing?.config ?? DEFAULT_CONFIG[kind]);
  const [busy, setBusy] = useState(false);

  function changeKind(next: AutomationKind) {
    setKind(next);
    setConfig(DEFAULT_CONFIG[next]);
  }

  async function save() {
    setBusy(true);
    try {
      if (existing) {
        await api.updateAutomation(guildId, existing.id, { name, enabled, config });
      } else {
        await api.createAutomation(guildId, { kind, name, enabled, config });
      }
      toast(existing ? "Automation saved" : "Automation created", "ok");
      onSaved();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save automation", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="mb-3 animate-pop">
      <PanelHeader title={existing ? "Edit automation" : "New automation"} hint="Changes apply immediately for the next matching Discord event." />
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="space-y-3">
          <div>
            <p className="mb-1.5 text-[12px] font-medium uppercase tracking-[0.09em] text-fg-dim">Kind</p>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(AUTOMATION_KIND_META) as AutomationKind[]).map((value) => (
                <button
                  key={value}
                  disabled={Boolean(existing)}
                  onClick={() => changeKind(value)}
                  className={
                    "h-8 rounded-full border px-3 text-[12px] transition-all " +
                    (kind === value ? "border-crab-500/50 bg-crab-500/12 text-crab-300" : "border-line-strong bg-white/[0.025] text-fg-muted hover:text-fg-soft") +
                    (existing ? " cursor-not-allowed opacity-60" : "")
                  }
                >
                  {AUTOMATION_KIND_META[value].label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[12px] font-medium uppercase tracking-[0.09em] text-fg-dim">Name</p>
            <input value={name} onChange={(event) => setName(event.target.value)} className="h-10 w-full rounded-[0.7rem] border border-line-strong bg-ink-850 px-3 text-[13.5px] text-fg focus:border-crab-500/60 focus:outline-none" />
          </div>
          <Toggle checked={enabled} onChange={setEnabled} label="Enabled" />
        </div>

        <div className="space-y-3">
          {config.type === "welcome" ? (
            <>
              <LabeledSelect label="Channel" value={config.channelId ?? ""} onChange={(value) => setConfig({ ...config, channelId: value || null })} options={channels.map((channel) => ({ value: channel.id, label: "#" + channel.name }))} />
              <textarea
                value={config.message}
                onChange={(event) => setConfig({ ...config, message: event.target.value })}
                className="min-h-[92px] w-full resize-y rounded-[0.7rem] border border-line-strong bg-ink-850 px-3 py-2.5 text-[13px] text-fg focus:border-crab-500/60 focus:outline-none"
                placeholder="Welcome to {server}, {user}!"
              />
              <p className="text-[11.5px] text-fg-dim">Variables: {"{user}"} {"{server}"} {"{memberCount}"}</p>
              <Toggle checked={config.dm} onChange={(value) => setConfig({ ...config, dm: value })} label="Also DM the member" />
            </>
          ) : null}
          {config.type === "autorole" ? (
            <>
              <MultiSelect label="Roles" options={roles.filter((role) => role.assignable).map((role) => ({ value: role.id, label: role.name }))} value={config.roleIds} onChange={(value) => setConfig({ ...config, roleIds: value })} />
              <LabeledInput label="Delay (seconds)" type="number" value={String(config.delaySeconds)} onChange={(value) => setConfig({ ...config, delaySeconds: Math.max(0, Number(value) || 0) })} />
            </>
          ) : null}
          {config.type === "autoresponder" ? (
            <>
              <LabeledInput label="Trigger phrase" value={config.trigger} onChange={(value) => setConfig({ ...config, trigger: value })} />
              <LabeledSelect label="Match mode" value={config.match} onChange={(value) => setConfig({ ...config, match: value as typeof config.match })} options={[{ value: "contains", label: "Message contains" }, { value: "exact", label: "Message is exactly" }, { value: "starts", label: "Message starts with" }]} />
              <textarea
                value={config.response}
                onChange={(event) => setConfig({ ...config, response: event.target.value })}
                className="min-h-[72px] w-full resize-y rounded-[0.7rem] border border-line-strong bg-ink-850 px-3 py-2.5 text-[13px] text-fg focus:border-crab-500/60 focus:outline-none"
                placeholder="Response text"
              />
            </>
          ) : null}
          {config.type === "logging" ? (
            <>
              <LabeledSelect label="Channel" value={config.channelId ?? ""} onChange={(value) => setConfig({ ...config, channelId: value || null })} options={channels.map((channel) => ({ value: channel.id, label: "#" + channel.name }))} />
              <MultiSelect label="Events" options={[{ value: "member_join", label: "Joins" }, { value: "member_leave", label: "Leaves" }, { value: "message_delete", label: "Deletes" }, { value: "message_edit", label: "Edits" }, { value: "mod_action", label: "Mod actions" }]} value={config.events} onChange={(value) => setConfig({ ...config, events: value as typeof config.events })} />
            </>
          ) : null}
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" loading={busy} onClick={save}>
          {existing ? "Save changes" : "Create automation"}
        </Button>
      </div>
    </Panel>
  );
}

function LabeledInput({ label, value, onChange, type = "text" }: { label: string; value: string; onChange: (value: string) => void; type?: string }) {
  return (
    <div>
      <p className="mb-1.5 text-[12px] font-medium uppercase tracking-[0.09em] text-fg-dim">{label}</p>
      <input type={type} value={value} onChange={(event) => onChange(event.target.value)} className="h-10 w-full rounded-[0.7rem] border border-line-strong bg-ink-850 px-3 text-[13.5px] text-fg focus:border-crab-500/60 focus:outline-none" />
    </div>
  );
}

function LabeledSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div>
      <p className="mb-1.5 text-[12px] font-medium uppercase tracking-[0.09em] text-fg-dim">{label}</p>
      <select value={value} onChange={(event) => onChange(event.target.value)} className="h-10 w-full rounded-[0.7rem] border border-line-strong bg-ink-850 px-3 text-[13.5px] text-fg focus:border-crab-500/60 focus:outline-none">
        <option value="">-- pick one --</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function MultiSelect({ label, options, value, onChange }: { label: string; options: { value: string; label: string }[]; value: string[]; onChange: (value: string[]) => void }) {
  function toggle(option: string) {
    onChange(value.includes(option) ? value.filter((item) => item !== option) : [...value, option]);
  }
  return (
    <div>
      <p className="mb-1.5 text-[12px] font-medium uppercase tracking-[0.09em] text-fg-dim">{label}</p>
      <div className="flex max-h-[132px] flex-wrap gap-1.5 overflow-y-auto rounded-[0.7rem] border border-line-strong bg-ink-850 p-2">
        {options.length === 0 ? <p className="px-1 py-1 text-[12px] text-fg-dim">Nothing selectable here.</p> : null}
        {options.map((option) => {
          const active = value.includes(option.value);
          return (
            <button
              key={option.value}
              onClick={() => toggle(option.value)}
              className={
                "h-7 rounded-full border px-2.5 text-[11.5px] transition-all " +
                (active ? "border-crab-500/50 bg-crab-500/15 text-crab-300" : "border-line-strong text-fg-muted hover:text-fg-soft")
              }
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
