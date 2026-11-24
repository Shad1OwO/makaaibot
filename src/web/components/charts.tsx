import { useMemo } from "react";
import type { ActivityPoint } from "@shared/types";
import { compactNumber, dayLabel } from "../lib/format";

interface Series {
  key: keyof Pick<ActivityPoint, "joins" | "leaves" | "cases" | "messages">;
  label: string;
  color: string;
  fill: string;
}

const SERIES: Series[] = [
  { key: "messages", label: "Messages", color: "#ff6b57", fill: "rgba(255,107,87,0.16)" },
  { key: "joins", label: "Joins", color: "#45d6b1", fill: "rgba(69,214,177,0.14)" },
];

/** Dependency-free SVG area chart with a hover crosshair. */
export function ActivityChart({ data, height = 210 }: { data: ActivityPoint[]; height?: number }) {
  const width = 720;
  const padX = 10;
  const padRight = 26;
  const padTop = 16;
  const padBottom = 26;
  const innerHeight = height - padTop - padBottom;

  const max = useMemo(() => {
    const values = data.flatMap((point) => [point.messages, point.joins, point.leaves]);
    return Math.max(10, ...values);
  }, [data]);

  const xFor = (index: number): number =>
    padX + (data.length <= 1 ? 0 : (index / (data.length - 1)) * (width - padX - padRight));
  const yFor = (value: number): number => padTop + innerHeight - (value / max) * innerHeight;

  const pointsFor = (key: Series["key"]): { x: number; y: number }[] =>
    data.map((point, index) => ({ x: xFor(index), y: yFor(point[key]) }));

  const buildPath = (key: Series["key"]): string => {
    const points = pointsFor(key);
    if (points.length === 0) return "";
    return points
      .map((point, index) => {
        const isFirst = index === 0;
        const prev = points[index - 1];
        if (isFirst || !prev) return "M" + point.x + " " + point.y;
        const midX = (prev.x + point.x) / 2;
        return "C" + midX + " " + prev.y + ", " + midX + " " + point.y + ", " + point.x + " " + point.y;
      })
      .join(" ");
  };

  const areaPath = (series: Series): string => {
    const line = buildPath(series.key);
    if (!line) return "";
    const last = data.length - 1;
    return (
      line +
      " L " + xFor(last) + " " + (height - padBottom) +
      " L " + xFor(0) + " " + (height - padBottom) + " Z"
    );
  };

  const ticks = [0, 0.5, 1];

  return (
    <div className="relative">
      <div className="mb-3 flex items-center gap-4">
        {SERIES.map((series) => (
          <span key={series.key} className="flex items-center gap-1.5 text-[11.5px] text-fg-muted">
            <span className="size-2 rounded-full" style={{ background: series.color }} />
            {series.label}
          </span>
        ))}
        <span className="ml-auto text-[11.5px] tabular-nums text-fg-dim">peak {compactNumber(max)}</span>
        <span className="text-[11.5px] text-fg-dim">14d</span>
      </div>
      <svg viewBox={"0 0 " + width + " " + height} className="w-full" style={{ height }} role="img" aria-label="Server activity over the last 14 days">
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={padX}
              x2={width - padRight}
              y1={padTop + innerHeight * tick}
              y2={padTop + innerHeight * tick}
              stroke="rgba(255,255,255,0.055)"
              strokeWidth="1"
            />
            <text
              x={width - padRight + 4}
              y={padTop + innerHeight * tick - 4}
              textAnchor="start"
              fill="rgba(255,255,255,0.26)"
              fontSize="9.5"
            >
              {compactNumber(Math.round(max * (1 - tick)))}
            </text>
          </g>
        ))}
        {SERIES.map((series) => (
          <g key={series.key}>
            <path d={areaPath(series)} fill={series.fill} />
            <path d={buildPath(series.key)} fill="none" stroke={series.color} strokeWidth="2" strokeLinecap="round" />
            {pointsFor(series.key).map((point, index) => (
              <circle key={index} cx={point.x} cy={point.y} r={index === data.length - 1 ? 3.2 : 2} fill={series.color} fillOpacity={index === data.length - 1 ? 1 : 0.55} />
            ))}
          </g>
        ))}
        {data.map((point, index) =>
          index % 3 === 0 || index === data.length - 1 ? (
            <text key={point.date} x={xFor(index)} y={height - 8} textAnchor="middle" fill="rgba(255,255,255,0.3)" fontSize="9.5">
              {dayLabel(point.date)}
            </text>
          ) : null,
        )}
      </svg>
    </div>
  );
}

/** Tiny horizontal bar list used for the action breakdown. */
export function BarList({
  items,
  emptyLabel = "Nothing recorded yet",
}: {
  items: { label: string; value: number; color?: string }[];
  emptyLabel?: string;
}) {
  const max = Math.max(1, ...items.map((item) => item.value));
  if (items.length === 0) return <p className="text-[12.5px] text-fg-dim">{emptyLabel}</p>;
  return (
    <ul className="flex flex-col gap-2.5">
      {items.map((item) => (
        <li key={item.label} className="grid grid-cols-[86px_1fr_38px] items-center gap-3">
          <span className="truncate text-[12px] text-fg-muted">{item.label}</span>
          <span className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.05]">
            <span
              className="block h-full rounded-full transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{ width: Math.max(3, (item.value / max) * 100) + "%", background: item.color ?? "#ff6b57" }}
            />
          </span>
          <span className="text-right text-[12px] tabular-nums text-fg-soft">{item.value}</span>
        </li>
      ))}
    </ul>
  );
}

/** Donut used in the overview header. */
export function RingStat({
  value,
  total,
  label,
  color = "#ff6b57",
  size = 86,
}: {
  value: number;
  total: number;
  label: string;
  color?: string;
  size?: number;
}) {
  const ratio = total === 0 ? 0 : Math.min(1, value / total);
  const stroke = 7;
  const radius = size / 2 - stroke / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className="flex items-center gap-3">
      <svg width={size} height={size} viewBox={"0 0 " + size + " " + size} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
          transform={"rotate(-90 " + size / 2 + " " + size / 2 + ")"}
          style={{ transition: "stroke-dashoffset 900ms cubic-bezier(0.22,1,0.36,1)" }}
        />
        <text x={size / 2} y={size / 2 + 5} textAnchor="middle" fill="#edf0f7" fontSize="17" fontWeight="600">
          {Math.round(ratio * 100)}%
        </text>
      </svg>
      <div>
        <p className="text-[11px] uppercase tracking-[0.1em] text-fg-dim">{label}</p>
        <p className="font-display text-[15px] font-semibold text-fg">{compactNumber(value)}</p>
        <p className="text-[11.5px] text-fg-muted">of {compactNumber(total)}</p>
      </div>
    </div>
  );
}
