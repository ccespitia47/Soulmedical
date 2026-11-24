import { useState } from "react";
import {
  adminGenerateUser2faQrApi,
  adminResetUser2faApi,
  type Admin2faQrResponse,
  type UserApiData,
} from "../../services/api";
import { useAuthStore } from "../../store/useAuthStore";
import Icon from "../common/Icon";
import TwoFactorQrShare from "./TwoFactorQrShare";

type TwoFactorAdminPanelProps = {
  user: UserApiData;
  /** Llamado tras reset o QR generado para refrescar la lista en la página padre. */
  onReset?: () => void;
};

type Confirming = "reset" | "qr" | null;

const CONFIRM_TEXT: Record<Exclude<Confirming, null>, string> = {
  reset:
    "¿Confirmar reset? Esto borra el secret TOTP del usuario y le obligará a configurar 2FA otra vez en su próximo login.",
  qr:
    "¿Generar un QR nuevo? Reemplaza el doble factor actual del usuario (si lo tenía en otro celular, deja de funcionar) y lo deja activo con este QR.",
};

/**
 * Panel administrativo del 2FA del usuario. Muestra el estado y permite al
 * admin forzar el reset (caso típico: el usuario perdió el dispositivo y
 * no puede ingresar para resetear por sí mismo) o generar un QR nuevo para
 * compartírselo (solo rol admin; el backend también lo exige).
 *
 * Confirmación inline (sin modal anidado) para evitar problemas de z-index
 * con el modal de usuario que lo contiene.
 */
export default function TwoFactorAdminPanel({
  user,
  onReset,
}: TwoFactorAdminPanelProps) {
  const enabled = !!user.totpEnabled;
  const isAdmin = useAuthStore((s) => s.currentUser?.role === "admin");
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState<Admin2faQrResponse | null>(null);
  const [result, setResult] = useState<
    { kind: "ok"; message: string } | { kind: "err"; message: string } | null
  >(null);

  const handleReset = async () => {
    setBusy(true);
    setResult(null);
    const res = await adminResetUser2faApi(user.id);
    setBusy(false);
    if (res.error || !res.data) {
      setResult({ kind: "err", message: res.error ?? "No se pudo resetear." });
      return;
    }
    setResult({
      kind: "ok",
      message:
        "Doble factor reiniciado. El usuario debera configurarlo de nuevo al ingresar.",
    });
    setConfirming(null);
    setQr(null);
    onReset?.();
  };

  const handleGenerateQr = async () => {
    setBusy(true);
    setResult(null);
    const res = await adminGenerateUser2faQrApi(user.id);
    setBusy(false);
    if (res.error || !res.data) {
      setResult({ kind: "err", message: res.error ?? "No se pudo generar el QR." });
      return;
    }
    setQr(res.data);
    setConfirming(null);
    onReset?.();
  };

  return (
    <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[#0891b2]">
          <Icon name="lock" size={15} />
          <span className="text-[13px] font-semibold text-gray-900">
            Doble factor de autenticación
          </span>
        </div>
        <span
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
          style={{
            background: enabled ? "#d1fae5" : "#f3f4f6",
            color: enabled ? "#065f46" : "#6b7280",
          }}
        >
          {enabled ? (
            <>
              <Icon name="checkCircle" size={10} /> Activo
            </>
          ) : (
            "Sin configurar"
          )}
        </span>
      </div>

      <p className="m-0 mb-3 text-[11.5px] leading-relaxed text-gray-500">
        {enabled
          ? "El usuario tiene 2FA configurado. Si perdió el dispositivo, restablécelo para que pueda configurarlo de nuevo al ingresar."
          : "El usuario aún no ha completado el setup de 2FA. Lo hará en su próximo login."}
      </p>

      {result && (
        <div
          className="mb-2 flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11.5px]"
          style={{
            borderColor: result.kind === "ok" ? "#a7f3d0" : "#fecaca",
            background: result.kind === "ok" ? "#ecfdf5" : "#fef2f2",
            color: result.kind === "ok" ? "#065f46" : "#b91c1c",
          }}
        >
          <Icon name={result.kind === "ok" ? "checkCircle" : "alert"} size={13} className="shrink-0" />
          <span>{result.message}</span>
        </div>
      )}

      {!confirming && (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setConfirming("reset")}
            disabled={busy}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border-[1.5px] border-red-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Icon name="refresh" size={13} /> Restablecer 2FA
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setConfirming("qr")}
              disabled={busy}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border-[1.5px] border-cyan-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-[#0891b2] transition hover:bg-cyan-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Icon name="key" size={13} /> Generar QR para compartir
            </button>
          )}
        </div>
      )}

      {confirming && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-2.5">
          <div className="mb-2 text-[11.5px] font-semibold text-amber-900">
            {CONFIRM_TEXT[confirming]}
          </div>
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setConfirming(null)}
              disabled={busy}
              className="cursor-pointer rounded-md border-[1.5px] border-slate-200 bg-white px-3 py-1 text-[11.5px] font-semibold text-gray-500 disabled:cursor-not-allowed"
            >
              Cancelar
            </button>
            {confirming === "reset" ? (
              <button
                type="button"
                onClick={handleReset}
                disabled={busy}
                className="cursor-pointer rounded-md border-none bg-red-600 px-3 py-1 text-[11.5px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy ? "Reseteando..." : "Sí, restablecer"}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleGenerateQr}
                disabled={busy}
                className="cursor-pointer rounded-md border-none bg-[#0891b2] px-3 py-1 text-[11.5px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy ? "Generando..." : "Sí, generar QR"}
              </button>
            )}
          </div>
        </div>
      )}

      {qr && <TwoFactorQrShare qr={qr} userName={user.name} onClose={() => setQr(null)} />}
    </div>
  );
}
