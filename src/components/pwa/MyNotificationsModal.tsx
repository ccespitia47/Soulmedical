import { usePushNotifications } from "../../hooks/usePushNotifications";
import PwaModalShell from "./PwaModalShell";
import PwaNotice from "./PwaNotice";
import IosInstallSteps from "./IosInstallSteps";

type MyNotificationsModalProps = {
  onClose: () => void;
};

const PRIMARY =
  "flex w-full cursor-pointer items-center justify-center rounded-[10px] border-none bg-gradient-to-br from-[#00c2a8] to-[#0891b2] px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60";
const SECONDARY =
  "flex w-full cursor-pointer items-center justify-center rounded-[10px] border-[1.5px] border-slate-200 bg-transparent px-4 py-2.5 text-[13px] font-semibold text-slate-600 hover:border-red-300 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:text-slate-300";

/** Activar / desactivar notificaciones push de este dispositivo y enviar una prueba. */
export default function MyNotificationsModal({ onClose }: MyNotificationsModalProps) {
  const { status, busy, error, testResults, enable, disable, sendTest } = usePushNotifications();

  return (
    <PwaModalShell
      icon="🔔"
      title="Notificaciones"
      subtitle="Avisos de tareas en este dispositivo"
      onClose={onClose}
    >
      {status === "loading" && <PwaNotice kind="info">Revisando este dispositivo…</PwaNotice>}

      {status === "needs-install" && (
        <>
          <PwaNotice kind="info">Para recibir avisos en iPhone o iPad primero instala la app:</PwaNotice>
          <IosInstallSteps />
        </>
      )}

      {status === "unsupported" && (
        <PwaNotice kind="err">Este navegador no soporta notificaciones. Usa Chrome, Edge, Firefox o Safari actualizado.</PwaNotice>
      )}

      {status === "server-disabled" && (
        <PwaNotice kind="err">Las notificaciones todavía no están habilitadas en el servidor. Avísale al administrador.</PwaNotice>
      )}

      {status === "denied" && (
        <PwaNotice kind="err">
          Bloqueaste las notificaciones para SoulForms. Para habilitarlas toca el candado 🔒 junto a la dirección
          (o en la app instalada: Ajustes del sistema → Notificaciones → SoulForms) y permítelas. Luego vuelve a abrir esta ventana.
        </PwaNotice>
      )}

      {status === "off" && (
        <>
          <p className="m-0 mb-4 text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300">
            Te avisaremos en este dispositivo cuando tengas un formulario por diligenciar, aunque la app esté cerrada.
          </p>
          <button type="button" onClick={() => void enable()} disabled={busy} className={PRIMARY}>
            {busy ? "Activando…" : "🔔 Activar notificaciones"}
          </button>
        </>
      )}

      {status === "on" && (
        <>
          <PwaNotice kind="ok">✓ Las notificaciones están activas en este dispositivo.</PwaNotice>
          <div className="space-y-2">
            <button type="button" onClick={() => void sendTest()} disabled={busy} className={PRIMARY}>
              {busy ? "Enviando…" : "Enviarme una prueba"}
            </button>
            <button type="button" onClick={() => void disable()} disabled={busy} className={SECONDARY}>
              Desactivar en este dispositivo
            </button>
          </div>
        </>
      )}

      {testResults && (
        <div className="mt-3">
          {testResults.length === 0 ? (
            <PwaNotice kind="err">No hay dispositivos registrados. Desactiva y vuelve a activar.</PwaNotice>
          ) : (
            testResults.map((r, i) => (
              <PwaNotice key={i} kind={r.ok ? "ok" : "err"}>
                {r.ok ? "✓" : "⚠️"} {r.service}: {r.ok ? "enviada" : `error ${r.status ?? ""} ${r.reason ?? ""}`}
              </PwaNotice>
            ))
          )}
        </div>
      )}

      {error && (
        <div className="mt-3">
          <PwaNotice kind="err">⚠️ {error}</PwaNotice>
        </div>
      )}
    </PwaModalShell>
  );
}
