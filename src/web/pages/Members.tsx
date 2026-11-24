import { useState } from "react";
import { Clock, Search, ShieldAlert, Users } from "lucide-react";
import { api } from "../lib/api";
import { useAsync, useDebounced } from "../lib/hooks";
import { useApp } from "../state/app";
import { PageHeader } from "../components/PageHeader";
import { Avatar, Chip, EmptyState, Panel, Skeleton, inputClass, selectClass } from "../components/ui";
import { compactNumber, durationFromNow, hueFor, relativeTime } from "../lib/format";

const RISK_META = {
  clean: { label: "Clean", tone: "ok" as const },
  watch: { label: "Watch", tone: "warn" as const },
  high: { label: "High", tone: "danger" as const },
};

export function Members() {
  const { activeGuild, activeGuildId } = useApp();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"joined" | "name" | "risk">("joined");
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search);

  const members = useAsync(
    () =>
      activeGuildId
        ? api.members(activeGuildId, { search: debounced, sort, page, pageSize: 20 })
        : Promise.reject(new Error("no guild")),
    [activeGuildId, debounced, sort, page],
  );

  if (!activeGuild) return null;
  const totalPages = members.data ? Math.max(1, Math.ceil(members.data.total / members.data.pageSize)) : 1;

  return (
    <div>
      <PageHeader
        guild={activeGuild}
        eyebrow="Members"
        title="Roster"
        subtitle="Joined dates, roles, active timeouts and moderation history in one list."
      />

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
              placeholder="Search by username, display name or id"
              className={inputClass + " pl-9"}
            />
          </div>
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as typeof sort)}
            className={selectClass + " w-auto min-w-[140px]"}
          >
            <option value="joined">Newest joins</option>
            <option value="name">Name A-Z</option>
            <option value="risk">Risk first</option>
          </select>
        </div>

        {members.loading && !members.data ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-12" />
            ))}
          </div>
        ) : null}

       <div className="divide-y divide-line">
          {(members.data?.items ?? []).map((entry) => (
            <div key={entry.member.id} className="flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.022]">
              <Avatar name={entry.member.displayName} src={entry.member.avatarUrl} size={34} hue={hueFor(entry.member.id)} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate text-[13px] text-fg">
                  {entry.member.displayName}
                  {entry.member.bot ? <Chip tone="info">bot</Chip> : null}
                  {entry.member.timedOutUntil ? (
                    <Chip tone="warn">
                      <Clock className="size-3" /> {durationFromNow(entry.member.timedOutUntil)}
                    </Chip>
                  ) : null}
                </p>
                <p className="truncate text-[11.5px] text-fg-dim">
                  @{entry.member.username} - joined {entry.member.joinedAt ? relativeTime(entry.member.joinedAt) : "unknown"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Chip tone={RISK_META[entry.risk].tone}>
                  {entry.risk === "high" ? <ShieldAlert className="size-3" /> : null}
                  {RISK_META[entry.risk].label}
                </Chip>
                <span className="w-[74px] text-right text-[11.5px] tabular-nums text-fg-muted">
                  {entry.caseCount} case{entry.caseCount === 1 ? "" : "s"}
                </span>
              </div>
            </div>
          ))}
        </div>

        {members.data && members.data.items.length === 0 ? (
          <div className="p-4">
            <EmptyState title="Nobody matches that search" hint="Clear the search to see the full roster." />
          </div>
        ) : null}

        {members.data && members.data.total > 0 ? (
          <div className="flex items-center justify-between border-t border-line px-4 py-3 text-[12px] text-fg-dim">
            <span>
              {compactNumber(members.data.total)} members - page {members.data.page} of {totalPages}
            </span>
            <div className="flex gap-1.5">
              <button disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))} className="rounded-[0.55rem] px-2.5 py-1 transition-colors hover:bg-white/[0.05] disabled:opacity-40">
                Previous
              </button>
              <button disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)} className="rounded-[0.55rem] px-2.5 py-1 transition-colors hover:bg-white/[0.05] disabled:opacity-40">
                Next
              </button>
            </div>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}
