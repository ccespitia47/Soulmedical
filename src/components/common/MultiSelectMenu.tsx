import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";

type Props = {
  values: string[];
  onChange: (values: string[]) => void;
  options: string[];
  placeholder?: string;
  /** Buscador dentro de la lista. Por defecto, con más de 8 opciones. */
  searchable?: boolean;
  disabled?: boolean;
  /** Nombre accesible del control (la etiqueta visible del campo). */
  ariaLabel?: string;
  /** Marca el campo como inválido (obligatorio sin selección). */
  invalid?: boolean;
};

const MENU_MAX_H = 320;
const MENU_MIN_H = 180;

/**
 * Hermano de `SelectMenu` para selección múltiple: un campo con flecha que
 * abre la lista de opciones con casillas. Reemplaza al `<select multiple>`
 * nativo, que se dibuja como una caja gris y obliga a usar Ctrl+clic.
 */
export default function MultiSelectMenu({
  values,
  onChange,
  options,
  placeholder = "Selecciona una o varias opciones",
  searchable,
  disabled = false,
  ariaLabel,
  invalid = false,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pos, setPos] = useState({ left: 0, width: 0, top: 0, maxHeight: MENU_MAX_H });
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const listId = useId();

  const showSearch = searchable ?? options.length > 8;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.toLowerCase().includes(q)) : options;
  }, [options, query]);

  // Siempre se abre hacia abajo. Si queda poco espacio bajo el campo, primero
  // se desplaza la página para dejarlo visible y la lista se ajusta al alto
  // disponible (con scroll interno).
  const place = (scroll = false) => {
    const btn = btnRef.current;
    if (!btn) return;
    let r = btn.getBoundingClientRect();
    if (scroll && window.innerHeight - r.bottom < MENU_MIN_H + 12) {
      btn.scrollIntoView({ block: "center" });
      r = btn.getBoundingClientRect();
    }
    const below = window.innerHeight - r.bottom - 12;
    setPos({
      left: r.left,
      width: r.width,
      top: r.bottom + 6,
      maxHeight: Math.max(MENU_MIN_H, Math.min(MENU_MAX_H, below)),
    });
  };

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() =>
      (showSearch ? searchRef.current : menuRef.current?.querySelector<HTMLElement>("[role=option]"))?.focus(),
    );
    const close = (refocus: boolean) => {
      setOpen(false);
      if (refocus) btnRef.current?.focus();
    };
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!btnRef.current?.contains(t) && !menuRef.current?.contains(t)) close(false);
    };
    const onScroll = (e: Event) => {
      if (!menuRef.current?.contains(e.target as Node)) place();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(true);
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("scroll", onScroll, true);
    const onResize = () => place();
    window.addEventListener("resize", onResize);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, showSearch]);

  // Se conserva el orden de las opciones, no el orden en que se marcaron.
  const toggle = (opt: string) =>
    onChange(
      values.includes(opt)
        ? values.filter((v) => v !== opt)
        : options.filter((o) => o === opt || values.includes(o)),
    );

  // Flechas arriba/abajo entre opciones (Tab también funciona).
  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>("[role=option]") ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length];
    next?.focus();
    e.preventDefault();
  };

  const summary = values.length === 0 ? placeholder : values.join(", ");
  const accent = open ? "#00c2a8" : invalid ? "#ef4444" : "#e2e8f0";

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel ? `${ariaLabel}: ${values.length ? summary : "sin selección"}` : undefined}
        aria-invalid={invalid || undefined}
        onClick={() => {
          if (disabled) return;
          if (!open) {
            setQuery("");
            place(true);
          }
          setOpen(!open);
        }}
        className="flex w-full items-center gap-2 rounded-lg border-[1.5px] bg-white py-2.5 pl-3 pr-2.5 text-left text-[13px] font-medium shadow-sm outline-none transition hover:border-slate-300 focus-visible:ring-2 focus-visible:ring-[#00c2a8]/30 enabled:cursor-pointer disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400 disabled:shadow-none"
        style={{
          borderColor: accent,
          boxShadow: open ? "0 0 0 3px rgba(0,194,168,0.15)" : undefined,
        }}
      >
        <span
          className="min-w-0 flex-1 truncate"
          style={{ color: values.length ? "#111827" : "#64748b" }}
        >
          {summary}
        </span>
        {values.length > 1 && (
          <span className="flex-shrink-0 rounded-full bg-[#00c2a8]/10 px-2 py-0.5 text-[11px] font-bold text-[#0891b2]">
            {values.length}
          </span>
        )}
        <span
          aria-hidden
          className="flex-shrink-0 transition-transform duration-200 ease-out"
          style={{ color: open ? "#00c2a8" : "#94a3b8", transform: open ? "rotate(180deg)" : "none" }}
        >
          <Icon name="caretDown" size={16} />
        </span>
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            className="animate-modal-in fixed z-[999] flex flex-col rounded-xl border border-slate-200 bg-white font-sans shadow-[0_18px_44px_-12px_rgba(15,40,80,0.35)]"
            style={pos}
          >
            {showSearch && (
              <div className="border-b border-slate-100 p-2">
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown") {
                      menuRef.current?.querySelector<HTMLElement>("[role=option]")?.focus();
                      e.preventDefault();
                    }
                  }}
                  placeholder="Buscar..."
                  aria-label="Buscar opción"
                  className="w-full rounded-lg border-[1.5px] border-slate-200 bg-slate-50 px-2.5 py-2 text-[13px] text-gray-900 outline-none transition focus:border-[#00c2a8] focus:bg-white focus:ring-2 focus:ring-[#00c2a8]/15"
                />
              </div>
            )}
            <div
              id={listId}
              role="listbox"
              aria-multiselectable="true"
              aria-label={ariaLabel}
              onKeyDown={onListKey}
              className="min-h-0 flex-1 overflow-y-auto p-1.5"
            >
              {filtered.length === 0 ? (
                <div className="px-2.5 py-4 text-center text-[12.5px] text-slate-500">
                  {options.length === 0 ? "No hay opciones" : "Sin resultados"}
                </div>
              ) : (
                filtered.map((opt) => {
                  const checked = values.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      role="option"
                      aria-selected={checked}
                      onClick={() => toggle(opt)}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg border-none bg-transparent px-2.5 py-2 text-left text-[13px] outline-none transition-colors hover:bg-slate-100 focus-visible:bg-slate-100"
                      style={{ color: checked ? "#0891b2" : "#334155", fontWeight: checked ? 600 : 500 }}
                    >
                      <span
                        aria-hidden
                        className="flex h-[18px] w-[18px] flex-shrink-0 items-center justify-center rounded-[5px] transition-colors"
                        style={{
                          border: `2px solid ${checked ? "#00c2a8" : "#cbd5e1"}`,
                          background: checked ? "#00c2a8" : "#fff",
                        }}
                      >
                        {checked && (
                          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M5 12l5 5L20 7" />
                          </svg>
                        )}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{opt}</span>
                    </button>
                  );
                })
              )}
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-2.5 py-2">
              <button
                type="button"
                onClick={() => onChange([])}
                disabled={values.length === 0}
                className="cursor-pointer rounded-md border-none bg-transparent px-2 py-1 text-[12px] font-semibold text-slate-500 hover:text-slate-800 disabled:cursor-default disabled:opacity-40"
              >
                Limpiar
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  btnRef.current?.focus();
                }}
                className="cursor-pointer rounded-md border-none bg-[#00c2a8] px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-[#00ab94]"
              >
                Listo{values.length ? ` (${values.length})` : ""}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
