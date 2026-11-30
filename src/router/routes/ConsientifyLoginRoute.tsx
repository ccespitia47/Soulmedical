import { useNavigate, useSearchParams } from "react-router-dom";
import ConsientifyLogin from "../../pages/ConsientifyLogin";
import { useAuthStore } from "../../store/useAuthStore";
import type { AuthUser } from "../../types/auth.types";
import { safeReturnTo } from "../../utils/returnTo";

export default function ConsientifyLoginRoute() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const setAuthUser = useAuthStore((s) => s.setUser);

  const handleLoginSuccess = (user: AuthUser, token: string) => {
    setAuthUser(user, token);
    // Volver a la vista de Consientify donde estaba (sesión vencida/recarga).
    const back = safeReturnTo(searchParams.get("returnTo"));
    navigate(back?.startsWith("/consientify") ? back : "/consientify", { replace: true });
  };

  return (
    <ConsientifyLogin
      onLoginSuccess={handleLoginSuccess}
      onGoForgot={() => navigate("/forgot-password")}
    />
  );
}
