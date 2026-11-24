import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { useApp } from "../state/app";

export function Toasts() {
  const { toasts } = useApp();
  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-50 flex w-[330px] flex-col gap-2">
      {toasts.map((toast) => {
        const Icon = toast.tone === "ok" ? CheckCircle2 : toast.tone === "error" ? AlertTriangle : Info;
        return (
          <div
            key={toast.id}
            className={
              "animate-pop pointer-events-auto flex items-start gap-2.5 rounded-[0.85rem] border px-3.5 py-3 text-[13px] shadow-2xl backdrop-blur-md " +
              (toast.tone === "ok"
                ? "border-[#1d5142] bg-[#0f2a24]/95 text-[#b6f3e0]"
                : toast.tone === "error"
                  ? "border-[#5b232b] bg-[#2a1216]/95 text-[#ffc0bb]"
                  : "border-line-strong bg-ink-800/95 text-fg-soft")
            }
          >
            <Icon className="mt-0.5 size-4 shrink-0" />
            <span className="leading-snug">{toast.message}</span>
          </div>
        );
      })}
    </div>
  );
}
