import { useState } from "react";
import type { Admin2faQrResponse } from "../../services/api";
import Icon from "../common/Icon";

type TwoFactorQrShareProps = {
  qr: Admin2faQrResponse;
  userName: string;
  onClose: () => void;
};

const BTN =
  "inline-flex cursor-pointer items-center gap-1.5 rounded-md border-[1.5px] border-slate-200 bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-700 transition hover:border-[#00c2a8] hover:text-[#0f766e]";

/** Agrupa la clave en bloques de 4 para dictarla o escribirla a mano. */
function formatSecret(secret: string): string {
  return secret.replace(/(.{4})/g, "$1 ").trim();
}

/**
 * QR de 2FA recién generado por el admin, con opciones para compartirlo.
 * Inline (no modal) para no pelear z-index con el modal de usuario.
 * El QR solo vive en memoria: al cerrar se descarta y no se puede volver a ver.
 */
export default function TwoFactorQrShare({ qr, userName, onClose }: TwoFactorQrShareProps) {
  const [feedback, setFeedback] = useState<string | null>(null);

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 2500);
  };

  const copyImage = async () => {
    try {
      const blob = await (await fetch(qr.qrDataUrl)).blob();
      await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
      flash("Imagen copiada. Pégala en el chat o correo.");
    } catch {
      flash("Este navegador no permite copiar imágenes. Usa «Descargar».");
    }
  };

  const copySecret = async () => {
    try {
      await navigator.clipboard.writeText(qr.secret);
      flash("Código copiado.");
    } catch {
      flash("No se pudo copiar. Selecciónalo y cópialo a mano.");
    }
  };

  const slug = qr.email.split("@")[0].replace(/[^a-z0-9._-]/gi, "");

  return (
    <div className="mt-3 rounded-md border border-cyan-200 bg-white p-3">
      <div className="mb-2 text-[12px] font-semibold text-gray-900">
        QR de doble factor para {userName}
      </div>

      <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
        <img
          src={qr.qrDataUrl}
          alt={`QR de 2FA para ${qr.email}`}
          width={168}
          height={168}
          className="shrink-0 rounded-md border border-slate-200 [image-rendering:pixelated]"
        />
        <div className="min-w-0 flex-1 text-[11.5px] leading-relaxed text-gray-600">
          <p className="m-0 mb-1.5">
            El usuario lo escanea con Google Authenticator, Microsoft Authenticator o similar. En su próximo
            ingreso solo le pedirá el código de 6 dígitos.
          </p>
          <div className="mb-0.5 font-semibold text-gray-700">Código para ingresar a mano:</div>
          <code className="block break-all rounded bg-slate-100 px-2 py-1 text-[11px] text-slate-800 select-all">
            {formatSecret(qr.secret)}
          </code>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <button type="button" onClick={copyImage} className={BTN}>
          <Icon name="copy" size={13} /> Copiar imagen
        </button>
        <a href={qr.qrDataUrl} download={`2fa-soulforms-${slug}.png`} className={`${BTN} no-underline`}>
          <Icon name="download" size={13} /> Descargar PNG
        </a>
        <button type="button" onClick={copySecret} className={BTN}>
          <Icon name="key" size={13} /> Copiar código
        </button>
        <button type="button" onClick={onClose} className={`${BTN} ml-auto`}>
          Cerrar
        </button>
      </div>

      {feedback && <div className="mt-2 text-[11.5px] font-semibold text-[#0f766e]">{feedback}</div>}

      <p className="m-0 mt-2.5 rounded bg-amber-50 px-2 py-1.5 text-[11px] leading-relaxed text-amber-900">
        ⚠️ Compártelo solo con el usuario y por un canal privado. No envíes la contraseña por el mismo medio: con
        ambos, cualquiera podría entrar a su cuenta. Al cerrar, el QR no se puede volver a ver (habría que generar
        uno nuevo).
      </p>
    </div>
  );
}
