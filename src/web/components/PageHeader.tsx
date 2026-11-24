import type { ReactNode } from "react";
import { Avatar, Chip } from "./ui";
import { compactNumber, hueFor } from "../lib/format";

export function PageHeader({
  guild,
  title,
  subtitle,
  eyebrow,
  actions,
  children,
}: {
  guild?: { name: string; iconUrl: string | null; memberCount: number; id: string } | null;
  title: string;
  subtitle?: string;
  eyebrow?: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="mb-5 animate-rise">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {guild ? <Avatar name={guild.name} src={guild.iconUrl} size={40} hue={hueFor(guild.id)} /> : null}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {eyebrow ? <span className="text-[11px] uppercase tracking-[0.13em] text-fg-dim">{eyebrow}</span> : null}
              {guild ? <Chip tone="neutral">{compactNumber(guild.memberCount)} members</Chip> : null}
            </div>
            <h1 className="font-display truncate text-[22px] font-semibold tracking-tight text-fg">{title}</h1>
            {subtitle ? <p className="mt-0.5 truncate text-[12.5px] text-fg-muted">{subtitle}</p> : null}
          </div>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children ? <div className="mt-4">{children}</div> : null}
    </header>
  );
}
