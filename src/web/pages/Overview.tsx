import { useMemo } from "react";
import {
  ArrowUpRight,
  DoorOpen,
  Gavel,
  MessageSquare,
  Sparkles,
  TriangleAlert,
  UserPlus,
  Users,
} from "lucide-react";
import { api } from "../lib/api";
import { useAsync } from "../lib/hooks";
import { useApp } from "../state/app";
import { PageHeader } from "../components/PageHeader";
import { ActivityChart, BarList, RingStat } from "../components/charts";
import { Chip, EmptyState, Panel, PanelHeader, Skeleton, Avatar } from "../components/ui";
import { ACTION_META } from "@shared/constants";
import { compactNumber, fullNumber, hueFor, relativeTime } from "../lib/format";

export function Overview() {
  const { activeGuild, activeGuildId, navigate } = useApp();
  const overview = useAsync(() => (activeGuildId ? api.overview(activeGuildId) : Promise.reject(new Error("no guild"))), [activeGuildId]);

  const breakdown = useMemo(() => {
    if (!overview.data) return [];
    return overview.data.actionBreakdown.map((item) => ({
      label: ACTION_META[item.action]?.label ?? item.action,
      value: item.count,
      color:
        item.action === "ban"
          ? "#ff6b57"
          : item.action === "kick"
            ? "#f6b23d"
            : item.action === "timeout"
              ? "#8f6bff"
              : item.action === "warn"
                ? "#6fb6ff"
                : "#45d6b1",
    }));
  }, [overview.data]);

  if (!activeGuild) return <NoGuild />;

  return (
    <div>
      <PageHeader
        guild={activeGuild}
        eyebrow="Overview"
        title={activeGuild.name}
        subtitle="Live snapshot of moderation load, growth and automation health."
        actions={
          <>
            <button
              onClick={() => navigate("/g/" + activeGuild.id + "/moderation")}
              className="inline-flex h-9 items-center gap-1.5 rounded-[0.65rem] border border-line-strong bg-white/[0.04] px-3 text-[12.5px] text-fg-soft transition-colors hover:bg-white/[0.07] hover:text-fg"
            >
              <Gavel className="size-3.5" /> New case
            </button>
            <button
              onClick={() => navigate("/g/" + activeGuild.id + "/automations")}
              className="inline-flex h-9 items-center gap-1.5 rounded-[0.65rem] border border-line-strong bg-white/[0.04] px-3 text-[12.5px] text-fg-soft transition-colors hover:bg-white/[0.07] hover:text-fg"
            >
              <Sparkles className="size-3.5" /> Automations
            </button>
          </>
        }
      />

      {overview.error ? <ErrorNote message={overview.error} /> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {overview.loading && !overview.data
          ? Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-[104px]" />)
          : overview.data
            ? [
                {
                  key: "members",
                  icon: Users,
                  label: "Members",
                  value: fullNumber(overview.data.memberCount),
                  note: overview.data.onlineCount !== null ? compactNumber(overview.data.onlineCount) + " online now" : "presence unavailable",
                  tone: "text-sea-400",
                },
                {
                  key: "cases",
                  icon: Gavel,
                  label: "Cases this day",
                  value: String(overview.data.caseStats.last24h),
                  note: fullNumber(overview.data.caseStats.total) + " total cases",
                  tone: "text-crab-400",
                },
                {
                  key: "joins",
                  icon: UserPlus,
                  label: "Joins (7 days)",
                  value: compactNumber(overview.data.newMembers7d),
                  note: compactNumber(overview.data.messageCount24h) + " messages today",
                  tone: "text-berry-400",
                },
                {
                  key: "automations",
                  icon: Sparkles,
                  label: "Automations on",
                  value: String(overview.data.automationsActive),
                  note: "of " + overview.data.automationsTotal + " configured",
                  tone: "text-sun-400",
                },
              ].map((stat) => (
                <Panel key={stat.key} hover className="animate-rise">
                  <div className="flex items-start justify-between">
                    <stat.icon className={"size-4 " + stat.tone} />
                    <ArrowUpRight className="size-3.5 text-fg-dim" />
                  </div>
                  <p className="mt-4 font-display text-[27px] leading-none font-semibold tracking-tight text-fg tnum">
                    {stat.value}
                  </p>
                  <p className="mt-1.5 text-[11px] uppercase tracking-[0.11em] text-fg-dim">{stat.label}</p>
                  <p className="mt-2 truncate text-[11.5px] text-fg-muted">{stat.note}</p>
                </Panel>
              ))
            : null}
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-[1.55fr_1fr]">
        <Panel className="animate-rise">
          <PanelHeader
            title="Community activity"
            hint="Messages and joins across the last 14 days."
            action={<Chip tone="neutral">14d</Chip>}
          />
          <div className="mt-4">
            {overview.data ? <ActivityChart data={overview.data.activity} /> : <Skeleton className="h-[240px]" />}
          </div>
        </Panel>

        <Panel className="animate-rise">
          <PanelHeader title="Moderation mix" hint="How the team acts, by case type." />
          <div className="mt-4">
            {overview.data ? <BarList items={breakdown} /> : <Skeleton className="h-[180px]" />}
          </div>
          {overview.data ? (
            <div className="mt-5 border-t border-line pt-4">
              <RingStat
                value={overview.data.automationsActive}
                total={Math.max(1, overview.data.automationsTotal)}
                label="Automations live"
                color="#45d6b1"
              />
            </div>
          ) : null}
        </Panel>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        <Panel className="animate-rise">
          <PanelHeader
            title="Recent cases"
            hint="Latest moderation actions taken from the panel or Discord."
            action={
              <button
                onClick={() => navigate("/g/" + activeGuild.id + "/moderation")}
                className="text-[12px] text-fg-dim transition-colors hover:text-fg-soft"
              >
                View all
              </button>
            }
          />
          <ul className="mt-3 flex flex-col divide-y divide-line">
            {(overview.data?.recentCases ?? []).slice(0, 6).map((entry) => (
              <li key={entry.id} className="flex items-center gap-3 py-2.5">
                <Avatar name={entry.targetTag} size={26} hue={hueFor(entry.targetId)} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] text-fg-soft">
                    {entry.targetTag}
                    <span className="text-fg-dim"> - {entry.reason || "no reason"}</span>
                  </p>
                  <p className="text-[10.5px] text-fg-dim">
                    #{entry.id} by {entry.moderatorTag} - {relativeTime(entry.createdAt)}
                  </p>
                </div>
                <Chip tone={ACTION_META[entry.action]?.tone ?? "neutral"}>{ACTION_META[entry.action]?.label ?? entry.action}</Chip>
              </li>
            ))}
          </ul>
          {overview.data && overview.data.recentCases.length === 0 ? (
            <EmptyState title="No cases yet" hint="Warnings, timeouts and bans created here will show up instantly." />
          ) : null}
        </Panel>

        <Panel className="animate-rise">
          <PanelHeader
            title="Watched members"
            hint="People with the most moderation history right now."
            action={
              <button
                onClick={() => navigate("/g/" + activeGuild.id + "/members")}
                className="text-[12px] text-fg-dim transition-colors hover:text-fg-soft"
              >
                Roster
              </button>
            }
          />
          <ul className="mt-3 flex flex-col divide-y divide-line">
            {(overview.data?.topMembers ?? []).map((member) => (
              <li key={member.id} className="flex items-center gap-3 py-2.5">
                <Avatar name={member.tag} size={26} hue={hueFor(member.id)} />
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg-soft">{member.tag}</span>
                <span className="text-[11.5px] tabular-nums text-fg-muted">{member.count} cases</span>
              </li>
            ))}
          </ul>
          {overview.data && overview.data.topMembers.length === 0 ? (
            <EmptyState title="A clean slate" hint="Nobody has moderation cases in this server." />
          ) : null}
          <div className="mt-5 grid grid-cols-3 gap-2 border-t border-line pt-4">
            {[
              { icon: TriangleAlert, label: "Warns", value: overview.data?.caseStats.warns ?? 0, tone: "text-sky-400" },
              { icon: DoorOpen, label: "Kicks", value: overview.data?.caseStats.kicks ?? 0, tone: "text-sun-400" },
              { icon: Gavel, label: "Bans", value: overview.data?.caseStats.bans ?? 0, tone: "text-crab-400" },
            ].map((item) => (
              <div key={item.label} className="rounded-[0.7rem] border border-line bg-white/[0.02] px-3 py-2.5">
                <item.icon className={"size-3.5 " + item.tone} />
                <p className="mt-2 font-display text-[18px] font-semibold leading-none text-fg tnum">{item.value}</p>
                <p className="mt-1 text-[10.5px] uppercase tracking-[0.1em] text-fg-dim">{item.label}</p>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <Panel className="mt-3 animate-rise">
        <PanelHeader
          title="Audit trail"
          hint="Every settings change and moderation action, newest first."
          action={<MessageSquare className="size-4 text-fg-dim" />}
        />
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-left">
            <thead>
              <tr className="text-[10.5px] uppercase tracking-[0.1em] text-fg-dim">
                <th className="py-2 pr-4 font-medium">When</th>
                <th className="py-2 pr-4 font-medium">Actor</th>
                <th className="py-2 pr-4 font-medium">Action</th>
                <th className="py-2 font-medium">Target</th>
              </tr>
            </thead>
            <tbody>
              {(overview.data?.recentAudit ?? []).map((entry) => (
                <tr key={entry.id} className="border-t border-line text-[12.5px]">
                  <td className="py-2 pr-4 text-fg-dim">{relativeTime(entry.createdAt)}</td>
                  <td className="py-2 pr-4 text-fg-soft">{entry.actorTag}</td>
                  <td className="py-2 pr-4">
                    <span className="font-mono text-[11.5px] text-fg-muted">{entry.action}</span>
                  </td>
                  <td className="py-2 text-fg-muted">{entry.target ?? "--"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {overview.data && overview.data.recentAudit.length === 0 ? (
          <EmptyState title="Nothing logged yet" hint="Changes made through this panel appear here." />
        ) : null}
      </Panel>
    </div>
  );
}

function ErrorNote({ message }: { message: string }) {
  return (
    <div className="mb-3 flex items-center gap-2 rounded-[0.7rem] border border-[#5b232b] bg-[#2a1216]/70 px-3 py-2 text-[12.5px] text-[#ffc0bb]">
      <TriangleAlert className="size-3.5" /> {message}
    </div>
  );
}

function NoGuild() {
  const { navigate } = useApp();
  return (
    <Panel className="mx-auto mt-16 max-w-[520px] text-center">
      <Users className="mx-auto size-6 text-fg-dim" />
      <p className="mt-3 font-display text-[16px] font-semibold text-fg">Pick a server to begin</p>
      <p className="mx-auto mt-1.5 max-w-[40ch] text-[12.5px] leading-relaxed text-fg-muted">
        CrabLouge only lists servers where you have Manage Server and the bot has been invited.
      </p>
      <button
        onClick={() => navigate("/servers")}
        className="mt-4 inline-flex h-9 items-center rounded-[0.65rem] bg-crab-500 px-4 text-[13px] font-semibold text-[#1a0906]"
      >
        Manage servers
      </button>
    </Panel>
  );
}
