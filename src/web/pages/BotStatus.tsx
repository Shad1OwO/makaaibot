import { useMemo, useState } from "react";
import { Activity, Cog, Command, Link2, RefreshCw, Server, Sparkles, Terminal, Wifi, WifiOff } from "lucide-react";
import { api } from "../lib/api";
import { useAsync, useInterval } from "../lib/hooks";
import { useApp } from "../state/app";
import { PageHeader } from "../components/PageHeader";
import { Avatar, Button, Chip, EmptyState, Panel, PanelHeader, Skeleton } from "../components/ui";
import { absoluteDate, compactNumber } from "../lib/format";

export function BotStatus() {
  const { toast, session } = useApp();
  const bot = useAsync(() => api.bot(), []);
  const [busy, setBusy] = useState(false);
  useInterval(() => bot.reload(), 12000);

  const uptime = useMemo(() => {
    const seconds = bot.data?.uptimeSeconds ?? 0;
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    if (days > 0) return days + "d " + hours + "h";
    if (hours > 0) return hours + "h " + minutes + "m";
    return minutes + "m";
  }, [bot.data]);

  async function reseed() {
    setBusy(true);
    try {
      await api.reseed();
      toast("Demo data regenerated", "ok");
      bot.reload();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not regenerate demo data", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="System"
        title="Bot status"
        subtitle="Gateway connectivity, latency and the command catalogue exposed to Discord."
        actions={
          <Button variant="secondary" size="md" onClick={() => bot.reload()} loading={bot.loading}>
            <RefreshCw className="size-3.5" /> Refresh
          </Button>
        }
      />

      <div className="grid gap-3 lg:grid-cols-[1.2fr_1fr]">
        <Panel className="animate-rise">
          <PanelHeader title="Connection" hint="The bot connects to Discord over the gateway websocket." />
          {bot.loading && !bot.data ? (
            <Skeleton className="mt-4 h-[120px]" />
          ) : (
            <div className="mt-4 space-y-3">
              <div className="flex items-center gap-3 rounded-[0.8rem] border border-line bg-white/[0.02] px-3.5 py-3">
                {bot.data?.connected ? <Wifi className="size-4 text-sea-400" /> : <WifiOff className="size-4 text-fg-dim" />}
                <div className="flex-1">
                  <p className="text-[13px] text-fg">{bot.data?.connected ? "Connected" : bot.data?.demoMode ? "Demo mode - no gateway" : "Disconnected"}</p>
                  <p className="text-[11.5px] text-fg-dim">
                    {bot.data?.tag ? "Signed in as " + bot.data.tag : "No bot token configured"}
                  </p>
                </div>
                <Chip tone={bot.data?.connected ? "ok" : "neutral"}>{bot.data?.connected ? "live" : "offline"}</Chip>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: "Latency", value: bot.data?.latencyMs !== null && bot.data?.latencyMs !== undefined ? bot.data.latencyMs + " ms" : "--" },
                  { label: "Servers", value: compactNumber(bot.data?.guildCount ?? 0) },
                  { label: "Uptime", value: uptime },
                  { label: "Version", value: bot.data?.version ?? "0.1.0" },
                ].map((item) => (
                  <div key={item.label} className="rounded-[0.7rem] border border-line bg-white/[0.02] px-3 py-2.5">
                    <p className="text-[10.5px] uppercase tracking-[0.1em] text-fg-dim">{item.label}</p>
                    <p className="mt-1 font-display text-[15px] font-semibold text-fg tnum">{item.value}</p>
                  </div>
                ))}
              </div>
              {bot.data?.lastError ? (
                <p className="rounded-[0.7rem] border border-[#5b232b] bg-[#2a1216]/70 px-3 py-2 text-[12px] text-[#ffc0bb]">{bot.data.lastError}</p>
              ) : null}
            </div>
          )}
        </Panel>

        <Panel className="animate-rise">
          <PanelHeader title="Install link" hint="Invite the bot with the permissions the panel needs." />
          <div className="mt-4 space-y-3">
            {bot.data?.inviteUrl ? (
              <a
                href={bot.data.inviteUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-[0.7rem] border border-line-strong bg-white/[0.03] px-3 py-2.5 text-[12.5px] text-fg-soft transition-colors hover:bg-white/[0.06]"
              >
                <Link2 className="size-3.5 text-crab-400" /> Add CrabLouge to a server
              </a>
            ) : (
              <p className="rounded-[0.7rem] border border-dashed border-line-strong px-3 py-2.5 text-[12px] text-fg-muted">
                Set DISCORD_CLIENT_ID in .env to generate an invite link.
              </p>
            )}
            <div className="rounded-[0.7rem] border border-line bg-white/[0.02] px-3 py-2.5 text-[11.5px] leading-relaxed text-fg-muted">
              Required permissions: Manage Roles, Manage Messages, Kick Members, Ban Members, Moderate Members,
              View Audit Log, Send Messages, Embed Links.
            </div>
            {session?.user?.demo ? (
              <div className="rounded-[0.7rem] border border-line bg-white/[0.02] px-3 py-3">
                <p className="text-[11.5px] uppercase tracking-[0.1em] text-fg-dim">Demo data</p>
                <p className="mt-1 text-[12px] text-fg-muted">
                  Generated {bot.data?.demoSeed?.generatedAt ? absoluteDate(bot.data.demoSeed.generatedAt) : "on boot"}
                </p>
                <Button variant="secondary" size="sm" className="mt-2" loading={busy} onClick={reseed}>
                  <RefreshCw className="size-3.5" /> Regenerate sample data
                </Button>
              </div>
            ) : null}
          </div>
        </Panel>
      </div>

      {bot.data?.summarizer ? (
        <Panel className="mt-3 animate-rise">
          <PanelHeader
            title="/summarize engine"
            hint={
              bot.data.summarizer.engine === "ai"
                ? "Conversations are read by the configured AI model."
                : "No SUMMARY_API_KEY is set, so the offline extractive summarizer answers."
            }
            action={<Cog className="size-4 text-fg-dim" />}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <Chip tone={bot.data.summarizer.engine === "ai" ? "ok" : "warn"}>
              {bot.data.summarizer.engine === "ai" ? "AI" : "offline"}
            </Chip>
            {bot.data.summarizer.engine === "ai" ? (
              <Chip tone="neutral">{bot.data.summarizer.provider === "gemini" ? "Gemini" : "OpenAI-compatible"}</Chip>
            ) : null}
            {bot.data.summarizer.model ? <Chip tone="neutral">{bot.data.summarizer.model}</Chip> : null}
            {bot.data.summarizer.baseUrl ? <Chip tone="neutral">{bot.data.summarizer.baseUrl}</Chip> : null}
            <Chip tone="neutral">
              thinking {bot.data.summarizer.thinkingBudget} + answer {bot.data.summarizer.answerTokens} tokens
            </Chip>
            {bot.data.summarizer.reasoningEffort ? (
              <Chip tone="neutral">effort {bot.data.summarizer.reasoningEffort}</Chip>
            ) : null}
            <Chip tone="neutral">max {bot.data.summarizer.maxMessages} messages</Chip>
            <Chip tone="neutral">timeout {bot.data.summarizer.requestTimeoutSeconds}s</Chip>
            <Chip tone="neutral">from {bot.data.summarizer.source}</Chip>
          </div>
        </Panel>
      ) : null}

      {bot.data?.tarot ? (
        <Panel className="mt-3 animate-rise">
          <PanelHeader
            title="/draw interpretation"
            hint={
              bot.data.tarot.interpretation === "ai"
                ? "Drawn cards are interpreted by the configured AI model, position by position."
                : "No AI provider is configured, so cards are read with the built-in meanings table."
            }
            action={<Sparkles className="size-4 text-fg-dim" />}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <Chip tone={bot.data.tarot.interpretation === "ai" ? "ok" : "warn"}>
              {bot.data.tarot.interpretation === "ai" ? "AI" : "built-in meanings"}
            </Chip>
            {bot.data.tarot.interpretation === "ai" ? (
              <Chip tone="neutral">{bot.data.tarot.provider === "gemini" ? "Gemini" : "OpenAI-compatible"}</Chip>
            ) : null}
            {bot.data.tarot.model ? <Chip tone="neutral">{bot.data.tarot.model}</Chip> : null}
            <Chip tone={bot.data.tarot.language === "th" ? "ok" : "neutral"}>
              {bot.data.tarot.language === "th" ? "ไทย (Thai)" : "English"}
            </Chip>
            <Chip tone="neutral">5 spreads</Chip>
            <Chip tone="neutral">78 cards</Chip>
            <Chip tone="neutral">
              reversals {bot.data.tarot.reversedEnabled ? "on " + Math.round(bot.data.tarot.reversedRate * 100) + "%" : "off"}
            </Chip>
          </div>
          <p className="mt-3 text-[11.5px] leading-relaxed text-fg-muted">
            Card names, spread positions and the interpretation all follow this language; Thai is the default.
            Switch it with <span className="font-mono text-fg-soft">OURTAROT_LANGUAGE=en</span> or
            <span className="font-mono text-fg-soft"> settings.tarot.language</span>. The same provider settings as
            /summarize are used, so the thinking budget and answer tokens apply here too. If the model fails or
            answers in the wrong language, the built-in Thai meanings are posted instead and the footer says why.
          </p>
        </Panel>
      ) : null}

      <Panel className="mt-3 animate-rise">
        <PanelHeader title="Slash commands" hint="Registered globally (or instantly to your dev guild when configured)." action={<Command className="size-4 text-fg-dim" />} />
        <div className="mt-4 grid gap-2 md:grid-cols-2">
          {(bot.data?.commands ?? []).map((command) => (
            <div key={command.name} className="flex items-start gap-2.5 rounded-[0.7rem] border border-line bg-white/[0.02] px-3 py-2.5">
              <Terminal className="mt-0.5 size-3.5 shrink-0 text-crab-400" />
              <div>
                <p className="font-mono text-[12.5px] text-fg">/{command.name}</p>
                <p className="text-[11.5px] text-fg-dim">{command.description}</p>
              </div>
            </div>
          ))}
          {(bot.data?.commands ?? []).length === 0 ? <EmptyState title="No commands registered" hint="Add a bot token to publish slash commands." /> : null}
        </div>
      </Panel>

      <Panel className="mt-3 animate-rise">
        <PanelHeader title="Architecture" hint="How the pieces fit together." />
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {[
            { icon: Server, title: "Express API", body: "REST endpoints under /api, cookie sessions, Zod validation on every input." },
            { icon: Activity, title: "Discord gateway", body: "discord.js client handles joins, messages, slash commands and moderation." },
            { icon: Wifi, title: "React panel", body: "Vite + React 19 build served from the same box; proxied to the API in dev." },
          ].map((item) => (
            <div key={item.title} className="rounded-[0.8rem] border border-line bg-white/[0.02] p-3.5">
              <item.icon className="size-4 text-sea-400" />
              <p className="mt-2 font-display text-[12.5px] font-semibold text-fg">{item.title}</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-fg-muted">{item.body}</p>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
