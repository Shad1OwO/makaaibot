import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useId } from "react";
import { classNames } from "../lib/format";

/* ------------------------------------------------------------------ frame */

export function Panel({
  children,
  className,
  padded = true,
  hover = false,
}: {
  children: ReactNode;
  className?: string;
  padded?: boolean;
  hover?: boolean;
}) {
  return (
    <section
      className={classNames(
        "relative rounded-[1.15rem] border border-line bg-ink-900/70 backdrop-blur-[2px]",
        "sheen hairline overflow-hidden",
        hover && "transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5",
        padded && "p-5",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function PanelHeader({
  title,
  hint,
  action,
  className,
}: {
  title: ReactNode;
  hint?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <header className={classNames("flex items-start justify-between gap-4", className)}>
      <div className="min-w-0">
        <h2 className="font-display text-[15px] font-semibold tracking-tight text-fg">{title}</h2>
        {hint ? <p className="mt-1 max-w-[46ch] text-[12.5px] leading-relaxed text-fg-muted">{hint}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}

/* ----------------------------------------------------------------- button */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "subtle";
type ButtonSize = "sm" | "md";

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}) {
  const variants: Record<ButtonVariant, string> = {
    primary:
      "bg-crab-500 text-[#1a0906] hover:bg-crab-400 active:translate-y-px font-semibold shadow-[0_10px_30px_-14px_rgba(255,107,87,0.8)]",
    secondary:
      "bg-ink-800 text-fg-soft hover:bg-ink-750 hover:text-fg border border-line-strong active:translate-y-px",
    ghost: "text-fg-muted hover:text-fg hover:bg-white/[0.05]",
    danger:
      "bg-[#2a1215] text-[#ffb0ac] border border-[#511f26] hover:bg-[#351519] hover:border-[#6b2831] active:translate-y-px",
    subtle: "bg-white/[0.04] text-fg-soft hover:bg-white/[0.08]",
  };
  return (
    <button
      className={classNames(
        "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[0.7rem] transition-all duration-200",
        size === "sm" ? "h-8 px-3 text-[12.5px]" : "h-10 px-4 text-[13.5px]",
        "disabled:cursor-not-allowed disabled:opacity-50",
        variants[variant],
        className,
      )}
      disabled={rest.disabled || loading}
      {...rest}
    >
      {loading ? <Spinner className="size-3.5" /> : null}
      {children}
    </button>
  );
}

export function Spinner({ className }: { className?: string }): ReactNode {
  return (
    <svg viewBox="0 0 24 24" className={classNames("animate-[spin-slow_0.9s_linear_infinite]", className)} aria-hidden>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/* -------------------------------------------------------------- form bits */

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: (id: string) => ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={classNames("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[12px] font-medium uppercase tracking-[0.09em] text-fg-dim">
        {label}
      </label>
      {children(id)}
      {hint ? <p className="text-[12px] leading-relaxed text-fg-dim">{hint}</p> : null}
    </div>
  );
}

export const inputClass =
  "h-10 w-full rounded-[0.7rem] border border-line-strong bg-ink-850 px-3 text-[13.5px] text-fg placeholder:text-fg-dim transition-colors focus:border-crab-500/60 focus:bg-ink-800 focus:outline-none";

export const textareaClass =
  "min-h-[110px] w-full resize-y rounded-[0.7rem] border border-line-strong bg-ink-850 px-3 py-2.5 text-[13.5px] leading-relaxed text-fg placeholder:text-fg-dim transition-colors focus:border-crab-500/60 focus:bg-ink-800 focus:outline-none";

export const selectClass =
  "h-10 w-full appearance-none rounded-[0.7rem] border border-line-strong bg-ink-850 px-3 pr-9 text-[13.5px] text-fg transition-colors focus:border-crab-500/60 focus:outline-none bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 12 12%22%3E%3Cpath d=%22M2 4.5 L6 8.5 L10 4.5%22 stroke=%22%237f8699%22 stroke-width=%221.6%22 fill=%22none%22/%3E%3C/svg%3E')] bg-[right_0.75rem_center] bg-no-repeat";

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: ReactNode;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-[0.8rem] border border-line bg-ink-850/70 px-3.5 py-3">
      <span className="text-[13px] text-fg-soft">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={classNames(
          "relative h-[26px] w-[46px] shrink-0 rounded-full border transition-all duration-300",
          checked ? "border-crab-500/60 bg-crab-500/90" : "border-line-strong bg-ink-750",
          disabled && "cursor-not-allowed opacity-50",
        )}
      >
        <span
          className={classNames(
            "absolute top-[3px] size-[18px] rounded-full bg-white transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
            checked ? "left-[24px]" : "left-[3px]",
          )}
        />
      </button>
    </div>
  );
}

export function Chip({
  tone = "neutral",
  children,
  className,
}: {
  tone?: "neutral" | "danger" | "warn" | "ok" | "info" | "accent";
  children: ReactNode;
  className?: string;
}) {
  const tones = {
    neutral: "border-line-strong bg-white/[0.045] text-fg-muted",
    danger: "border-[#5b232b] bg-[#2a1216] text-[#ff9f9a]",
    warn: "border-[#5c4519] bg-[#2b2110] text-[#ffcd85]",
    ok: "border-[#1d5142] bg-[#0f2a24] text-[#77e3bf]",
    info: "border-[#203a5c] bg-[#101d2e] text-[#8ec4ff]",
    accent: "border-[#4a3050] bg-[#241528] text-[#d8b4ff]",
  } as const;
  return (
    <span
      className={classNames(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-[3px] text-[11.5px] font-medium tracking-[0.01em]",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[1rem] border border-dashed border-line-strong bg-ink-900/40 px-6 py-12 text-center">
      <p className="font-display text-[14px] font-semibold text-fg-soft">{title}</p>
      {hint ? <p className="max-w-[44ch] text-[12.5px] leading-relaxed text-fg-muted">{hint}</p> : null}
      {action}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={classNames("animate-pulse rounded-[0.7rem] bg-white/[0.05]", className)} />;
}

/* ------------------------------------------------------------------ misc */

export function Avatar({
  name,
  src,
  size = 36,
  hue,
  className,
}: {
  name: string;
  src?: string | null;
  size?: number;
  hue?: number;
  className?: string;
}) {
  const background = hue === undefined ? "linear-gradient(150deg,#3a4152,#242a36)" : "linear-gradient(150deg, hsl(" + hue + " 60% 42%), hsl(" + ((hue + 26) % 360) + " 55% 30%))";
  return (
    <span
      className={classNames("relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/10 text-[11px] font-semibold text-white/90", className)}
      style={{ width: size, height: size, background }}
    >
      {src ? <img src={src} alt={name} className="size-full object-cover" loading="lazy" /> : initials(name)}
    </span>
  );
}

import { initials } from "../lib/format";

export function ProgressBar({ value, tone = "crab" }: { value: number; tone?: "crab" | "sea" | "sky" | "sun" }) {
  const tones = { crab: "bg-crab-500", sea: "bg-sea-400", sky: "bg-sky-400", sun: "bg-sun-400" } as const;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
      <div
        className={classNames("h-full rounded-full transition-[width] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]", tones[tone])}
        style={{ width: Math.max(2, Math.min(100, value)) + "%" }}
      />
    </div>
  );
}
