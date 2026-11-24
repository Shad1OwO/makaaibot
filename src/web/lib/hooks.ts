import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiRequestError } from "./api";

export interface AsyncState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

/** Minimal data hook - fetch once whenever the key changes, expose a reload. */
export function useAsync<T>(factory: () => Promise<T>, deps: unknown[]): AsyncState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const factoryRef = useRef(factory);
  factoryRef.current = factory;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    factoryRef
      .current()
      .then((value) => {
        if (cancelled) return;
        setData(value);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof ApiRequestError ? cause.message : cause instanceof Error ? cause.message : "Request failed");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((value) => value + 1), []);
  return { data, loading, error, reload };
}

export function useDebounced<T>(value: T, delay = 320): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const handle = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(handle);
  }, [value, delay]);
  return debounced;
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => (typeof window === "undefined" ? false : window.matchMedia(query).matches));
  useEffect(() => {
    const list = window.matchMedia(query);
    const handler = (event: MediaQueryListEvent) => setMatches(event.matches);
    list.addEventListener("change", handler);
    setMatches(list.matches);
    return () => list.removeEventListener("change", handler);
  }, [query]);
  return matches;
}

export function useInterval(callback: () => void, delayMs: number | null): void {
  const ref = useRef(callback);
  ref.current = callback;
  useEffect(() => {
    if (delayMs === null) return;
    const handle = setInterval(() => ref.current(), delayMs);
    return () => clearInterval(handle);
  }, [delayMs]);
}

export function useHashRoute(): [string, (path: string) => void] {
  const [hash, setHash] = useState(() => (typeof window === "undefined" ? "/" : window.location.hash.replace(/^#/, "") || "/"));
  useEffect(() => {
    const handle = () => setHash(window.location.hash.replace(/^#/, "") || "/");
    window.addEventListener("hashchange", handle);
    return () => window.removeEventListener("hashchange", handle);
  }, []);
  const navigate = useCallback((path: string) => {
    window.location.hash = path;
  }, []);
  const route = useMemo(() => hash, [hash]);
  return [route, navigate];
}
