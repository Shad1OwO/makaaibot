import { CheckCircle2, ExternalLink, Lock, Plus, Server } from "lucide-react";
import { useApp } from "../state/app";
import { Avatar, Button, Chip, EmptyState, Panel, Skeleton } from "../components/ui";
import { compactNumber, hueFor } from "../lib/format";

export function Servers() {
  const { session, guilds, guildsLoading, setActiveGuildId, navigate } = useApp();

  return (
    <div className="mx-auto w-full max-w-[1000px]">
      <header className="mb-6 animate-rise">
        <p className="text-[11px] uppercase tracking-[0.14em] text-fg-dim">Workspace</p>
        <h1 className="font-display mt-1 text-[26px] font-semibold tracking-tight text-fg">Server selection</h1>
        <p className="mt-1.5 max-w-[62ch] text-[13px] leading-relaxed text-fg-muted">
          CrabLouge only surfaces servers where you can manage settings and the bot has been installed. Read-only rows
          mean you can see them, but you need Manage Server to change anything.
        </p>
      </header>

      {guildsLoading ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-[86px]" />
          ))}
        </div>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-2">
        {guilds.map((guild) => (
          <Panel key={guild.id} hover padded={false} className="animate-rise">
            <button
              onClick={() => {
                setActiveGuildId(guild.id);
                navigate("/g/" + guild.id);
              }}
              className="flex w-full items-center gap-3 px-4 py-3.5 text-left"
            >
              <Avatar name={guild.name} src={guild.iconUrl} size={38} hue={hueFor(guild.id)} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] text-fg">{guild.name}</p>
                <p className="text-[11.5px] text-fg-dim">{compactNumber(guild.memberCount)} members</p>
              </div>
              {guild.readOnly ? (
                <Chip tone="warn">
                  <Lock className="size-3" /> read-only
                </Chip>
              ) : guild.botPresent ? (
                <Chip tone="ok">
                  <CheckCircle2 className="size-3" /> bot
                </Chip>
              ) : (
                <Chip tone="neutral">no bot</Chip>
              )}
            </button>
          </Panel>
        ))}
      </div>

      {!guildsLoading && guilds.length === 0 ? (
        <EmptyState
          title="No manageable servers yet"
          hint="Invite the bot to a server you own, then refresh. In demo mode sign in with the demo button to explore sample data."
          action={
            <Button variant="primary" size="sm" onClick={() => navigate("/")}>
              Back to sign-in
            </Button>
          }
        />
      ) : null}

      <Panel className="mt-4 animate-rise">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Plus className="mt-0.5 size-4 text-crab-400" />
            <div>
              <p className="font-display text-[13px] font-semibold text-fg">Add a new server</p>
              <p className="mt-1 max-w-[58ch] text-[12] leading-relaxed text-fg-muted">
                {session?.inviteUrl
                  ? "Invite the bot with the moderation permissions, then open the panel for that server."
                  : "Set DISCORD_CLIENT_ID so the panel can generate an invite link."}
              </p>
            </div>
          </div>
          {session?.inviteUrl ? (
            <a href={session.inviteUrl} target="_blank" rel="noreferrer">
              <Button variant="primary" size="sm">
                Invite CrabLouge <ExternalLink className="size-3" />
              </Button>
            </a>
          ) : (
            <Button variant="secondary" size="sm" disabled>
              Invite link unavailable
            </Button>
          )}
        </div>
      </Panel>
    </div>
  );
}
