import { Navigate, Route, Routes } from "react-router-dom";
import { useAuthStore } from "../store/useAuthStore";
import { ROLE_PERMISSIONS } from "../types/auth.types";
import { useAuthRestore } from "../hooks/useAuthRestore";
import { useIdleLogout } from "../hooks/useIdleLogout";
import { usePushKeySync } from "../hooks/usePushKeySync";
import ProtectedRoute from "./ProtectedRoute";
import AuthTransitionLayout from "./routes/AuthTransitionLayout";
import LoginRoute from "./routes/LoginRoute";
import {
  ForgotPasswordRoute,
  RegisterRoute,
  ResetPasswordRoute,
} from "./routes/AuthRoutes";
import AdminRoute from "./routes/AdminRoute";
import UserAppRoute from "./routes/UserAppRoute";
import BuilderRoute from "./routes/BuilderRoute";
import FormRoute from "./routes/FormRoute";
import ConsientifyRoute from "./routes/ConsientifyRoute";
import ConsientifyLoginRoute from "./routes/ConsientifyLoginRoute";
import TaskPage from "../pages/TaskPage";
import TaskSharePage from "../pages/TaskSharePage";
import PublicFormPage from "../pages/PublicFormPage";
import ReportDownloadPage from "../pages/ReportDownloadPage";

function RootRedirect() {
  const user = useAuthStore((s) => s.currentUser);
  if (!user) return <Navigate to="/login" replace />;
  const dest = ROLE_PERMISSIONS[user.role].canManageProjects ? "/admin" : "/userapp";
  return <Navigate to={dest} replace />;
}

export default function AppRouter() {
  const { ready, user } = useAuthRestore();
  // Cierre por inactividad de 30 min, solo cuando hay usuario logueado.
  useIdleLogout(!!user);
  // Renueva en silencio la suscripción push si las claves cambiaron.
  usePushKeySync(!!user);
  if (!ready) return null;

  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route path="/consientify/login" element={<ConsientifyLoginRoute />} />

      {/* Rutas de auth con transición 3D compartida entre pantallas. */}
      <Route element={<AuthTransitionLayout />}>
        <Route path="/login" element={<LoginRoute />} />
        <Route path="/register" element={<RegisterRoute />} />
        <Route path="/forgot-password" element={<ForgotPasswordRoute />} />
        <Route path="/reset-password" element={<ResetPasswordRoute />} />
      </Route>

      {/* Rutas públicas — sin ProtectedRoute */}
      <Route path="/task/:token" element={<TaskPage />} />
      <Route path="/tasks/share/:token" element={<TaskSharePage />} />
      <Route path="/t/:token" element={<TaskSharePage />} />
      <Route path="/f/:formId" element={<PublicFormPage />} />
      <Route path="/reports/download/:token" element={<ReportDownloadPage />} />

      <Route path="/admin" element={<ProtectedRoute><AdminRoute /></ProtectedRoute>} />
      <Route path="/userapp" element={<ProtectedRoute><UserAppRoute /></ProtectedRoute>} />
      {/* `:vista` opcional: la vista activa vive en la URL para que Atrás y
          recargar funcionen, ahora que el riel sustituye al "← Volver". */}
      <Route path="/consientify/:vista?" element={<ProtectedRoute><ConsientifyRoute /></ProtectedRoute>} />
      <Route path="/builder/:folderId/:formId" element={<ProtectedRoute><BuilderRoute /></ProtectedRoute>} />
      <Route path="/form/:folderId/:formId" element={<ProtectedRoute><FormRoute /></ProtectedRoute>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}