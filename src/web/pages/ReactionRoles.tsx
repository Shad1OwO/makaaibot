import { useMemo, useState } from "react";
import {
  Hash,
  Pencil,
  Plus,
  RefreshCw,
  Smile,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import type { GuildChannel, GuildRole, ReactionMode, ReactionPanel } from "@shared/types";
import { api, ApiRequestError } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { useApp } from "../state/app";
import { PageHeader } from "../components/PageHeader";
import { Button, Chip, EmptyState, Field, Panel, PanelHeader, Skeleton, Toggle, inputClass, selectClass, textareaClass } from "../components/ui";
import { classNames, relativeTime } from "../lib/format";

export function ReactionRoles() {
  const { activeGuild, activeGuildId, toast } = useApp();
  const panels = useAsync(
    () => (activeGuildId ? api.reactionPanels(activeGuildId) : Promise.reject(new Error("no guild"))),
    [activeGuildId],
  );
  const meta = useAsync(
    () => (activeGuildId ? api.meta(activeGuildId) : Promise.reject(new Error("no guild"))),
    [activeGuildId],
  );
  const [editor, setEditor] = useState<ReactionPanel | "new" | null>(null);
  const [confirming, setConfirming] = useState<ReactionPanel | null>(null);

  if (!activeGuild) return null;
  const channels = meta.data?.channels ?? [];
  const roles = meta.data?.roles ?? [];
  const items = panels.data?.items ?? [];

  async function toggle(panel: ReactionPanel) {
    try {
      await api.toggleReactionPanel(activeGuild!.id, panel.id, !panel.enabled);
      toast(panel.enabled ? "Panel paused" : "Panel live again", "ok");
      panels.reload();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update the panel", "error");
    }
  }

  async function repost(panel: ReactionPanel) {
    try {
      await api.repostReactionPanel(activeGuild!.id, panel.id);
      toast("Panel message reposted", "ok");
      panels.reload();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not repost the panel", "error");
    }
  }

  async function remove(panel: ReactionPanel) {
    try {
      await api.deleteReactionPanel(activeGuild!.id, panel.id);
      toast("Panel deleted", "ok");
      panels.reload();
      setConfirming(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not delete the panel", "error");
    }
  }

  return (
    <div>
      <PageHeader
        guild={activeGuild}
        eyebrow="Reaction roles"
        title="Self-assign roles"
        subtitle="Post a panel in a channel; members react with an emoji to grant themselves the matching role."
        actions={
          <Button variant="primary" size="md" onClick={() => setEditor("new")}>
            <Plus className="size-3.5" /> New panel
          </Button>
        }
      />

      {editor ? (
        <PanelEditor
          guildId={activeGuild.id}
          channels={channels}
          roles={roles}
          panel={editor === "new" ? null : editor}
          onCancel={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            panels.reload();
          }}
        />
      ) : null}

      {panels.loading && !panels.data ? (
        <div className="grid gap-3 md:grid-cols-2">
          {Array.from({ length: 2 }).map((_, index) => <Skeleton key={index} className="h-[180px]" />)}
        </div>
      ) : null}

      <div className="grid gap-3 md:grid-cols-2">
        {items.map((panel) => {
          const channel = channels.find((item: GuildChannel) => item.id === panel.channelId);
          return (
            <Panel key={panel.id} hover className="animate-rise">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display truncate text-[13.5px] font-semibold text-fg">{panel.title}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-[11.5px] text-fg-dim">
                    <Hash className="size-3" />
                    {channel ? channel.name : panel.channelId}
                    {panel.messageId ? <span className="text-fg-dim"> - posted</span> : <span className="text-[#ffcd85]"> - not posted</span>}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    onClick={() => void toggle(panel)}
                    className={classNames(
                      "rounded-[0.55rem] border p-1.5 transition-colors",
                      panel.enabled
                        ? "border-[#1d5142] bg-[#0f2a24] text-[#77e3bf] hover:bg-[#13362d]"
                        : "border-line-strong bg-white/[0.03] text-fg-dim hover:text-fg-muted",
                    )}
                    title={panel.enabled ? "Pause panel" : "Activate panel"}
                  >
                    <Smile className="size-3.5" />
                  </button>
                  <button onClick={() => void repost(panel)} className="rounded-[0.55rem] border border-line-strong bg-white/[0.03] p-1.5 text-fg-dim transition-colors hover:text-fg-soft" title="Repost message">
                    <RefreshCw className="size-3.5" />
                  </button>
                  <button onClick={() => setEditor(panel)} className="rounded-[0.55rem] border border-line-strong bg-white/[0.03] p-1.5 text-fg-dim transition-colors hover:text-fg-soft" title="Edit panel">
                    <Pencil className="size-3.5" />
                  </button>
                  <button onClick={() => setConfirming(panel)} className="rounded-[0.55rem] border border-line-strong bg-white/[0.03] p-1.5 text-fg-dim transition-colors hover:border-[#5b232b] hover:text-[#ff9f9a]" title="Delete panel">
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>

              {panel.description ? <p className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-fg-muted">{panel.description}</p> : null}

              <div className="mt-3 flex flex-wrap gap-1.5">
                {panel.entries.map((entry) => {
                  const role = roles.find((item: GuildRole) => item.id === entry.roleId);
                  return (
                    <span key={entry.id} className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-white/[0.04] px-2.5 py-1 text-[11.5px] text-fg-soft">
                      <span className="text-[13px] leading-none">{entry.emoji.startsWith("name:") ? "custom" : entry.emoji}</span>
                      {entry.label || role?.name || entry.roleId}
                    </span>
                  );
                })}
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
                <Chip tone={panel.enabled ? "ok" : "neutral"}>{panel.enabled ? "live" : "paused"}</Chip>
                <span className="text-[11px] text-fg-dim">
                  {panel.mode === "single" ? "one role per member" : "multiple roles"}
                  {panel.requireRoleId ? " - gated" : ""}
                  {" - "}
                  {panel.postedAt ? relativeTime(panel.postedAt) : "never posted"}
                </span>
              </div>
            </Panel>
          );
        })}
      </div>

      {panels.data && items.length === 0 ? (
        <EmptyState
          title="No reaction role panels yet"
          hint="Create a panel with a few emoji to role mappings. Members then self-assign by reacting in the channel."
          action={
            <Button variant="primary" size="sm" onClick={() => setEditor("new")}>
              <Plus className="size-3.5" /> New panel
            </Button>
          }
        />
      ) : null}

      {confirming ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="animate-pop w-full max-w-[420px] rounded-[1rem] border border-[#5b232b] bg-ink-900 p-5">
            <div className="flex items-start gap-2.5">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-[#ff9f9a]" />
              <div>
                <p className="font-display text-[14px] font-semibold text-fg">Delete "{confirming.title}"?</p>
                <p className="mt-1 text-[12px] leading-relaxed text-fg-muted">
                  The message is removed from Discord too. Roles members already have are left alone.
                </p>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirming(null)}>
                <X className="size-3.5" /> Cancel
              </Button>
              <Button variant="danger" onClick={() => void remove(confirming)}>
                <Trash2 className="size-3.5" /> Delete panel
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

interface EditorState {
  channelId: string;
  title: string;
  description: string;
  mode: ReactionMode;
  color: number;
  requireRoleId: string | null;
  entries: { emoji: string; roleId: string; label: string }[];
}

const COLOR_PRESETS = [0xf3a64b, 0x3ec7a6, 0x54b8ff, 0xff6b57, 0x8f6bff, 0x99a3b2];

function PanelEditor({
  guildId,
  channels,
  roles,
  panel,
  onCancel,
  onSaved,
}: {
  guildId: string;
  channels: GuildChannel[];
  roles: GuildRole[];
  panel: ReactionPanel | null;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const { toast } = useApp();
  const [state, setState] = useState<EditorState>(() =>
    panel
      ? {
          channelId: panel.channelId,
          title: panel.title,
          description: panel.description,
          mode: panel.mode,
          color: panel.color,
          requireRoleId: panel.requireRoleId,
          entries: panel.entries.map((entry) => ({ emoji: entry.emoji, roleId: entry.roleId, label: entry.label })),
        }
      : {
          channelId: channels.find((channel) => channel.type === "text")?.id ?? "",
          title: "Pick your roles",
          description: "React below to give yourself the matching role.",
          mode: "multiple",
          color: COLOR_PRESETS[0]!,
          requireRoleId: null,
          entries: [{ emoji: "\u{1F41B}", roleId: "", label: "" }],
        },
  );
  const [busy, setBusy] = useState(false);
  const textChannels = useMemo(() => channels.filter((channel) => channel.type === "text"), [channels]);
  const assignableRoles = useMemo(() => roles.filter((role) => role.assignable), [roles]);

  function patch(update: Partial<EditorState>) {
    setState((current) => ({ ...current, ...update }));
  }

  function updateEntry(index: number, update: Partial<EditorState["entries"][number]>) {
    setState((current) => ({
      ...current,
      entries: current.entries.map((entry, position) => (position === index ? { ...entry, ...update } : entry)),
    }));
  }

  function addEntry() {
    setState((current) => ({
      ...current,
      entries: [...current.entries, { emoji: "", roleId: "", label: "" }],
    }));
  }

  function removeEntry(index: number) {
    setState((current) => ({ ...current, entries: current.entries.filter((_, position) => position !== index) }));
  }

  async function save() {
    if (!state.channelId) {
      toast("Pick a channel for the panel", "error");
      return;
    }
    if (state.entries.length === 0 || state.entries.some((entry) => !entry.emoji.trim() || !entry.roleId)) {
      toast("Every emoji needs a role", "error");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        channelId: state.channelId,
        title: state.title,
        description: state.description,
        mode: state.mode,
        color: state.color,
        requireRoleId: state.requireRoleId,
        entries: state.entries.map((entry) => ({ emoji: entry.emoji.trim(), roleId: entry.roleId, label: entry.label.trim() })),
      };
      const result = panel
        ? await api.updateReactionPanel(guildId, panel.id, payload)
        : await api.createReactionPanel(guildId, payload);
      if (result.posting.error) {
        toast("Saved, but the message could not be posted: " + result.posting.error, "error");
      } else if (result.posting.posted) {
        toast(panel ? "Panel updated in Discord" : "Panel posted to Discord", "ok");
      } else {
        toast("Panel saved (demo mode - nothing was posted)", "ok");
      }
      onSaved();
    } catch (error) {
      toast(error instanceof ApiRequestError ? error.message : error instanceof Error ? error.message : "Could not save the panel", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="mb-3 animate-pop">
      <PanelHeader
        title={panel ? "Edit reaction panel" : "New reaction panel"}
        hint="Members react with the emoji below to get the matching role. The bot needs Manage Roles and a role above the ones it grants."
      />

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <Field label="Channel">
          {(id) => (
            <select id={id} value={state.channelId} onChange={(event) => patch({ channelId: event.target.value })} className={selectClass}>
              <option value="">Pick a channel...</option>
              {textChannels.map((channel) => (
                <option key={channel.id} value={channel.id}>#{channel.name}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Title">
          {(id) => <input id={id} value={state.title} onChange={(event) => patch({ title: event.target.value })} className={inputClass} />}
        </Field>
        <Field label="Description" className="md:col-span-2">
          {(id) => <textarea id={id} value={state.description} onChange={(event) => patch({ description: event.target.value })} className={textareaClass} />}
        </Field>
        <Field label="Mode">
          {(id) => (
            <select id={id} value={state.mode} onChange={(event) => patch({ mode: event.target.value as ReactionMode })} className={selectClass}>
              <option value="multiple">Multiple roles allowed</option>
              <option value="single">One role only (picking another swaps it)</option>
            </select>
          )}
        </Field>
        <Field label="Gate role (optional)" hint="Only members who already have this role may pick">
          {(id) => (
            <select id={id} value={state.requireRoleId ?? ""} onChange={(event) => patch({ requireRoleId: event.target.value || null })} className={selectClass}>
              <option value="">Everyone can pick</option>
              {assignableRoles.map((role) => (
                <option key={role.id} value={role.id}>{role.name}</option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <div className="mt-3">
        <p className="mb-1.5 text-[12px] font-medium uppercase tracking-[0.09em] text-fg-dim">Embed colour</p>
        <div className="flex gap-2">
          {COLOR_PRESETS.map((value) => (
            <button
              key={value}
              onClick={() => patch({ color: value })}
              className={classNames(
                "h-8 w-8 rounded-full border-2 transition-transform hover:scale-105",
                state.color === value ? "border-white/70" : "border-transparent",
              )}
              style={{ background: "#" + value.toString(16).padStart(6, "0") }}
              aria-label={"Colour #" + value.toString(16)}
            />
          ))}
        </div>
      </div>

      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[12px] font-medium uppercase tracking-[0.09em] text-fg-dim">Emoji mappings</p>
          <Button variant="ghost" size="sm" onClick={addEntry}><Plus className="size-3.5" /> Add mapping</Button>
        </div>
        <div className="space-y-2">
          {state.entries.map((entry, index) => (
            <div key={index} className="grid grid-cols-[72px_1fr_1fr_36px] items-center gap-2">
              <input
                value={entry.emoji}
                onChange={(event) => updateEntry(index, { emoji: event.target.value })}
                placeholder="\u{1F41B}"
                className={inputClass + " text-center text-[16px]"}
                aria-label="Emoji"
              />
              <select
                value={entry.roleId}
                onChange={(event) => updateEntry(index, { roleId: event.target.value })}
                className={selectClass}
                aria-label="Role"
              >
                <option value="">Pick a role...</option>
                {assignableRoles.map((role) => (
                  <option key={role.id} value={role.id}>{role.name}</option>
                ))}
              </select>
              <input
                value={entry.label}
                onChange={(event) => updateEntry(index, { label: event.target.value })}
                placeholder="Label (optional)"
                className={inputClass}
                aria-label="Label"
              />
              <button
                onClick={() => removeEntry(index)}
                disabled={state.entries.length === 1}
                className="rounded-[0.5rem] p-1.5 text-fg-dim transition-colors hover:bg-white/[0.05] hover:text-[#ff9f9a] disabled:opacity-30"
                title="Remove mapping"
              >
                <X className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11.5px] text-fg-dim">
          Paste any unicode emoji, or a custom emoji as name:id. Discord allows 20 reactions per message.
        </p>
      </div>

      <div className="mt-4 flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button variant="primary" loading={busy} onClick={save}>{panel ? "Save and refresh" : "Create and post"}</Button>
      </div>
    </Panel>
  );
}
