import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { GuildSummary, SessionResponse } from "@shared/types";
import { api, ApiRequestError } from "../lib/api";

interface AppContextValue {
  session: SessionResponse | null;
  sessionLoading: boolean;
  guilds: GuildSummary[];
  guildsLoading: boolean;
  activeGuild: GuildSummary | null;
  activeGuildId: string | null;
  setActiveGuildId: (id: string) => void;
  reloadSession: () => void;
  reloadGuilds: () => void;
  route: string;
  navigate: (path: string) => void;
  toast: (message: string, tone?: ToastTone) => void;
  toasts: Toast[];
}

type ToastTone = "ok" | "error" | "info";
interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
}

const AppContext = createContext<AppContextValue | null>(null);

function parseRoute(): { path: string; query: URLSearchParams } {
  const raw = typeof window === "undefined" ? "" : window.location.hash.replace(/^#/, "");
  const [pathPart, queryPart] = raw.split("?");
  return { path: pathPart || "/", query: new URLSearchParams(queryPart ?? "") };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionResponse | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [guilds, setGuilds] = useState<GuildSummary[]>([]);
  const [guildsLoading, setGuildsLoading] = useState(false);
  const [activeGuildId, setActiveGuildIdState] = useState<string | null>(null);
  const [route, setRoute] = useState(() => parseRoute().path);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [sessionTick, setSessionTick] = useState(0);
  const [guildTick, setGuildTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setSessionLoading(true);
    api
      .session()
      .then((value) => {
        if (!cancelled) setSession(value);
      })
      .catch(() => {
        if (!cancelled) setSession(null);
      })
      .finally(() => {
        if (!cancelled) setSessionLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sessionTick]);

  useEffect(() => {
    if (!session || !session.user) {
      setGuilds([]);
      setActiveGuildIdState(null);
      setGuildsLoading(false);
      return;
    }
    let cancelled = false;
    setGuildsLoading(true);
    api
      .guilds()
      .then((value) => {
        if (cancelled) return;
        setGuilds(value);
        setActiveGuildIdState((current) => {
          if (current && value.some((guild) => guild.id === current)) return current;
          return value.find((guild) => !guild.readOnly)?.id ?? value[0]?.id ?? null;
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setGuilds([]);
        if (error instanceof ApiRequestError && error.status === 401) {
          // A signed-in session was rejected (expired): drop back to the sign-in screen.
          // Anonymous visitors legitimately get 401 here and must stay anonymous.
          setSession((previous) => (previous && previous.user ? null : previous));
        }
      })
      .finally(() => {
        if (!cancelled) setGuildsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [session, guildTick]);

  useEffect(() => {
    const handle = () => setRoute(parseRoute().path);
    window.addEventListener("hashchange", handle);
    return () => window.removeEventListener("hashchange", handle);
  }, []);

  const navigate = useCallback((path: string) => {
    if (!path.startsWith("#")) {
      window.location.hash = path;
    } else {
      window.location.hash = path.slice(1);
    }
  }, []);

  const toast = useCallback((message: string, tone: ToastTone = "info") => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current, { id, message, tone }]);
    setTimeout(() => {
      setToasts((current) => current.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      session,
      sessionLoading,
      guilds,
      guildsLoading,
      activeGuild: guilds.find((guild) => guild.id === activeGuildId) ?? null,
      activeGuildId,
      setActiveGuildId: setActiveGuildIdState,
      reloadSession: () => setSessionTick((tick) => tick + 1),
      reloadGuilds: () => setGuildTick((tick) => tick + 1),
      route,
      navigate,
      toast,
      toasts,
    }),
    [session, sessionLoading, guilds, guildsLoading, activeGuildId, route, navigate, toast, toasts],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used inside <AppProvider>");
  return context;
}
