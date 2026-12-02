import { useCallback, useRef, useState } from "react";
import Icon from "../common/Icon";
import ProjectMenu from "./ProjectMenu";

type Project = { id: string; name: string };

type Props = {
  projects: Project[];
  selectedId: string | null;
  onChange: (id: string) => void;
};

const MENU_W = 300;
const MENU_MAX_H = 420;

/**
 * Indicador del proyecto activo en el encabezado de "Formularios".
 * Muestra el nombre del proyecto en una píldora destacada; si el usuario
 * tiene más de un proyecto, la píldora abre `ProjectMenu` para cambiarlo.
 */
export default function ProjectSwitcher({ projects, selectedId, onChange }: Props) {
  const [anchor, setAnchor] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const current = projects.find((p) => p.id === selectedId);
  const switchable = projects.length > 1;
  const open = anchor !== null;

  const close = useCallback((refocus: boolean) => {
    setAnchor(null);
    if (refocus) btnRef.current?.focus();
  }, []);

  if (!current) return null;

  // Siempre hacia abajo, centrado bajo la píldora y dentro de la pantalla.
  const toggle = () => {
    if (open) return close(false);
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.min(MENU_W, window.innerWidth - 24);
    const left = Math.min(Math.max(12, r.left + r.width / 2 - width / 2), window.innerWidth - width - 12);
    const top = r.bottom + 8;
    setAnchor({ top, left, width, maxHeight: Math.min(MENU_MAX_H, window.innerHeight - top - 16) });
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        disabled={!switchable}
        onClick={toggle}
        aria-haspopup={switchable ? "listbox" : undefined}
        aria-expanded={switchable ? open : undefined}
        aria-label={`Proyecto: ${current.name}${switchable ? ". Cambiar de proyecto" : ""}`}
        className={`group flex max-w-[190px] items-center gap-2.5 rounded-full border bg-gradient-to-r from-[#00c2a8]/10 via-[#0891b2]/[0.07] to-[#0891b2]/10 py-1 pl-1 pr-3 text-left font-[inherit] shadow-[0_6px_18px_-10px_rgba(8,145,178,0.55)] outline-none transition sm:max-w-[320px] disabled:cursor-default enabled:cursor-pointer enabled:hover:border-[#00c2a8]/50 enabled:hover:shadow-[0_8px_22px_-10px_rgba(8,145,178,0.7)] focus-visible:ring-[3px] focus-visible:ring-[#00c2a8]/20 ${
          open ? "border-[#00c2a8] ring-[3px] ring-[#00c2a8]/20" : "border-[#00c2a8]/25"
        }`}
      >
        <span
          aria-hidden
          className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#00c2a8] to-[#0891b2] text-white shadow-[0_4px_10px_-3px_rgba(0,194,168,0.6)]"
        >
          <Icon name="building" size={15} />
        </span>

        <span className="flex min-w-0 flex-col leading-none">
          <span className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-[#0891b2]/80">
            Proyecto
          </span>
          <span className="mt-[3px] truncate text-[13.5px] font-extrabold tracking-tight text-[#0f172a]">
            {current.name}
          </span>
        </span>

        {switchable && (
          <span
            aria-hidden
            className="ml-0.5 flex-shrink-0 text-[#0891b2] transition-transform duration-200"
            style={{ transform: open ? "rotate(180deg)" : "none" }}
          >
            <Icon name="caretDown" size={15} />
          </span>
        )}
      </button>

      {anchor && (
        <ProjectMenu
          projects={projects}
          currentId={current.id}
          anchor={anchor}
          triggerRef={btnRef}
          onClose={close}
          onPick={(id) => {
            close(true);
            if (id !== current.id) onChange(id);
          }}
        />
      )}
    </>
  );
}
