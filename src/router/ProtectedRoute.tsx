import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuthStore } from "../store/useAuthStore";
import { loginUrlWithReturn } from "../utils/returnTo";

type ProtectedRouteProps = {
  children: ReactNode;
};

export default function ProtectedRoute({ children }: ProtectedRouteProps) {
  const user = useAuthStore((s) => s.currentUser);
  const location = useLocation();
  // Sin sesión (p. ej. token vencido al recargar): al login, recordando la
  // página para volver a ella después de iniciar sesión.
  if (!user) {
    const loginPath = location.pathname.startsWith("/consientify") ? "/consientify/login" : "/login";
    return <Navigate to={loginUrlWithReturn(loginPath, location.pathname + location.search)} replace />;
  }
  return <>{children}</>;
}
