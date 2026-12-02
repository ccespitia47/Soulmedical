import { useEffect, useRef, useState } from "react";
import { useTheme } from "../../context/ThemeContext";
import AppearanceSettings from "../common/AppearanceSettings";
import Icon from "../common/Icon";

type Props = {
  /** Mismo estilo que los demás botones del pie del sidebar. */
  className?: string;
};

/** Botón "Apariencia" de Vista App: abre el panel de Apariencia y Densidad. */
export default function AppearanceButton({ className }: Props) {
  const { T, theme } = useTheme();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={className}
      >
        <Icon name={theme === "light" ? "sun" : theme === "dark" ? "moon" : "moonStars"} size={14} />
        Apariencia
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Apariencia y densidad"
          className="animate-modal-in absolute bottom-[calc(100%+4px)] left-0 right-0 z-[100] rounded-[10px] border p-3.5 shadow-[0_10px_30px_rgba(0,0,0,0.35)]"
          style={{ background: T.bgElev, borderColor: T.border }}
        >
          <AppearanceSettings />
        </div>
      )}
    </div>
  );
}
