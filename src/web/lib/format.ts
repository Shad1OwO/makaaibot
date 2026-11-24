export function classNames(...values: (string | false | null | undefined)[]): string {
  return values.filter(Boolean).join(" ");
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return "--";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "--";
  const diff = Date.now() - then;
  const abs = Math.abs(diff);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  const future = diff < 0;
  const suffix = future ? "from now" : "ago";
  if (abs < minute) return future ? "in a moment" : "just now";
  if (abs < hour) return Math.round(abs / minute) + "m " + suffix;
  if (abs < day) return Math.round(abs / hour) + "h " + suffix;
  if (abs < day * 30) return Math.round(abs / day) + "d " + suffix;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function absoluteDate(iso: string | null | undefined): string {
  if (!iso) return "--";
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function compactNumber(value: number): string {
  if (value < 1000) return String(value);
  if (value < 1_000_000) {
    const thousands = value / 1000;
    return (thousands >= 100 ? Math.round(thousands) : Math.round(thousands * 10) / 10) + "k";
  }
  return (value / 1_000_000).toFixed(1) + "m";
}

export function fullNumber(value: number): string {
  return value.toLocaleString();
}

export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds) return "--";
  if (seconds % 86400 === 0) return seconds / 86400 + "d";
  if (seconds % 3600 === 0) return seconds / 3600 + "h";
  if (seconds % 60 === 0) return seconds / 60 + "m";
  return seconds + "s";
}

export function durationFromNow(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "expired";
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return minutes + "m left";
  const hours = Math.round(minutes / 60);
  if (hours < 48) return hours + "h left";
  return Math.round(hours / 24) + "d left";
}

export function initials(name: string): string {
  const clean = name.replace(/[^a-zA-Z0-9 ]/g, " ").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[1]![0]!).toUpperCase();
}

/** Deterministic pastel from a string, used for member avatars. */
export function hueFor(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) % 360;
  return hash;
}

export function dayLabel(date: string): string {
  return new Date(date + "T12:00:00Z").toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function plural(count: number, single: string, many?: string): string {
  return count === 1 ? single : many ?? single + "s";
}

export function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return value.slice(0, max - 1).trimEnd() + "...";
}
