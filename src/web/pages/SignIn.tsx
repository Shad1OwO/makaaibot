import { useCallback, useState } from "react";
import { ArrowRight, Compass, KeyRound, ShieldCheck, Sparkles, Terminal } from "lucide-react";
import { api } from "../lib/api";
import { useApp } from "../state/app";
import { Button, Field, Panel, inputClass } from "../components/ui";

const PREVIEW_ROWS = [
  { label: "ban", who: "scam_advert", note: "DM advertising", time: "2m ago", color: "#ff9f9a" },
  { label: "timeout 1h", who: "pelagic", note: "Spamming #showcase", time: "18m ago", color: "#ffcd85" },
  { label: "warn", who: "brine_and_vinegar", note: "Snark in a help thread", time: "1h ago", color: "#8ec4ff" },
  { label: "join", who: "littoral", note: "Welcomed in #welcome", time: "3h ago", color: "#77e3bf" },
];

export function SignIn() {
  const { session, reloadSession, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");
  const sessionReady = session !== null;
  const demoMode = session?.demoMode ?? false;
  const oauth = session?.oauthConfigured ?? false;
  const authMode = session?.authMode ?? "demo";

  const startDemo = useCallback(async () => {
    setBusy(true);
    try {
      await api.demoLogin();
      reloadSession();
      toast("Signed in to the demo workspace", "ok");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Demo sign-in failed", "error");
    } finally {
      setBusy(false);
    }
  }, [reloadSession, toast]);

  const submitPassword = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      if (!password.trim()) return;
      setBusy(true);
      try {
        await api.passwordLogin(password);
        setPassword("");
        reloadSession();
        toast("Signed in", "ok");
      } catch (error) {
        toast(error instanceof Error ? error.message : "Sign-in failed", "error");
      } finally {
        setBusy(false);
      }
    },
    [password, reloadSession, toast],
  );

  const badge = !sessionReady
    ? "Connecting to the panel..."
    : authMode === "trust"
      ? "Local trust mode - no sign-in needed"
      : authMode === "password"
        ? "Password protected"
        : demoMode
          ? "Demo workspace ready"
          : oauth
            ? "Connected to Discord"
            : "Discord credentials not configured";

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[1240px] flex-col justify-center px-5 py-12">
      <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
        <div className="animate-rise">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-line-strong bg-white/[0.03] px-3 py-1.5 text-[11.5px] text-fg-muted">
            <span className="relative flex size-1.5">
              <span className="absolute inset-0 animate-ping rounded-full bg-sea-400/60" />
              <span className="relative size-1.5 rounded-full bg-sea-400" />
            </span>
            {badge}
          </div>
          <h1 className="font-display text-[42px] leading-[1.04] font-semibold tracking-[-0.03em] text-fg">
            Run your Discord
            <br />
            <span className="text-crab-400">without the tab hunt.</span>
          </h1>
          <p className="mt-4 max-w-[52ch] text-[14px] leading-relaxed text-fg-muted">
            CrabLouge keeps moderation cases, join flows, auto responders and server settings in one panel - and mirrors
            every action back into Discord.
          </p>

          {authMode === "password" ? (
            <form onSubmit={submitPassword} className="mt-7 w-full max-w-[360px] space-y-2.5">
              <Field label="Panel password">
                {(id) => (
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-dim" />
                    <input
                      id={id}
                      type="password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="The PANEL_PASSWORD from .env"
                      className={inputClass + " pl-9"}
                      autoComplete="current-password"
                      autoFocus
                    />
                  </div>
                )}
              </Field>
              <Button type="submit" variant="primary" size="md" className="h-11 w-full text-[14px]" loading={busy}>
                Unlock the panel <ArrowRight className="size-4" />
              </Button>
              <p className="text-[11.5px] leading-relaxed text-fg-dim">
                Password mode grants access to every server the bot is in. Set AUTH_MODE=discord to require Discord sign-in instead.
              </p>
            </form>
          ) : null}

          <div className={authMode === "password" ? "mt-4" : "mt-7"}>
            <div className="flex flex-wrap items-center gap-2.5">
              {authMode !== "password" && oauth ? (
                <a href="/auth/discord">
                  <Button variant="primary" size="md" className="h-11 px-5 text-[14px]">
                    Continue with Discord <ArrowRight className="size-4" />
                  </Button>
                </a>
              ) : null}
              {authMode !== "password" && authMode !== "trust" && sessionReady && demoMode ? (
                <Button
                  variant={oauth ? "secondary" : "primary"}
                  size="md"
                  className="h-11 px-5 text-[14px]"
                  loading={busy}
                  onClick={startDemo}
                >
                  {oauth ? "Explore the demo workspace" : "Enter demo workspace"}
                  <ArrowRight className="size-4" />
                </Button>
              ) : null}
              {authMode === "discord" && oauth ? (
                <span className="text-[11.5px] text-fg-dim">
                  Sign-in proves which servers you are allowed to manage.
                </span>
              ) : null}
            </div>
          </div>

          <div className="mt-8 grid max-w-[560px] grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              { icon: ShieldCheck, title: "Moderation", body: "Warn, timeout, kick, ban - every case logged." },
              { icon: Sparkles, title: "Automations", body: "Welcome flows, autoroles, auto responders." },
              { icon: Compass, title: "Audit trail", body: "Every change with who, what and when." },
            ].map((item) => (
              <div key={item.title} className="rounded-[0.9rem] border border-line bg-white/[0.02] p-3.5">
                <item.icon className="size-4 text-crab-400" />
                <p className="mt-2 font-display text-[12.5px] font-semibold text-fg">{item.title}</p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-fg-muted">{item.body}</p>
              </div>
            ))}
          </div>
        </div>

        <Panel className="animate-rise" padded={false}>
          <PreviewCard />
        </Panel>
      </div>
    </div>
  );
}

function PreviewCard() {
  return (
    <div className="grain relative overflow-hidden rounded-[1.15rem]">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="size-2 rounded-full bg-crab-500" />
          <span className="size-2 rounded-full bg-sun-400/70" />
          <span className="size-2 rounded-full bg-sea-400/70" />
        </div>
        <span className="font-mono text-[10.5px] text-fg-dim">crablouge / live panel</span>
      </div>
      <div className="space-y-2.5 p-4">
        {PREVIEW_ROWS.map((row) => (
          <div key={row.label + row.who} className="flex items-center gap-3 rounded-[0.7rem] border border-line bg-ink-850/60 px-3 py-2">
            <span className="font-mono text-[10.5px] uppercase tracking-wide" style={{ color: row.color }}>
              {row.label}
            </span>
            <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg-soft">{row.who}</span>
            <span className="hidden truncate text-[11.5px] text-fg-dim sm:block">{row.note}</span>
            <span className="shrink-0 text-[10.5px] text-fg-dim">{row.time}</span>
          </div>
        ))}
        <div className="mt-3 flex items-center gap-2 rounded-[0.7rem] border border-dashed border-line-strong px-3 py-2.5">
          <Terminal className="size-3.5 text-fg-dim" />
          <span className="font-mono text-[11.5px] text-fg-muted">/mod member timeout user:@pelagic duration:1h</span>
        </div>
      </div>
    </div>
  );
}
