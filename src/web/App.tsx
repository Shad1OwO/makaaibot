import { useEffect, useRef } from "react";
import { useApp } from "./state/app";
import { Shell } from "./components/Shell";
import { SignIn } from "./pages/SignIn";
import { Overview } from "./pages/Overview";
import { Moderation } from "./pages/Moderation";
import { Members } from "./pages/Members";
import { Automations } from "./pages/Automations";
import { Settings } from "./pages/Settings";
import { AuditLog } from "./pages/AuditLog";
import { BotStatus } from "./pages/BotStatus";
import { ReactionRoles } from "./pages/ReactionRoles";
import { ServerBuilder } from "./pages/ServerBuilder";
import { Servers } from "./pages/Servers";
import { Button, Panel, Skeleton } from "./components/ui";

const SECTIONS = ["", "moderation", "members", "automations", "builder", "reaction-roles", "settings", "audit", "bot"];

export function App() {
  const { session, sessionLoading, route, guilds, activeGuildId, setActiveGuildId, navigate } = useApp();
  const redirected = useRef(false);

  // Keep the guild id in the hash in sync with the active guild.
  useEffect(() => {
    const match = /^\/g\/(\d{6,20})/.exec(route);
    const guildId = match?.[1];
    if (guildId && guildId !== activeGuildId && guilds.some((guild) => guild.id === guildId)) {
      setActiveGuildId(guildId);
    }
  }, [route, activeGuildId, guilds, setActiveGuildId]);

  const parts = route.split("/").filter(Boolean);

  // First run after sign-in: jump to the first manageable server exactly once.
  useEffect(() => {
    if (!session?.user || sessionLoading) return;
    if (redirected.current) return;
    if (parts.length !== 0) return;
    const first = guilds.find((guild) => !guild.readOnly) ?? guilds[0];
    if (!first) return;
    redirected.current = true;
    navigate("/g/" + first.id);
  }, [session, sessionLoading, guilds, parts.length, navigate]);

  if (sessionLoading) return <BootSkeleton />;
  if (!session?.user) return <SignIn />;

  if (parts[0] === "servers") {
    return (
      <Shell>
        <Servers />
      </Shell>
    );
  }

  if (parts.length === 0) {
    if (guilds.length === 0) {
      return (
        <Shell>
          <Servers />
        </Shell>
      );
    }
    return (
      <Shell>
        <BootSkeleton />
      </Shell>
    );
  }

  const section = parts[0] === "g" ? parts[2] ?? "" : parts[0] ?? "";
  if (!SECTIONS.includes(section)) {
    return (
      <Shell>
        <NotFound />
      </Shell>
    );
  }

  return (
    <Shell>
      {section === "" ? <Overview /> : null}
      {section === "moderation" ? <Moderation /> : null}
      {section === "members" ? <Members /> : null}
      {section === "automations" ? <Automations /> : null}
      {section === "builder" ? <ServerBuilder /> : null}
      {section === "reaction-roles" ? <ReactionRoles /> : null}
      {section === "settings" ? <Settings /> : null}
      {section === "audit" ? <AuditLog /> : null}
      {section === "bot" ? <BotStatus /> : null}
    </Shell>
  );
}

function BootSkeleton() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-ink-975 px-6">
      <div className="w-full max-w-[420px] space-y-3">
        <Skeleton className="h-9 w-40" />
        <Skeleton className="h-[86px]" />
        <Skeleton className="h-[140px]" />
        <Skeleton className="h-[86px]" />
      </div>
    </div>
  );
}

function NotFound() {
  const { navigate } = useApp();
  return (
    <Panel className="mx-auto mt-20 max-w-[460px] text-center">
      <p className="font-display text-[16px] font-semibold text-fg">That page does not exist</p>
      <p className="mt-1.5 text-[12.5px] text-fg-muted">The link may be out of date. Head back to the overview.</p>
      <Button variant="primary" size="sm" className="mt-4" onClick={() => navigate("/")}>
        Back to the panel
      </Button>
    </Panel>
  );
}
