// Los correos los arma el backend (bloque 2c): el navegador ya no decide
// asunto, HTML ni destinatarios. Solo indica qué notificación disparar, manda
// los valores llenados y los PDF que genera aquí.
const API_URL = `${import.meta.env.VITE_API_URL ?? "http://localhost:3001"}/api`;

export type EmailAttachment = {
  name: string;
  contentType: string;
  contentBytes: string;
};

type SendResult = { success: boolean; message: string; recipients?: number };

async function postJson(path: string, body: unknown): Promise<SendResult> {
  const token = localStorage.getItem("token");
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || "Error al enviar el email");
  }
  return data as SendResult;
}

/** Notificación `templateId` del formulario (plantilla guardada en el servidor). */
export function notifyFormSubmission(args: {
  formId: string;
  templateId: string;
  formData: Record<string, string>;
  attachments?: EmailAttachment[];
  /** Registro recién guardado: el servidor toma de ahí `${serialNumber}`. */
  submissionId?: string;
}): Promise<SendResult> {
  const { formId, ...body } = args;
  return postJson(`/forms/${encodeURIComponent(formId)}/notify`, {
    ...body,
    attachments: body.attachments ?? [],
  });
}

/** Correo de consentimiento firmado (clínica + paciente) con su PDF. */
export function notifyConsent(consentId: string, attachment: EmailAttachment): Promise<SendResult> {
  return postJson(`/consents/${encodeURIComponent(consentId)}/notify`, { attachment });
}
