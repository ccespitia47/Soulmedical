import type { ReactNode } from "react";
import { createPortal } from "react-dom";

type PwaModalShellProps = {
  icon: string;
  title: string;
  subtitle: string;
  onClose: () => void;
  children: ReactNode;
};

/** Marco común de los modales de PWA (mismo estilo que "Mi doble factor"). */
export default function PwaModalShell({ icon, title, subtitle, onClose, children }: PwaModalShellProps) {
  return createPortal(
    <div
      className="fixed inset-0 z-[400] flex items-center justify-center bg-black/55 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[440px] rounded-2xl bg-white px-6 pb-6 pt-5 shadow-[0_24px_60px_rgba(0,40,80,0.3)] dark:bg-slate-900 sm:px-7 sm:pb-7 sm:pt-6">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#00c2a8] to-[#0891b2] text-lg text-white">
              {icon}
            </div>
            <div>
              <div className="text-base font-bold text-slate-900 dark:text-slate-100">{title}</div>
              <div className="text-[11.5px] text-slate-500 dark:text-slate-400">{subtitle}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border-none bg-slate-100 text-base text-slate-500 dark:bg-slate-800 dark:text-slate-300"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
