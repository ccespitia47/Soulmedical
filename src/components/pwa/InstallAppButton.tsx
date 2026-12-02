import { useState } from "react";
import Icon from "../common/Icon";
import { usePwaStore } from "../../store/usePwaStore";
import { isIOS } from "../../lib/pwa";
import PwaModalShell from "./PwaModalShell";
import IosInstallSteps from "./IosInstallSteps";

type InstallAppButtonProps = {
  /** Override del estilo para encajar en cada layout (igual que MyTwoFactorButton). */
  className?: string;
};

const DEFAULT_CLASS =
  "mb-2 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border-[1.5px] border-slate-200 bg-transparent px-3.5 py-2 text-xs font-semibold text-slate-600 transition-all duration-150 hover:border-[#00c2a8] hover:bg-emerald-50 hover:text-[#0f766e]";

/**
 * "Instalar app": en Chrome/Edge/Android abre el cuadro nativo; en iPhone/iPad
 * muestra el instructivo. No se muestra si ya está instalada o si el
 * navegador no ofrece instalación.
 */
export default function InstallAppButton({ className }: InstallAppButtonProps) {
  const installPrompt = usePwaStore((s) => s.installPrompt);
  const installed = usePwaStore((s) => s.installed);
  const promptInstall = usePwaStore((s) => s.promptInstall);
  const [showIos, setShowIos] = useState(false);
  const ios = isIOS();

  if (installed || (!installPrompt && !ios)) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => (installPrompt ? void promptInstall() : setShowIos(true))}
        className={className ?? DEFAULT_CLASS}
      >
        <Icon name="download" size={14} />
        Instalar app
      </button>
      {showIos && (
        <PwaModalShell
          icon="📲"
          title="Instalar SoulForms"
          subtitle="Agrégala a tu pantalla de inicio"
          onClose={() => setShowIos(false)}
        >
          <IosInstallSteps />
        </PwaModalShell>
      )}
    </>
  );
}
