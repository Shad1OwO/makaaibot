import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  FolderTree,
  Hash,
  Megaphone,
  MessagesSquare,
  Pencil,
  Plus,
  Trash2,
  TriangleAlert,
  Volume2,
  X,
} from "lucide-react";
import type { ChannelKind } from "@shared/constants";
import type { GuildChannel, GuildRole, ServerStructure } from "@shared/types";
import { CHANNEL_KIND_META, PERMISSION_FLAGS } from "@shared/constants";
import { api, ApiRequestError } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { useApp } from "../state/app";
import { PageHeader } from "../components/PageHeader";
import { Button, Chip, EmptyState, Field, Panel, PanelHeader, Skeleton, inputClass, selectClass, textareaClass } from "../components/ui";
import { classNames } from "../lib/format";

const KIND_ICONS: Record<string, typeof Hash> = {
  text: Hash,
  voice: Volume2,
  category: FolderTree,
  announcement: Megaphone,
  forum: MessagesSquare,
};

export function ServerBuilder() {
  const { activeGuild, activeGuildId, toast } = useApp();
  const structure = useAsync(
    () => (activeGuildId ? api.structure(activeGuildId) : Promise.reject(new Error("no guild"))),
    [activeGuildId],
  );
  const [tab, setTab] = useState<"channels" | "roles">("channels");
  const [creating, setCreating] = useState<ChannelKind | null>(null);
  const [editingChannel, setEditingChannel] = useState<GuildChannel | null>(null);
  const [editingRole, setEditingRole] = useState<GuildRole | "new" | null>(null);
  const [confirming, setConfirming] = useState<{ kind: "channel" | "role"; id: string; name: string } | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const data = structure.data;
  const categories = useMemo(
    () => (data ? data.channels.filter((channel) => channel.type === "category").sort((a, b) => a.position - b.position) : []),
    [data],
  );
  const uncategorised = useMemo(
    () =>
      data
        ? data.channels.filter((channel) => channel.type !== "category" && channel.parentId === null).sort((a, b) => a.position - b.position)
        : [],
    [data],
  );

  if (!activeGuild) return null;
  const blocked = data?.capabilities.blocked ?? [];

  async function run(action: () => Promise<ServerStructure>, success: string) {
    try {
      await action();
      toast(success, "ok");
      structure.reload();
      setEditingChannel(null);
      setEditingRole(null);
      setCreating(null);
      setConfirming(null);
    } catch (error) {
      const message = error instanceof ApiRequestError || error instanceof Error ? error.message : "Change failed";
      toast(message, "error");
    }
  }

  async function swap(items: { id: string; position: number }[], message: string) {
    await run(() => api.reorderChannels(activeGuild!.id, items), message);
  }

  function moveChannel(channel: GuildChannel, direction: -1 | 1) {
    if (!data) return;
    const siblings = data.channels
      .filter((item) => item.parentId === channel.parentId && (item.type === "category") === (channel.type === "category"))
      .sort((a, b) => a.position - b.position);
    const index = siblings.findIndex((item) => item.id === channel.id);
    const neighbour = siblings[index + direction];
    if (!neighbour) return;
    void swap(
      [
        { id: channel.id, position: neighbour.position },
        { id: neighbour.id, position: channel.position },
      ],
      "Channel order updated",
    );
  }

  function moveRole(role: GuildRole, direction: -1 | 1) {
    if (!data) return;
    const ordered = data.roles.filter((item) => !item.everyone).sort((a, b) => b.position - a.position);
    const index = ordered.findIndex((item) => item.id === role.id);
    const neighbour = ordered[index + direction];
    if (!neighbour) return;
    void run(
      () =>
        api.reorderRoles(activeGuild!.id, [
          { id: role.id, position: neighbour.position },
          { id: neighbour.id, position: role.position },
        ]),
      "Role order updated",
    );
  }

  return (
    <div>
      <PageHeader
        guild={activeGuild}
        eyebrow="Server builder"
        title="Channels and roles"
        subtitle="Create, rename, reorder and remove the structure of this server - every change is audited."
        actions={
          <>
            <Button variant="secondary" size="md" onClick={() => setCreating("text")}>
              <Plus className="size-3.5" /> New channel
            </Button>
            <Button variant="primary" size="md" onClick={() => setEditingRole("new")}>
              <Plus className="size-3.5" /> New role
            </Button>
          </>
        }
      />

      {data?.capabilities.demo ? (
        <div className="mb-3 flex items-start gap-2 rounded-[0.7rem] border border-[#5c4519] bg-[#2b2110]/70 px-3 py-2.5 text-[12px] leading-relaxed text-[#ffcd85]">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
          <span>Demo workspace: changes land in an in-memory copy so you can try the builder, but nothing reaches Discord yet.</span>
        </div>
      ) : null}

      {blocked.length > 0 ? (
        <div className="mb-3 space-y-1 rounded-[0.7rem] border border-[#5b232b] bg-[#2a1216]/70 px-3 py-2.5 text-[12px] text-[#ffc0bb]">
          {blocked.map((reason) => (
            <p key={reason} className="flex items-start gap-2">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
              {reason}
            </p>
          ))}
        </div>
      ) : null}

      <div className="mb-3 flex gap-1.5">
        {(["channels", "roles"] as const).map((value) => (
          <button
            key={value}
            onClick={() => setTab(value)}
            className={classNames(
              "h-8 rounded-full border px-3.5 text-[12.5px] capitalize transition-all",
              tab === value
                ? "border-crab-500/50 bg-crab-500/12 text-crab-300"
                : "border-line-strong bg-white/[0.025] text-fg-muted hover:text-fg-soft",
            )}
          >
            {value}
          </button>
        ))}
      </div>

      {creating ? (
        <ChannelForm
          kind={creating}
          categories={categories}
          onCancel={() => setCreating(null)}
          onSave={(input) => void run(() => api.createChannel(activeGuild!.id, input), "Channel created")}
        />
      ) : null}

      {editingChannel ? (
        <ChannelForm
          kind={channelKindOf(editingChannel)}
          categories={categories}
          channel={editingChannel}
          onCancel={() => setEditingChannel(null)}
          onSave={(input) =>
            void run(
              () =>
                api.updateChannel(activeGuild!.id, editingChannel.id, {
                  name: input.name,
                  parentId: input.parentId,
                  topic: input.topic,
                  nsfw: input.nsfw,
                  slowmodeSeconds: input.slowmodeSeconds,
                  userLimit: input.userLimit,
                }),
              "Channel updated",
            )
          }
        />
      ) : null}

      {editingRole ? (
        <RoleForm
          role={editingRole === "new" ? null : editingRole}
          botRolePosition={data?.capabilities.botRolePosition ?? null}
          onCancel={() => setEditingRole(null)}
          onSave={(input) =>
            editingRole === "new"
              ? void run(
                  () =>
                    api.createRole(activeGuild!.id, {
                      name: input.name,
                      color: input.color,
                      hoist: input.hoist,
                      mentionable: input.mentionable,
                      permissions: input.permissions,
                    }),
                  "Role created",
                )
              : void run(() => api.updateRole(activeGuild!.id, editingRole.id, input), "Role updated")
          }
        />
      ) : null}

      {tab === "channels" ? (
        <Panel padded={false} className="animate-rise">
          <div className="flex items-start justify-between border-b border-line px-4 py-3">
            <PanelHeader title="Channel list" hint="Categories group channels; order matches Discord sidebar positions." />
            <Chip tone="neutral">{data?.channels.length ?? 0} channels</Chip>
          </div>

          {structure.loading && !data ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 6 }).map((_, index) => (
                <Skeleton key={index} className="h-10" />
              ))}
            </div>
          ) : null}

          <div className="divide-y divide-line">
            {categories.map((category) => {
              const children = (data?.channels ?? [])
                .filter((item) => item.parentId === category.id)
                .sort((a, b) => a.position - b.position);
              const open = collapsed[category.id] !== true;
              return (
                <div key={category.id}>
                  <div className="flex items-center gap-2 bg-white/[0.015] px-4 py-2">
                    <button
                      onClick={() => setCollapsed((current) => ({ ...current, [category.id]: open }))}
                      className="rounded p-1 text-fg-dim transition-colors hover:text-fg-soft"
                      aria-label={open ? "Collapse category" : "Expand category"}
                    >
                      <FolderTree className="size-3.5" />
                    </button>
                    <span className="flex-1 truncate text-[11px] font-semibold uppercase tracking-[0.11em] text-fg-muted">
                      {category.name}
                    </span>
                    <span className="text-[11px] tabular-nums text-fg-dim">{children.length}</span>
                    <RowActions
                      onEdit={() => setEditingChannel(category)}
                      onUp={() => moveChannel(category, -1)}
                      onDown={() => moveChannel(category, 1)}
                      onDelete={() => setConfirming({ kind: "channel", id: category.id, name: category.name })}
                      label="category"
                    />
                  </div>
                  {open
                    ? children.map((channel) => (
                        <ChannelRow
                          key={channel.id}
                          channel={channel}
                          onEdit={() => setEditingChannel(channel)}
                          onUp={() => moveChannel(channel, -1)}
                          onDown={() => moveChannel(channel, 1)}
                          onDelete={() => setConfirming({ kind: "channel", id: channel.id, name: channel.name })}
                        />
                      ))
                    : null}
                </div>
              );
            })}

            {uncategorised.length > 0 ? (
              <div>
                <p className="bg-white/[0.015] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.11em] text-fg-muted">
                  No category
                </p>
                {uncategorised.map((channel) => (
                  <ChannelRow
                    key={channel.id}
                    channel={channel}
                    onEdit={() => setEditingChannel(channel)}
                    onUp={() => moveChannel(channel, -1)}
                    onDown={() => moveChannel(channel, 1)}
                    onDelete={() => setConfirming({ kind: "channel", id: channel.id, name: channel.name })}
                  />
                ))}
              </div>
            ) : null}
          </div>

          {data && data.channels.length === 0 ? (
            <div className="p-4">
              <EmptyState title="No channels" hint="Create your first channel or category to get started." />
            </div>
          ) : null}
        </Panel>
      ) : null}

      {tab === "roles" ? (
        <Panel padded={false} className="animate-rise">
          <div className="flex items-start justify-between border-b border-line px-4 py-3">
            <PanelHeader title="Roles" hint="Higher roles sit closer to the top. The bot cannot edit roles at or above its own position." />
            <Chip tone="neutral">{data?.roles.length ?? 0} roles</Chip>
          </div>
          <div className="divide-y divide-line">
            {(data?.roles ?? []).map((role) => {
              const botPosition = data?.capabilities.botRolePosition ?? null;
              const aboveBot = botPosition !== null && role.position >= botPosition;
              return (
                <div key={role.id} className="group flex items-center gap-2.5 px-4 py-2.5 transition-colors hover:bg-white/[0.022]">
                  <span
                    className="size-3 shrink-0 rounded-full border border-white/10"
                    style={{ background: role.color ? "#" + role.color.toString(16).padStart(6, "0") : "transparent" }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-[12.5px] text-fg-soft">
                      {role.name}
                      {role.everyone ? <Chip tone="neutral">default</Chip> : null}
                      {role.managed ? <Chip tone="info">managed</Chip> : null}
                      {aboveBot && !role.everyone ? <Chip tone="warn">above bot</Chip> : null}
                    </p>
                    <p className="text-[11px] text-fg-dim">
                      position {role.position} - {role.hoist ? "shown separately" : "grouped"} - 
                      {role.mentionable ? "mentionable" : "not mentionable"}
                    </p>
                  </div>
                  <PermCount permissions={role.permissions} />
                  {!role.everyone && !role.managed ? (
                    <RowActions
                      onEdit={() => setEditingRole(role)}
                      onUp={() => moveRole(role, -1)}
                      onDown={() => moveRole(role, 1)}
                      onDelete={() => setConfirming({ kind: "role", id: role.id, name: role.name })}
                      label="role"
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        </Panel>
      ) : null}

      {confirming ? (
        <ConfirmDelete
          target={confirming}
          onCancel={() => setConfirming(null)}
          onConfirm={(value) =>
            confirming.kind === "channel"
              ? void run(() => api.deleteChannel(activeGuild!.id, confirming.id, value), "Channel deleted")
              : void run(() => api.deleteRole(activeGuild!.id, confirming.id, value), "Role deleted")
          }
        />
      ) : null}
    </div>
  );
}

function channelKindOf(channel: GuildChannel): ChannelKind {
  if (channel.type === "category") return "category";
  if (channel.type === "voice") return "voice";
  if (channel.type === "announcement") return "announcement";
  if (channel.type === "forum") return "forum";
  return "text";
}

function RowActions({
  onEdit,
  onUp,
  onDown,
  onDelete,
  label,
}: {
  onEdit: () => void;
  onUp: () => void;
  onDown: () => void;
  onDelete: () => void;
  label: string;
}) {
  return (
    <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
      <button onClick={onUp} className="rounded p-1 text-fg-dim hover:text-fg-soft" title={"Move " + label + " up"}>
        <ChevronUp className="size-3.5" />
      </button>
      <button onClick={onDown} className="rounded p-1 text-fg-dim hover:text-fg-soft" title={"Move " + label + " down"}>
        <ChevronDown className="size-3.5" />
      </button>
      <button onClick={onEdit} className="rounded p-1 text-fg-dim hover:text-fg-soft" title={"Edit " + label}>
        <Pencil className="size-3.5" />
      </button>
      <button onClick={onDelete} className="rounded p-1 text-fg-dim hover:text-[#ff9f9a]" title={"Delete " + label}>
        <Trash2 className="size-3.5" />
      </button>
    </div>
  );
}

function PermCount({ permissions }: { permissions: string }) {
  try {
    const bits = BigInt(permissions);
    const adminBit = PERMISSION_FLAGS.find((flag) => flag.key === "Administrator")!.bit;
    if ((bits & adminBit) === adminBit) return <Chip tone="danger">administrator</Chip>;
    const count = PERMISSION_FLAGS.filter((flag) => flag.key !== "Administrator" && (bits & flag.bit) === flag.bit).length;
    return <Chip tone="neutral">{count} perms</Chip>;
  } catch {
    return null;
  }
}

function ChannelRow({
  channel,
  onEdit,
  onUp,
  onDown,
  onDelete,
}: {
  channel: GuildChannel;
  onEdit: () => void;
  onUp: () => void;
  onDown: () => void;
  onDelete: () => void;
}) {
  const Icon = KIND_ICONS[channel.type] ?? Hash;
  return (
    <div className="group flex items-center gap-2.5 px-4 py-2 pl-8 transition-colors hover:bg-white/[0.022]">
      <Icon className="size-3.5 shrink-0 text-fg-dim" />
      <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg-soft">{channel.name}</span>
      <span className="text-[10.5px] uppercase tracking-wide text-fg-dim">{channel.type}</span>
      {channel.nsfw ? <Chip tone="warn">nsfw</Chip> : null}
      {channel.slowmodeSeconds ? <Chip tone="neutral">{channel.slowmodeSeconds}s</Chip> : null}
      {channel.userLimit ? <Chip tone="neutral">{channel.userLimit} users</Chip> : null}
      <RowActions onEdit={onEdit} onUp={onUp} onDown={onDown} onDelete={onDelete} label="channel" />
    </div>
  );
}

interface ChannelFormValue {
  name: string;
  kind: ChannelKind;
  parentId: string | null;
  topic?: string;
  nsfw?: boolean;
  slowmodeSeconds?: number;
  userLimit?: number;
}

function ChannelForm({
  kind,
  categories,
  channel,
  onCancel,
  onSave,
}: {
  kind: ChannelKind;
  categories: GuildChannel[];
  channel?: GuildChannel;
  onCancel: () => void;
  onSave: (value: ChannelFormValue) => void;
}) {
  const [name, setName] = useState(channel?.name ?? "");
  const [parentId, setParentId] = useState<string | null>(
    channel?.parentId ?? (kind === "category" ? null : categories[0]?.id ?? null),
  );
  const [topic, setTopic] = useState(channel?.topic ?? "");
  const [slowmode, setSlowmode] = useState(channel?.slowmodeSeconds ?? 0);
  const [userLimit, setUserLimit] = useState(channel?.userLimit ?? 0);
  const [nsfw, setNsfw] = useState(Boolean(channel?.nsfw));

  const isText = kind === "text" || kind === "announcement";

  return (
    <Panel className="mb-3 animate-pop">
      <PanelHeader
        title={channel ? "Edit " + (channel.type === "category" ? "category" : "channel") : "New " + CHANNEL_KIND_META[kind].label.toLowerCase()}
        hint={CHANNEL_KIND_META[kind].blurb}
      />
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <Field label="Name">
          {(id) => (
            <input id={id} value={name} onChange={(event) => setName(event.target.value)} placeholder="general" className={inputClass} />
          )}
        </Field>
        {kind === "category" ? (
          <div />
        ) : (
          <Field label="Category">
            {(id) => (
              <select id={id} value={parentId ?? ""} onChange={(event) => setParentId(event.target.value || null)} className={selectClass}>
                <option value="">No category</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        {isText ? (
          <Field label="Topic" className="md:col-span-2">
            {(id) => (
              <textarea
                id={id}
                value={topic}
                onChange={(event) => setTopic(event.target.value)}
                className={textareaClass}
                placeholder="What is this channel about?"
              />
            )}
          </Field>
        ) : null}
        {kind === "text" ? (
          <Field label="Slowmode (seconds, 0 = off)">
            {(id) => (
              <input
                id={id}
                type="number"
                min={0}
                max={21600}
                value={slowmode}
                onChange={(event) => setSlowmode(Math.max(0, Number(event.target.value) || 0))}
                className={inputClass}
              />
            )}
          </Field>
        ) : null}
        {kind === "voice" ? (
          <Field label="User limit (0 = unlimited)">
            {(id) => (
              <input
                id={id}
                type="number"
                min={0}
                max={99}
                value={userLimit}
                onChange={(event) => setUserLimit(Math.max(0, Number(event.target.value) || 0))}
                className={inputClass}
              />
            )}
          </Field>
        ) : null}
        {isText ? (
          <label className="flex items-center gap-2 self-end pb-2.5 text-[12.5px] text-fg-soft">
            <input
              type="checkbox"
              checked={nsfw}
              onChange={(event) => setNsfw(event.target.checked)}
              className="size-4 accent-[#ff6b57]"
            />
            Age-restricted (NSFW)
          </label>
        ) : null}
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          variant="primary"
          disabled={name.trim().length === 0}
          onClick={() =>
            onSave({ name: name.trim(), kind, parentId, topic, nsfw, slowmodeSeconds: slowmode, userLimit })
          }
        >
          {channel ? "Save channel" : "Create channel"}
        </Button>
      </div>
    </Panel>
  );
}

interface RoleFormValue {
  name: string;
  color: number;
  hoist: boolean;
  mentionable: boolean;
  permissions: string;
}

const PERMISSION_GROUPS = ["general", "text", "voice", "moderation", "danger"] as const;
const GROUP_LABELS: Record<string, string> = {
  general: "General",
  text: "Text channels",
  voice: "Voice channels",
  moderation: "Moderation",
  danger: "Danger zone",
};

function RoleForm({
  role,
  botRolePosition,
  onCancel,
  onSave,
}: {
  role: GuildRole | null;
  botRolePosition: number | null;
  onCancel: () => void;
  onSave: (value: RoleFormValue) => void;
}) {
  const [name, setName] = useState(role?.name ?? "");
  const [color, setColor] = useState(role?.color ?? 0);
  const [hoist, setHoist] = useState(Boolean(role?.hoist));
  const [mentionable, setMentionable] = useState(Boolean(role?.mentionable));
  const [bits, setBits] = useState<bigint>(() => {
    try {
      return BigInt(role?.permissions ?? "0");
    } catch {
      return 0n;
    }
  });

  const aboveBot = role !== null && botRolePosition !== null && role.position >= botRolePosition;

  function toggle(flag: bigint) {
    setBits((current) => ((current & flag) === flag ? current & ~flag : current | flag));
  }

  return (
    <Panel className="mb-3 animate-pop">
      <PanelHeader
        title={role ? "Edit role " + role.name : "New role"}
        hint={
          aboveBot
            ? "This role sits at or above the bot role. Move the bot role higher in Discord before editing it."
            : "Toggle exactly what this role grants. The bitfield shown is what gets written to Discord."
        }
      />
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <Field label="Name">
          {(id) => (
            <input id={id} value={name} onChange={(event) => setName(event.target.value)} className={inputClass} disabled={aboveBot} />
          )}
        </Field>
        <Field label="Colour">
          {(id) => (
            <div className="flex items-center gap-2">
              <input
                id={id}
                type="color"
                value={"#" + color.toString(16).padStart(6, "0")}
                onChange={(event) => setColor(parseInt(event.target.value.slice(1), 16))}
                className="h-10 w-14 cursor-pointer rounded-[0.55rem] border border-line-strong bg-ink-850 p-0.5"
                disabled={aboveBot}
              />
              <span className="text-[12px] text-fg-muted">
                {color === 0 ? "Default (no colour)" : "#" + color.toString(16).padStart(6, "0")}
              </span>
            </div>
          )}
        </Field>
      </div>

      <div className="mt-3 flex flex-wrap gap-4">
        <label className="flex items-center gap-2 text-[12.5px] text-fg-soft">
          <input type="checkbox" checked={hoist} onChange={(event) => setHoist(event.target.checked)} className="size-4 accent-[#ff6b57]" disabled={aboveBot} />
          Show separately in the member list
        </label>
        <label className="flex items-center gap-2 text-[12.5px] text-fg-soft">
          <input type="checkbox" checked={mentionable} onChange={(event) => setMentionable(event.target.checked)} className="size-4 accent-[#ff6b57]" disabled={aboveBot} />
          Mentionable
        </label>
      </div>

      <div className="mt-4 space-y-3 rounded-[0.8rem] border border-line bg-ink-850/50 p-3">
        {PERMISSION_GROUPS.map((group) => {
          const flags = PERMISSION_FLAGS.filter((flag) => flag.group === group);
          if (flags.length === 0) return null;
          return (
            <div key={group}>
              <p className="mb-1.5 text-[10.5px] font-medium uppercase tracking-[0.1em] text-fg-dim">{GROUP_LABELS[group]}</p>
              <div className="flex flex-wrap gap-1.5">
                {flags.map((flag) => {
                  const active = (bits & flag.bit) === flag.bit;
                  return (
                    <button
                      key={flag.key}
                      onClick={() => toggle(flag.bit)}
                      disabled={aboveBot}
                      className={classNames(
                        "h-7 rounded-full border px-2.5 text-[11.5px] transition-all disabled:opacity-40",
                        active
                          ? group === "danger"
                            ? "border-[#5b232b] bg-[#2a1216] text-[#ff9f9a]"
                            : "border-sea-400/50 bg-sea-400/12 text-sea-300"
                          : "border-line-strong text-fg-muted hover:text-fg-soft",
                      )}
                    >
                      {flag.label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="font-mono text-[11px] text-fg-dim">permission bitfield {bits.toString()}</p>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={name.trim().length === 0 || aboveBot}
            onClick={() => onSave({ name: name.trim(), color, hoist, mentionable, permissions: bits.toString() })}
          >
            {role ? "Save role" : "Create role"}
          </Button>
        </div>
      </div>
    </Panel>
  );
}

function ConfirmDelete({
  target,
  onCancel,
  onConfirm,
}: {
  target: { kind: "channel" | "role"; id: string; name: string };
  onCancel: () => void;
  onConfirm: (value: string) => void;
}) {
  const [value, setValue] = useState("");
  const matches = value === target.name;
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="animate-pop w-full max-w-[430px] rounded-[1rem] border border-[#5b232b] bg-ink-900 p-5">
        <div className="flex items-start gap-2.5">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-[#ff9f9a]" />
          <div>
            <p className="font-display text-[14px] font-semibold text-fg">
              Delete {target.kind} "{target.name}"?
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-fg-muted">
              {target.kind === "channel"
                ? "All messages in this channel are removed with it. This cannot be undone."
                : "Members lose this role immediately. This cannot be undone."}
            </p>
          </div>
        </div>
        <div className="mt-3">
          <Field label={'Type "' + target.name + '" to confirm'}>
            {(id) => (
              <input
                id={id}
                value={value}
                onChange={(event) => setValue(event.target.value)}
                className={inputClass}
                autoFocus
              />
            )}
          </Field>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel}>
            <X className="size-3.5" /> Cancel
          </Button>
          <Button variant="danger" disabled={!matches} onClick={() => onConfirm(value)}>
            <Trash2 className="size-3.5" /> Delete {target.kind}
          </Button>
        </div>
      </div>
    </div>
  );
}
