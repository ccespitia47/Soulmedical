import { useEffect, useRef, useState } from "react";
import type { ThemeTokens } from "../../context/ThemeContext";
import type { FolderItem } from "../../types/folder.types";
import { useFolderStore } from "../../store/useFolderStore";
import Icon from "../common/Icon";
import CommandPalette, { type PaletteHit } from "./CommandPalette";

type Project = { id: string; name: string; icon: string; color: string };

type Props = {
  T: ThemeTokens;
  projects: Project[];
  folders: FolderItem[];
  onPickForm: (folderId: string, formId: string) => void;
  onPickFolder: (folderId: string) => void;
  onPickProject: (projectId: string) => void;
};

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * Campo "Buscar o saltar a…" del sidebar. Abre la paleta de búsqueda con clic
 * o con ⌘K / Ctrl+K. Al abrirla por primera vez carga las carpetas de todos
 * los proyectos (el sidebar solo trae las del proyecto seleccionado).
 */
export default function SidebarSearch({ T, projects, folders, onPickForm, onPickFolder, onPickProject }: Props) {
  const loadAllFolders = useFolderStore((s) => s.loadAllFolders);
  const [open, setOpen] = useState(false);
  const [loadingAll, setLoadingAll] = useState(false);
  const loaded = useRef(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const openPalette = () => {
    setOpen(true);
    if (!loaded.current && projects.length > 0) {
      loaded.current = true;
      setLoadingAll(true);
      loadAllFolders(projects.map((p) => p.id)).finally(() => setLoadingAll(false));
    }
  };
  const openRef = useRef(openPalette);
  useEffect(() => {
    openRef.current = openPalette;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openRef.current();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const pick = (hit: PaletteHit) => {
    setOpen(false);
    if (hit.kind === "form") onPickForm(hit.folderId, hit.id);
    else if (hit.kind === "folder") onPickFolder(hit.id);
    else onPickProject(hit.id);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={openPalette}
        aria-haspopup="dialog"
        className="flex w-full cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-left font-[inherit] text-xs transition-colors hover:border-[#00c2a8]/60 focus-visible:border-[#00c2a8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00c2a8]/25"
        style={{ background: T.inputBg, borderColor: T.inputBorder, color: T.placeholder }}
      >
        <Icon name="search" size={14} />
        <span className="flex-1">Buscar o saltar a…</span>
        <span
          className="rounded font-mono text-[10px] font-semibold"
          style={{ color: T.kbdText, background: T.kbdBg, padding: "2px 6px" }}
        >
          {IS_MAC ? "⌘K" : "Ctrl K"}
        </span>
      </button>

      {open && (
        <CommandPalette
          projects={projects}
          folders={folders}
          loadingAll={loadingAll}
          onPick={pick}
          onClose={close}
        />
      )}
    </>
  );
}
