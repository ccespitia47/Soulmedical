import { useNavigate, useSearchParams } from "react-router-dom";
import Login from "../../pages/Login";
import { useAuthStore } from "../../store/useAuthStore";
import { ROLE_PERMISSIONS, type AuthUser } from "../../types/auth.types";
import type { AppOption } from "../../components/auth/LoginModal";
import { safeReturnTo } from "../../utils/returnTo";

export default function LoginRoute() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const setAuthUser = useAuthStore((s) => s.setUser);

  const handleLogin = (user: AuthUser, app: AppOption["id"], token: string) => {
    setAuthUser(user, token);

    // Si veníamos de una página interna (sesión vencida, recarga sin sesión,
    // enlace de descarga de reporte), volvemos ahí en vez del dashboard por
    // rol. safeReturnTo solo acepta rutas internas (sin open-redirect).
    const returnTo = safeReturnTo(searchParams.get("returnTo"));
    if (returnTo) {
      navigate(returnTo, { replace: true });
      return;
    }

    if (app === "consientify") {
      navigate("/consientify");
      return;
    }
    const perms = ROLE_PERMISSIONS[user.role];
    navigate(perms.canManageProjects ? "/admin" : "/userapp");
  };

  return (
    <Login
      onLogin={handleLogin}
      onGoRegister={() => navigate("/register")}
      onGoForgot={() => navigate("/forgot-password")}
    />
  );
}