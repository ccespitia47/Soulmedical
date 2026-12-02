import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "../common/Icon";

type Project = { id: string; name: string };

type Props = {
  projects: Project[];
  currentId: string;
  /** Posición del panel (calculada por el trigger al abrir). */
  anchor: { top: number; left: number; width: number; maxHeight: number };
  onPick: (id: string) => void;
  onClose: (refocus: boolean) => void;
  triggerRef: React.RefObject<HTMLElement | null>;
};

// Paleta de acentos para la inicial de cada proyecto (estable por nombre).
const HUES = ["#00c2a8", "#0891b2", "#6366f1", "#f59e0b", "#ec4899", "#10b981", "#8b5cf6", "#ef4444"];
const hueOf = (name: string) => {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return HUES[h % HUES.length];
};
const initials = (name: string) =>
  name
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

/** Panel con la lista de proyectos: buscador, inicial de color y check en el activo. */
export default function ProjectMenu({ projects, currentId, anchor, onPick, onClose, triggerRef }: Props) {
  const [query, setQuery] = useState("");
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const showSearch = projects.length > 6;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? projects.filter((p) => p.name.toLowerCase().includes(q)) : projects;
  }, [projects, query]);

  useEffect(() => {
    requestAnimationFrame(() => {
      if (showSearch) searchRef.current?.focus();
      else menuRef.current?.querySelector<HTMLElement>("[aria-selected=true]")?.focus();
    });
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !triggerRef.current?.contains(t)) onClose(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose(true);
    };
    const onResize = () => onClose(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [onClose, showSearch, triggerRef]);

  const moveFocus = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>("[role=option]") ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    const step = e.key === "ArrowDown" ? 1 : -1;
    items[i < 0 ? 0 : (i + step + items.length) % items.length]?.focus();
    e.preventDefault();
  };

  return createPortal(
    <div
      ref={menuRef}
      onKeyDown={moveFocus}
      className="animate-modal-in fixed z-[999] flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white font-sans shadow-[0_24px_60px_-18px_rgba(15,40,80,0.4)]"
      style={anchor}
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-gradient-to-r from-[#00c2a8]/[0.07] to-[#0891b2]/[0.07] px-4 py-2.5">
        <span className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#0891b2]">
          Seleccionar carpeta
        </span>
        <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-500 shadow-sm">
          {projects.length}
        </span>
      </div>

      {showSearch && (
        <div className="border-b border-slate-100 p-2.5">
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
              <Icon name="search" size={14} />
            </span>
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar proyecto..."
              aria-label="Buscar proyecto"
              className="box-border w-full rounded-lg border-[1.5px] border-slate-200 bg-slate-50 py-2 pl-8 pr-2.5 text-[13px] text-slate-900 outline-none transition focus:border-[#00c2a8] focus:bg-white focus:ring-2 focus:ring-[#00c2a8]/15"
            />
          </div>
        </div>
      )}

      <div role="listbox" aria-label="Proyectos" className="min-h-0 flex-1 overflow-y-auto p-1.5">
        {filtered.length === 0 ? (
          <div className="px-3 py-6 text-center text-[12.5px] text-slate-500">Sin resultados</div>
        ) : (
          filtered.map((p) => {
            const active = p.id === currentId;
            const hue = hueOf(p.name);
            return (
              <button
                key={p.id}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => onPick(p.id)}
                className={`group flex w-full cursor-pointer items-center gap-3 rounded-xl border-none px-2.5 py-2 text-left outline-none transition-colors ${
                  active
                    ? "bg-[#00c2a8]/10"
                    : "bg-transparent hover:bg-slate-100 focus-visible:bg-slate-100"
                }`}
              >
                <span
                  aria-hidden
                  className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-[11px] font-extrabold tracking-wide"
                  style={{ background: `${hue}1f`, color: hue }}
                >
                  {initials(p.name)}
                </span>
                <span
                  className={`min-w-0 flex-1 truncate text-[13.5px] ${
                    active ? "font-bold text-[#0f172a]" : "font-medium text-slate-700 group-hover:text-slate-900"
                  }`}
                >
                  {p.name}
                </span>
                {active && (
                  <span aria-hidden className="flex-shrink-0 text-[#00c2a8]">
                    <Icon name="check" size={16} />
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>,
    document.body,
  );
}
