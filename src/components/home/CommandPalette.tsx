import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { FolderItem } from "../../types/folder.types";
import Icon from "../common/Icon";
import EntityIcon from "../common/EntityIcon";

type Project = { id: string; name: string; icon: string; color: string };

export type PaletteHit =
  | { kind: "form"; id: string; folderId: string; name: string; meta: string; color: string }
  | { kind: "folder"; id: string; name: string; meta: string; color: string; icon: string }
  | { kind: "project"; id: string; name: string; meta: string; color: string; icon: string };

type Props = {
  projects: Project[];
  folders: FolderItem[];
  /** true mientras se cargan las carpetas de los demás proyectos. */
  loadingAll: boolean;
  onPick: (hit: PaletteHit) => void;
  onClose: () => void;
};

const LIMIT = { form: 12, folder: 6, project: 6 } as const;
const GROUP_LABEL = { form: "Formularios", folder: "Carpetas", project: "Proyectos" } as const;

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Busca proyectos, carpetas y formularios (sin distinguir tildes ni mayúsculas). */
function search(q: string, projects: Project[], folders: FolderItem[]): PaletteHit[] {
  const needle = norm(q.trim());
  if (!needle) return [];
  const pName = new Map(projects.map((p) => [p.id, p.name]));
  const forms: PaletteHit[] = [];
  const dirs: PaletteHit[] = [];
  for (const f of folders) {
    const where = [pName.get(f.projectId), f.name].filter(Boolean).join(" · ");
    if (norm(f.name).includes(needle) && dirs.length < LIMIT.folder)
      dirs.push({ kind: "folder", id: f.id, name: f.name, meta: pName.get(f.projectId) ?? "", color: f.color, icon: f.icon });
    for (const form of f.forms) {
      if (forms.length >= LIMIT.form) break;
      if (norm(form.name).includes(needle))
        forms.push({ kind: "form", id: form.id, folderId: f.id, name: form.name, meta: where, color: f.color });
    }
  }
  const projs: PaletteHit[] = projects
    .filter((p) => norm(p.name).includes(needle))
    .slice(0, LIMIT.project)
    .map((p) => ({ kind: "project", id: p.id, name: p.name, meta: "Proyecto", color: p.color, icon: p.icon }));
  return [...forms, ...dirs, ...projs];
}

/** Paleta "Buscar o saltar a…" (⌘K / Ctrl+K) del panel de administración. */
export default function CommandPalette({ projects, folders, loadingAll, onPick, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const hits = useMemo(() => search(query, projects, folders), [query, projects, folders]);

  useEffect(() => {
    inputRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!hits.length) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + step + hits.length) % hits.length);
    } else if (e.key === "Enter" && hits[active]) {
      e.preventDefault();
      onPick(hits[active]);
    }
  };

  let lastKind: PaletteHit["kind"] | null = null;

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex items-start justify-center bg-black/45 px-4 pt-[12vh] backdrop-blur-[3px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Buscar o saltar a"
        onKeyDown={onKeyDown}
        className="animate-modal-in flex max-h-[70vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border shadow-[0_30px_80px_-20px_rgba(0,0,0,0.55)]"
        style={{ background: "var(--theme-bg-elev)", borderColor: "var(--theme-border)", color: "var(--theme-text)" }}
      >
        <div className="flex items-center gap-3 border-b px-4" style={{ borderColor: "var(--theme-border)" }}>
          <span style={{ color: "#00c2a8" }}>
            <Icon name="search" size={18} />
          </span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            placeholder="Busca formularios, carpetas o proyectos…"
            aria-label="Buscar"
            role="combobox"
            aria-expanded={hits.length > 0}
            aria-controls="palette-results"
            aria-activedescendant={hits[active] ? `palette-hit-${active}` : undefined}
            className="h-14 flex-1 border-none bg-transparent font-[inherit] text-[15px] outline-none"
            style={{ color: "var(--theme-text-strong)", background: "transparent" }}
          />
          <kbd
            className="rounded-md px-1.5 py-0.5 font-mono text-[10.5px] font-semibold"
            style={{ background: "var(--theme-kbd-bg)", color: "var(--theme-kbd-text)" }}
          >
            Esc
          </kbd>
        </div>

        <div id="palette-results" ref={listRef} role="listbox" className="min-h-0 flex-1 overflow-y-auto p-2">
          {!query.trim() ? (
            <p className="m-0 px-3 py-8 text-center text-[13px]" style={{ color: "var(--theme-text-muted)" }}>
              Escribe para buscar en todos los proyectos.
            </p>
          ) : hits.length === 0 ? (
            <p className="m-0 px-3 py-8 text-center text-[13px]" style={{ color: "var(--theme-text-muted)" }}>
              {loadingAll ? "Buscando en todos los proyectos…" : <>Sin resultados para “{query.trim()}”</>}
            </p>
          ) : (
            hits.map((h, i) => {
              const header = h.kind !== lastKind ? GROUP_LABEL[h.kind] : null;
              lastKind = h.kind;
              const isActive = i === active;
              return (
                <div key={`${h.kind}-${h.id}`}>
                  {header && (
                    <div
                      className="px-3 pb-1 pt-2.5 text-[10px] font-bold uppercase tracking-[0.12em]"
                      style={{ color: "var(--theme-label)" }}
                    >
                      {header}
                    </div>
                  )}
                  <button
                    type="button"
                    id={`palette-hit-${i}`}
                    data-idx={i}
                    role="option"
                    aria-selected={isActive}
                    onMouseMove={() => setActive(i)}
                    onClick={() => onPick(h)}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-xl border-none px-3 py-2.5 text-left font-[inherit] transition-colors"
                    style={{ background: isActive ? "rgba(0,194,168,0.13)" : "transparent" }}
                  >
                    <span
                      aria-hidden
                      className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg"
                      style={{ background: `${h.color}22`, color: h.color }}
                    >
                      {h.kind === "form" ? <Icon name="clipboard" size={16} /> : <EntityIcon icon={h.icon} size={16} />}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[13.5px] font-semibold" style={{ color: "var(--theme-text-strong)" }}>
                        {h.name}
                      </span>
                      {h.meta && (
                        <span className="truncate text-[11.5px]" style={{ color: "var(--theme-text-muted)" }}>
                          {h.meta}
                        </span>
                      )}
                    </span>
                    <span aria-hidden style={{ color: isActive ? "#00c2a8" : "transparent" }}>
                      <Icon name="chevronRight" size={15} />
                    </span>
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div
          className="flex items-center gap-4 border-t px-4 py-2 text-[11px]"
          style={{ borderColor: "var(--theme-border)", color: "var(--theme-text-muted)" }}
        >
          <span>↑↓ moverse</span>
          <span>↵ abrir</span>
          {loadingAll && <span className="ml-auto">Cargando proyectos…</span>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
