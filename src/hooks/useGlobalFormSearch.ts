import { useRef, useState } from "react";
import { useFolderStore } from "../store/useFolderStore";

type Project = { id: string; name: string };

/**
 * Buscador de formularios del panel de usuario.
 *
 * - Sin texto: carpetas (con formularios) del proyecto seleccionado.
 * - Con texto: busca en TODOS los proyectos del usuario. La primera vez que
 *   se escribe se cargan las carpetas de los demás proyectos (una sola vez);
 *   el store las combina sin borrar las del proyecto actual.
 */
export function useGlobalFormSearch(projects: Project[], selectedProjectId: string | null) {
  const { folders, loadAllFolders } = useFolderStore();
  const [search, setSearchState] = useState("");
  const requested = useRef(false);

  const setSearch = (value: string) => {
    setSearchState(value);
    if (value.trim() && !requested.current && projects.length > 1) {
      requested.current = true;
      void loadAllFolders(projects.map((p) => p.id));
    }
  };

  const q = search.trim().toLowerCase();
  const order = new Map(projects.map((p, i) => [p.id, i]));

  const filteredFolders = folders
    .filter((f) => f.forms.length > 0 && (q ? order.has(f.projectId) : f.projectId === selectedProjectId))
    // El proyecto seleccionado primero; luego el orden de la lista de proyectos.
    .sort((a, b) => {
      const pa = a.projectId === selectedProjectId ? -1 : order.get(a.projectId)!;
      const pb = b.projectId === selectedProjectId ? -1 : order.get(b.projectId)!;
      return pa - pb;
    })
    .map((f) => (q ? { ...f, forms: f.forms.filter((form) => form.name.toLowerCase().includes(q)) } : f))
    .filter((f) => f.forms.length > 0 || !q);

  return { search, setSearch, searching: q !== "", filteredFolders };
}
