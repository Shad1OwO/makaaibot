import { useState } from "react";
import { History, Search } from "lucide-react";
import { api } from "../lib/api";
import { useAsync, useDebounced } from "../lib/hooks";
import { useApp } from "../state/app";
import { PageHeader } from "../components/PageHeader";
import { Avatar, Chip, EmptyState, Panel, Skeleton, inputClass } from "../components/ui";
import { absoluteDate, hueFor, relativeTime } from "../lib/format";

function toneFor(action: string): "neutral" | "danger" | "warn" | "ok" | "info" | "accent" {
  if (action.startsWith("moderation")) return "danger";
  if (action.startsWith("case")) return "warn";
  if (action.startsWith("automation")) return "accent";
  if (action.startsWith("settings")) return "info";
  return "neutral";
}

export function AuditLog() {
  const { activeGuild, activeGuildId } = useApp();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search);
  const log = useAsync(
    () => (activeGuildId ? api.audit(activeGuildId, { search: debounced, page, pageSize: 25 }) : Promise.reject(new Error("no guild"))),
    [activeGuildId, debounced, page],
  );

  if (!activeGuild) return null;
  const totalPages = log.data ? Math.max(1, Math.ceil(log.data.total / log.data.pageSize)) : 1;

  return (
    <div>
      <PageHeader
        guild={activeGuild}
        eyebrow="Audit log"
        title="Every change, on the record"
        subtitle="Who changed what, and when - including actions triggered from Discord itself."
      />

      <Panel className="animate-rise" padded={false}>
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-fg-dim" />
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search actor, action, target or detail"
              className={inputClass + " pl-9"}
            />
          </div>
          <Chip tone="neutral">
            <History className="size-3" /> {log.data?.total ?? 0} entries
          </Chip>
        </div>

        {log.loading && !log.data ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 8 }).map((_, index) => (
              <Skeleton key={index} className="h-10" />
            ))}
          </div>
        ) : null}

        <div className="divide-y divide-line">
          {(log.data?.items ?? []).map((entry) => (
            <div key={entry.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 transition-colors hover:bg-white/[0.022]">
              <Avatar name={entry.actorTag} size={26} hue={hueFor(entry.actorId)} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-fg-soft">
                  <span className="text-fg">{entry.actorTag}</span>
                  <Chip tone={toneFor(entry.action)}>
                    <span className="font-mono text-[10.5px]">{entry.action}</span>
                  </Chip>
                  {entry.target ? <span className="text-fg-muted">{entry.target}</span> : null}
                </p>
                {entry.detail ? <p className="truncate text-[11.5px] text-fg-dim">{entry.detail}</p> : null}
              </div>
              <div className="text-right">
                <p className="text-[11.5px] text-fg-muted">{relativeTime(entry.createdAt)}</p>
                <p className="text-[10.5px] text-fg-dim">{absoluteDate(entry.createdAt)}</p>
              </div>
            </div>
          ))}
        </div>

        {log.data && log.data.items.length === 0 ? (
          <div className="p-4">
            <EmptyState title="Nothing logged yet" hint="Actions taken through the panel or the bot show up here instantly." />
          </div>
        ) : null}

        {log.data && log.data.total > 0 ? (
          <div className="flex items-center justify-between border-t border-line px-4 py-3 text-[12px] text-fg-dim">
            <span>page {log.data.page} of {totalPages}</span>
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
