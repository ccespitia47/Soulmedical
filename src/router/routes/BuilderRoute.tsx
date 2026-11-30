import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { goBack } from "../goBack";
import BuilderPage from "../../pages/BuilderPage";
import { useAuthStore } from "../../store/useAuthStore";
import { useFolderStore } from "../../store/useFolderStore";
import { useProjectStore } from "../../store/useProjectStore";
import { ROLE_PERMISSIONS, userHasPermission } from "../../types/auth.types";

export default function BuilderRoute() {
  const navigate = useNavigate();
  const location = useLocation();
  const { folderId, formId } = useParams<{ folderId: string; formId: string }>();
  const user = useAuthStore((s) => s.currentUser);
  const { folders, loadAllFolders } = useFolderStore();
  const { projects, loadProjects } = useProjectStore();
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const hasFolder = folderId && folders.some((f) => f.id === folderId);
    if (hasFolder) return;

    let cancelled = false;
    (async () => {
      setLoading(true);
      let ps = projects;
      if (ps.length === 0) {
        await loadProjects();
        ps = useProjectStore.getState().projects;
      }
      if (ps.length > 0) {
        await loadAllFolders(ps.map((p) => p.id));
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [folderId, folders, projects, loadProjects, loadAllFolders]);

  const backTo = user && ROLE_PERMISSIONS[user.role].canManageProjects ? "/admin" : "/userapp";
  const hasFolder = folderId && folders.some((f) => f.id === folderId);

  // Sin "Editar formularios" no se entra al constructor ni escribiendo la URL
  // (el botón Config ya se oculta; el backend también bloquea el guardado).
  if (!userHasPermission(user, "forms_edit")) {
    return <Navigate to={backTo} replace />;
  }

  if (loading && !hasFolder) {
    return (
      <div className="flex min-h-screen items-center justify-center text-gray-500">
        Cargando builder...
      </div>
    );
  }

  return (
    <BuilderPage
      folderId={folderId}
      formId={formId}
      onBack={() => goBack(navigate, location.key, backTo)}
    />
  );
}
