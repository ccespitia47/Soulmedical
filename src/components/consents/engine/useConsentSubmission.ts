// Hook de envío del motor de consentimientos config-driven: persiste en la API
// dedicada (`POST /consents`) y, si tiene éxito, genera el PDF y pide al
// backend el correo de "consentimiento firmado" (clínica + paciente) con
// `POST /consents/:id/notify`. El texto y los destinatarios los arma el
// servidor desde el registro guardado; aquí solo se genera el PDF.

import { useState } from "react";
import { createConsentApi, updateConsentApi } from "../../../services/api";
import { notifyConsent } from "../../../services/emailService";
import { htmlToPdfBase64 } from "../../../utils/pdfExporter";
import type { EmailStatus } from "../../form/SuccessModal";
import { buildCreatePayload, flattenConsent } from "./consentState";
import { buildConsentPdf } from "./buildConsentPdf";
import type { ConsentDefinition, ConsentState } from "./consentDefinition";

export type UseConsentSubmissionOptions = {
  /**
   * Id del registro a actualizar (Task 6, modo edición). Si se pasa, el paso
   * 1 llama `updateConsentApi` en vez de `createConsentApi` y se omite el
   * reenvío del correo de firma (evita notificar al paciente en cada
   * corrección administrativa). Sin esta opción el comportamiento de
   * creación queda intacto.
   */
  editId?: string;
};

export function useConsentSubmission(def: ConsentDefinition, options?: UseConsentSubmissionOptions) {
  const [submitting, setSubmitting] = useState(false);
  const [emailStatus, setEmailStatus] = useState<EmailStatus>("idle");
  const [emailError, setEmailError] = useState<string | null>(null);
  // Error de PERSISTENCIA (POST /consents), distinto de `emailError`: cuando el
  // registro no llega a guardarse no marcamos `done`, así que el `SuccessModal`
  // (que sí muestra el estado del correo) nunca aparece. Este estado se pinta
  // como banner de error para que el fallo sea visible (spec §11).
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submitConsent(state: ConsentState) {
    if (submitting) return;
    setSubmitting(true);
    setEmailStatus("idle");
    setEmailError(null);
    setSubmitError(null);

    // 1. Persistir el consentimiento en `consent_records` vía la API dedicada
    //    (crear, o actualizar si `options.editId` viene de la vista de registros).
    const payload = buildCreatePayload(def, state);
    const res = options?.editId
      ? await updateConsentApi(options.editId, payload)
      : await createConsentApi(payload);

    if (res.error) {
      // El POST/PATCH falló: exponemos el error de persistencia y NO enviamos
      // correo ni marcamos `done` (la UI debe permitir reintentar).
      setSubmitError(res.error);
      setSubmitting(false);
      return;
    }

    if (options?.editId) {
      // Edición: solo se persisten los cambios, sin reenviar el correo de
      // firma (ver nota en `UseConsentSubmissionOptions`).
      setSubmitting(false);
      setDone(true);
      return;
    }

    // 2. Generar el PDF y 3. enviarlo por correo (clínica + paciente).
    setEmailStatus("sending");
    try {
      const flat = flattenConsent(def, state);
      const html = buildConsentPdf(def, flat);
      const base64 = await htmlToPdfBase64(html);
      await notifyConsent(res.data!.id, {
        name: `consentimiento-${def.meta.tipo}.pdf`,
        contentType: "application/pdf",
        contentBytes: base64,
      });
      setEmailStatus("sent");
    } catch (err) {
      console.error("Error enviando el consentimiento por email:", err);
      setEmailStatus("error");
      setEmailError(err instanceof Error ? err.message : String(err));
    }

    setSubmitting(false);
    setDone(true);
  }

  function reset() {
    setDone(false);
    setEmailStatus("idle");
    setEmailError(null);
    setSubmitError(null);
  }

  return { submitConsent, submitting, emailStatus, emailError, submitError, done, reset };
}
