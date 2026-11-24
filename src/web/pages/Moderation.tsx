import { useMemo, useState } from "react";
import { AlertTriangle, Ban, Clock, DoorOpen, RotateCcw, Search, ShieldHalf, Undo2, Plus } from "lucide-react";
import { ACTION_META, MOD_ACTIONS } from "@shared/constants";
import type { ModAction, ModCase } from "@shared/types";
import { api } from "../lib/api";
import { useAsync, useDebounced } from "../lib/hooks";
import { useApp } from "../state/app";
import { PageHeader } from "../components/PageHeader";
import { Avatar, Button, Chip, EmptyState, Field, Panel, PanelHeader, Skeleton, inputClass, selectClass, textareaClass } from "../components/ui";
import { durationFromNow, formatDuration, hueFor, relativeTime, truncate } from "../lib/format";

const ACTION_ICONS: Record<ModAction, typeof Ban> = {
  ban: Ban,
  unban: Undo2,
  kick: DoorOpen,
  timeout: Clock,
  untimeout: Clock,
  warn: AlertTriangle,
};

const DURATIONS = [
  { label: "1 min", value: 60 },
  { label: "10 min", value: 600 },
  { label: "1 hour", value: 3600 },
  { label: "6 hours", value: 21600 },
  { label: "1 day", value: 86400 },
  { label: "1 week", value: 604800 },
];

export function Moderation() {
  const { activeGuild, activeGuildId, toast } = useApp();
  const [action, setAction] = useState<ModAction | "all">("all");
  const [status, setStatus] = useState<"all" | "active" | "expired" | "revoked">("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounced(search);
  const [formOpen, setFormOpen] = useState(false);

  const cases = useAsync(
    () =>
      activeGuildId
        ? api.cases(activeGuildId, { action, status, search: debouncedSearch, page, pageSize: 15 })
        : Promise.reject(new Error("no guild")),
    [activeGuildId, action, status, debouncedSearch, page],
  );
  const meta = useAsync(() => (activeGuildId ? api.meta(activeGuildId) : Promise.reject(new Error("no guild"))), [activeGuildId]);

  const totalPages = cases.data ? Math.max(1, Math.ceil(cases.data.total / cases.data.pageSize)) : 1;

  if (!activeGuild) return null;

  async function revoke(target: ModCase) {
    try {
      await api.revokeCase(activeGuild!.id, target.id, "Revoked from the panel");
      toast("Case #" + target.id + " revoked", "ok");
      cases.reload();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not revoke that case", "error");
    }
  }

  return (
    <div>
      <PageHeader
        guild={activeGuild}
        eyebrow="Moderation"
        title="Cases and actions"
        subtitle="Every warn, timeout, kick and ban lands here with a reason and an audit entry."
        actions={
          <Button variant="primary" size="md" onClick={() => setFormOpen((value) => !value)}>
            <Plus className="size-3.5" /> {formOpen ? "Close form" : "New action"}
          </Button>
        }
      />

      {formOpen ? (
        <ActionForm
          guildId={activeGuild.id}
          members={meta.data?.members ?? []}
          requireReason={meta.data?.settings.requireReason ?? true}
          onDone={() => {
            setFormOpen(false);
            cases.reload();
          }}
        />
      ) : null}

      <Panel className="animate-rise" padded={false}>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-fg-dim" />
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search member, moderator, reason or case id"
              className={inputClass + " pl-9"}
            />
          </div>
          <select
            value={action}
            onChange={(event) => {
              setAction(event.target.value as ModAction | "all");
              setPage(1);
            }}
            className={selectClass + " w-auto min-w-[124px]"}
          >
            <option value="all">All actions</option>
            {MOD_ACTIONS.map((value) => (
              <option key={value} value={value}>
                {ACTION_META[value].label}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as typeof status);
              setPage(1);
            }}
            className={selectClass + " w-auto min-w-[120px]"}
          >
            <option value="all">Any status</option>
            <option value="active">Active</option>
            <option value="expired">Expired</option>
            <option value="revoked">Revoked</option>
          </select>
        </div>

        {cases.error ? <p className="px-4 py-3 text-[12.5px] text-[#ffc0bb]">{cases.error}</p> : null}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="text-[10.5px] uppercase tracking-[0.1em] text-fg-dim">
                <th className="px-4 py-2.5 font-medium">Case</th>
                <th className="px-2 py-2.5 font-medium">Member</th>
                <th className="px-2 py-2.5 font-medium">Action</th>
                <th className="px-2 py-2.5 font-medium">Reason</th>
                <th className="px-2 py-2.5 font-medium">Moderator</th>
                <th className="px-2 py-2.5 font-medium">When</th>
                <th className="px-4 py-2.5 text-right font-medium">State</th>
              </tr>
            </thead>
            <tbody>
              {cases.loading && !cases.data
                ? Array.from({ length: 5 }).map((_, index) => (
                    <tr key={index} className="border-t border-line">
                      <td colSpan={7} className="px-4 py-3">
                        <Skeleton className="h-6" />
                      </td>
                    </tr>
                  ))
                : (cases.data?.items ?? []).map((entry) => {
                    const Icon = ACTION_ICONS[entry.action];
                    return (
                      <tr key={entry.id} className="group border-t border-line align-middle text-[12.5px] transition-colors hover:bg-white/[0.022]">
                        <td className="px-4 py-2.5 font-mono text-[11.5px] text-fg-dim">#{entry.id}</td>
                        <td className="px-2 py-2.5">
                          <div className="flex items-center gap-2">
                            <Avatar name={entry.targetTag} src={entry.targetAvatarUrl} size={24} hue={hueFor(entry.targetId)} />
                            <span className="truncate text-fg-soft">{entry.targetTag}</span>
                          </div>
                        </td>
                        <td className="px-2 py-2.5">
                          <span className="inline-flex items-center gap-1.5 text-fg-muted">
                            <Icon className="size-3.5 text-fg-dim" />
                            {ACTION_META[entry.action].label}
                            {entry.durationSeconds ? <span className="text-fg-dim">({formatDuration(entry.durationSeconds)})</span> : null}
                          </span>
                        </td>
                        <td className="max-w-[240px] px-2 py-2.5 text-fg-muted" title={entry.reason}>
                          {truncate(entry.reason || "no reason", 70)}
                          {entry.error ? <span className="ml-1 text-[11px] text-[#ff9f9a]">(failed: {entry.error})</span> : null}
                        </td>
                        <td className="px-2 py-2.5 text-fg-muted">{entry.moderatorTag}</td>
                        <td className="px-2 py-2.5 text-fg-dim">{relativeTime(entry.createdAt)}</td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {entry.status === "active" ? (
                              <Chip tone={ACTION_META[entry.action].tone}>
                                {entry.expiresAt ? durationFromNow(entry.expiresAt) : "active"}
                              </Chip>
                            ) : entry.status === "expired" ? (
                              <Chip tone="neutral">expired</Chip>
                              ) : (
                              <Chip tone="neutral">revoked</Chip>
                            )}
                            {entry.status === "active" && entry.action !== "warn" ? (
                              <button
                                onClick={() => void revoke(entry)}
                                className="rounded-[0.5rem] p-1 text-fg-dim opacity-0 transition-all hover:bg-white/[0.06] hover:text-fg-soft group-hover:opacity-100"
                                title="Revoke case"
                              >
                                <RotateCcw className="size-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
        </div>

        {cases.data && cases.data.items.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No cases match those filters"
              hint="Try a different action or clear the search - or create the first case from the panel."
              action={
                <Button variant="secondary" size="sm" onClick={() => setFormOpen(true)}>
                  <ShieldHalf className="size-3.5" /> New action
                </Button>
              }
            />
          </div>
        ) : null}

        {cases.data && cases.data.total > 0 ? (
          <div className="flex items-center justify-between border-t border-line px-4 py-3 text-[12px] text-fg-dim">
            <span>
              {cases.data.total} case{cases.data.total === 1 ? "" : "s"} - page {cases.data.page} of {totalPages}
            </span>
            <div className="flex gap-1.5">
              <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>
                Previous
              </Button>
              <Button variant="ghost" size="sm" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}

function ActionForm({
  guildId,
  members,
  requireReason,
  onDone,
}: {
  guildId: string;
  members: { id: string; username: string; displayName: string; bot: boolean }[];
  requireReason: boolean;
  onDone: () => void;
}) {
  const { toast } = useApp();
  const [action, setAction] = useState<ModAction>("timeout");
  const [userId, setUserId] = useState("");
  const [reason, setReason] = useState("");
  const [duration, setDuration] = useState(3600);
  const [busy, setBusy] = useState(false);

  const needsDuration = action === "timeout";
  const reasonRequired = requireReason && action !== "warn";
  const candidates = useMemo(() => members.filter((member) => !member.bot).slice(0, 200), [members]);

  async function submit() {
    if (!userId) {
      toast("Pick a member first", "error");
      return;
    }
    if (reasonRequired && !reason.trim()) {
      toast("This server requires a reason for " + ACTION_META[action].label.toLowerCase(), "error");
      return;
    }
    setBusy(true);
    try {
      await api.act(guildId, {
        action,
        userId,
        reason: reason.trim() || undefined,
        durationSeconds: needsDuration ? duration : undefined,
      });
      toast(ACTION_META[action].label + " created", "ok");
      setReason("");
      onDone();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Action failed", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="mb-3 animate-pop">
      <PanelHeader
        title="Take a moderation action"
        hint="The action runs against Discord first, then a case is recorded with your name on it."
      />
      <div className="mt-4 grid gap-3 md:grid-cols-4">
        <Field label="Action">
          {(id) => (
            <select id={id} value={action} onChange={(event) => setAction(event.target.value as ModAction)} className={selectClass}>
              {MOD_ACTIONS.filter((value) => value !== "unban" && value !== "untimeout").map((value) => (
                <option key={value} value={value}>
                  {ACTION_META[value].label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Member">
          {(id) => (
            <select id={id} value={userId} onChange={(event) => setUserId(event.target.value)} className={selectClass}>
              <option value="">Pick a member...</option>
              {candidates.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.displayName} (@{member.username})
                </option>
              ))}
            </select>
          )}
        </Field>
        {needsDuration ? (
          <Field label="Duration">
            {(id) => (
              <select id={id} value={duration} onChange={(event) => setDuration(Number(event.target.value))} className={selectClass}>
                {DURATIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : (
          <div className="hidden md:block" />
        )}
        <Field label={reasonRequired ? "Reason (required)" : "Reason"} className="md:col-span-4">
          {(id) => (
            <textarea
              id={id}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={320}
              placeholder="What happened? This is shown to the rest of the team."
              className={textareaClass}
            />
          )}
        </Field>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-[11.5px] text-fg-dim">
          {reason.length}/320 characters{reasonRequired ? " - required by server policy" : ""}
        </p>
        <div className="flex gap-2">
          <Button variant="ghost" size="md" onClick={onDone}>
            Cancel
          </Button>
          <Button variant="primary" size="md" loading={busy} onClick={submit}>
            Apply action
          </Button>
        </div>
      </div>
    </Panel>
  );
}
