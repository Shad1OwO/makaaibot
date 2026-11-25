import type { ReactNode } from "react";
import { useMemo } from "react";
import {
  Activity,
  ChevronsUpDown,
  FolderTree,
  SmilePlus,
  Command,
  Gauge,
  History,
  LogOut,
  Plus,
  Settings2,
  ShieldHalf,
  Sparkles,
  Users,
  Waypoints,
} from "lucide-react";
import { useApp } from "../state/app";
import { Avatar, Button, Chip } from "./ui";
import { compactNumber, hueFor } from "../lib/format";
import { api } from "../lib/api";
import { Toasts } from "./Toasts";

const NAV = [
  { key: "", label: "Overview", icon: Gauge, hint: "Health, activity and recent events" },
  { key: "moderation", label: "Moderation", icon: ShieldHalf, hint: "Cases, warn/bans, timeouts" },
  { key: "members", label: "Members", icon: Users, hint: "Roster with risk signals" },
  { key: "automations", label: "Automations", icon: Sparkles, hint: "Welcomer, autorole, responders" },
  { key: "builder", label: "Server builder", icon: FolderTree, hint: "Channels and roles" },
  { key: "reaction-roles", label: "Reaction roles", icon: SmilePlus, hint: "Self-assign role panels" },
  { key: "settings", label: "Settings", icon: Settings2, hint: "Channels, logs, policy" },
  { key: "audit", label: "Audit log", icon: History, hint: "Every change, timestamped" },
  { key: "bot", label: "Bot status", icon: Activity, hint: "Gateway connection details" },
] as const;

function guildHref(guildId: string, section: string): string {
  return "/g/" + guildId + (section ? "/" + section : "");
}

export function Shell({ children }: { children: ReactNode }) {
  const { session, guilds, activeGuild, activeGuildId, setActiveGuildId, route, navigate, guildsLoading } = useApp();

  const activeSection = useMemo(() => {
    const parts = route.split("/").filter(Boolean);
    if (parts.length === 0) return "";
    return parts[2] ?? "";
  }, [route]);

  const topGuilds = guilds.slice(0, 5);

  return (
    <div className="min-h-dvh bg-ink-975 text-fg">
      <div className="pointer-events-none fixed inset-0 opacity-70">
        <div className="absolute -left-40 -top-40 size-[560px] rounded-full bg-[radial-gradient(circle,rgba(255,107,87,0.16),transparent_65%)] blur-2xl" />
        <div className="absolute -bottom-56 right-[-10%] size-[620px] rounded-full bg-[radial-gradient(circle,rgba(69,214,177,0.12),transparent_62%)] blur-3xl" />
      </div>

      <div className="relative mx-auto flex w-full max-w-[1360px] flex-col gap-0 px-4 lg:flex-row lg:gap-6 lg:px-6">
        <aside className="sticky top-0 hidden h-dvh w-[268px] shrink-0 flex-col py-5 lg:flex">
          <button
            onClick={() => navigate("/")}
            className="group flex items-center gap-2.5 rounded-[0.8rem] px-2 py-1.5 text-left transition-colors hover:bg-white/[0.04]"
          >
            <CrabMark />
            <div>
              <p className="font-display text-[15px] font-semibold tracking-tight text-fg">CrabLouge</p>
              <p className="text-[11px] text-fg-dim">Discord control panel</p>
            </div>
          </button>

          <div className="mt-5">
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-fg-dim">Servers</span>
              <span className="text-[10.5px] tabular-nums text-fg-dim">{guilds.length}</span>
            </div>
            <div className="flex flex-col gap-1">
              {guildsLoading && guilds.length === 0 ? (
                <div className="h-9 animate-pulse rounded-[0.7rem] bg-white/[0.05]" />
              ) : null}
              {topGuilds.map((guild) => {
                const active = guild.id === activeGuildId;
                return (
                  <button
                    key={guild.id}
                    onClick={() => {
                      setActiveGuildId(guild.id);
                      navigate(guildHref(guild.id, ""));
                    }}
                    className={
                      "group flex items-center gap-2.5 rounded-[0.7rem] border px-2 py-1.5 text-left transition-all duration-200 " +
                      (active
                        ? "border-line-strong bg-white/[0.055] text-fg"
                        : "border-transparent text-fg-muted hover:border-line hover:bg-white/[0.03] hover:text-fg-soft")
                    }
                  >
                    <Avatar name={guild.name} src={guild.iconUrl} size={24} hue={hueFor(guild.id)} />
                    <span className="min-w-0 flex-1 truncate text-[12.5px]">{guild.name}</span>
                    <span className="text-[10.5px] tabular-nums text-fg-dim">{compactNumber(guild.memberCount)}</span>
                  </button>
                );
              })}
              <button
                onClick={() => navigate("/servers")}
                className="flex items-center gap-2 rounded-[0.7rem] px-2 py-1.5 text-[12px] text-fg-dim transition-colors hover:bg-white/[0.03] hover:text-fg-muted"
              >
                <Plus className="size-3.5" /> Manage servers
              </button>
            </div>
          </div>

          {activeGuild ? (
            <nav className="mt-6 flex flex-1 flex-col gap-0.5">
              <div className="mb-1.5 flex items-center justify-between px-2">
                <span className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-fg-dim">Panel</span>
                {activeGuild.readOnly ? <Chip tone="warn">read-only</Chip> : null}
              </div>
              {NAV.map((item) => {
                const active = item.key === activeSection || (item.key === "" && activeSection === "");
                const Icon = item.icon;
                return (
                  <button
                    key={item.key || "overview"}
                    onClick={() => navigate(guildHref(activeGuild.id, item.key))}
                    className={
                      "group flex items-center gap-2.5 rounded-[0.65rem] px-2.5 py-2 text-left text-[12.8px] transition-all duration-200 " +
                      (active
                        ? "bg-white/[0.06] text-fg shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                        : "text-fg-muted hover:bg-white/[0.03] hover:text-fg-soft")
                    }
                  >
                    <Icon className={"size-4 " + (active ? "text-crab-400" : "text-fg-dim group-hover:text-fg-muted")} />
                    <span>{item.label}</span>
                    {active ? <span className="ml-auto h-1 w-1 rounded-full bg-crab-400" /> : null}
                  </button>
                );
              })}
            </nav>
          ) : (
            <div className="mt-6 flex-1" />
          )}

          <div className="mt-4 border-t border-line pt-3">
          {session?.user ? (
              <div className="flex items-center gap-2.5 px-1.5">
                <Avatar name={session.user.username} src={session.user.avatarUrl} size={28} hue={hueFor(session.user.id)} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] text-fg">{session.user.globalName ?? session.user.username}</p>
                  <p className="truncate text-[10.5px] text-fg-dim">{sessionLabel(session.user)}</p>
                </div>
                <button
                  onClick={async () => {
                    await api.logout().catch(() => undefined);
                    window.location.hash = "/";
                    window.location.reload();
                  }}
                  className="rounded-[0.5rem] p-1.5 text-fg-dim transition-colors hover:bg-white/[0.06] hover:text-fg-soft"
                  title="Sign out"
                >
                  <LogOut className="size-4" />
                </button>
              </div>
            ) : null}
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <MobileBar />
          <main className="min-w-0 flex-1 py-5 lg:py-7">{children}</main>
        </div>
      </div>
      <Toasts />
    </div>
  );
}

function CrabMark() {
  return (
    <span className="relative grid size-9 place-items-center rounded-[0.75rem] border border-crab-500/25 bg-gradient-to-br from-crab-600/35 to-[#2a0f0f] shadow-[0_10px_28px_-16px_rgba(255,107,87,0.9)]">
      <Waypoints className="absolute size-4 text-crab-300/40" />
      <Command className="relative size-4 text-crab-300" />
    </span>
  );
}


function MobileBar() {
  const { guilds, activeGuild, activeGuildId, setActiveGuildId, navigate, route } = useApp();
  const section = route.split("/")[2] ?? "";
  return (
    <div className="sticky top-0 z-30 -mx-4 mb-3 border-b border-line bg-ink-975/90 px-4 py-2.5 backdrop-blur-md lg:hidden">
      <div className="flex items-center gap-2">
        <CrabMark />
        <select
          value={activeGuildId ?? ""}
          onChange={(event) => {
            setActiveGuildId(event.target.value);
            navigate("/g/" + event.target.value);
          }}
          className="h-8 min-w-0 flex-1 rounded-[0.55rem] border border-line-strong bg-ink-850 px-2 text-[12px] text-fg"
        >
          {guilds.map((guild) => (
            <option key={guild.id} value={guild.id}>
              {guild.name}
            </option>
          ))}
        </select>
      </div>
      {activeGuild ? (
        <div className="mt-2 -mx-1 flex gap-1 overflow-x-auto pb-0.5">
          {NAV.map((item) => {
            const active = item.key === section;
            const Icon = item.icon;
            return (
              <button
                key={item.key || "overview"}
                onClick={() => navigate(guildHref(activeGuild.id, item.key))}
                className={
                  "flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] transition-colors " +
                  (active
                    ? "border-crab-500/50 bg-crab-500/12 text-crab-300"
                    : "border-line-strong bg-white/[0.03] text-fg-muted")
                }
              >
                <Icon className="size-3" />
                {item.label}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
function sessionLabel(user: { demo?: boolean; local?: boolean; mode?: string }): string {
  if (user.local) {
    return user.mode === "trust" ? "local access (no login)" : "panel password";
  }
  return user.demo ? "demo session" : "Discord account";
}

export { NAV, guildHref };
