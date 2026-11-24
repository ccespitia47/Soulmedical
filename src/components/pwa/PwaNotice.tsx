import type { ReactNode } from "react";

type PwaNoticeProps = {
  kind: "ok" | "err" | "info";
  children: ReactNode;
};

const STYLES: Record<PwaNoticeProps["kind"], string> = {
  ok: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  err: "border-red-200 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-200",
  info: "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
};

export default function PwaNotice({ kind, children }: PwaNoticeProps) {
  return (
    <div className={`mb-3 rounded-md border px-3 py-2 text-[12.5px] leading-relaxed ${STYLES[kind]}`}>
      {children}
    </div>
  );
}
