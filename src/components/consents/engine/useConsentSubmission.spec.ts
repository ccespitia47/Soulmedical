import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

vi.mock("../../../services/api", () => ({
  createConsentApi: vi.fn(),
}));
vi.mock("../../../utils/pdfExporter", () => ({ htmlToPdfBase64: vi.fn().mockResolvedValue("BASE64") }));
vi.mock("../../../services/emailService", () => ({ notifyConsent: vi.fn().mockResolvedValue(undefined) }));

import { useConsentSubmission } from "./useConsentSubmission";
import { createConsentApi } from "../../../services/api";
import { notifyConsent } from "../../../services/emailService";
import type { ConsentDefinition, ConsentState } from "./consentDefinition";

const def: ConsentDefinition = {
  meta: { tipo: "vih", titulo: "VIH", entidadNombre: "SOUL", displayName: "SOUL", codigo: "C", version: "1", logo: "" },
  sections: [
    { id: "g", kind: "fields", fields: [{ id: "nombres", label: "Nombres", type: "text" }, { id: "numDoc", label: "Doc", type: "text" }] },
    { id: "f", kind: "signatures", firmaPaciente: { id: "firma_paciente", label: "Firma" } },
  ],
};
const state: ConsentState = { values: { nombres: "Juan", numDoc: "1" }, firma: "data:image/png;base64,AA", firmaResp: "", foto: "", accepted: true };

describe("useConsentSubmission", () => {
  beforeEach(() => vi.clearAllMocks());

  it("persiste vía createConsentApi con el payload del estado", async () => {
    vi.mocked(createConsentApi).mockResolvedValue({ data: { id: "r1" }, error: null } as never);
    const { result } = renderHook(() => useConsentSubmission(def));
    await act(async () => { await result.current.submitConsent(state); });
    expect(createConsentApi).toHaveBeenCalledWith(expect.objectContaining({ tipo: "vih", nombres: "Juan", numDoc: "1", firmaPaciente: "data:image/png;base64,AA" }));
    expect(result.current.done).toBe(true);
  });

  it("si createConsentApi devuelve error, expone submitError y NO envía correo", async () => {
    vi.mocked(createConsentApi).mockResolvedValue({ data: null, error: "numDoc duplicado" } as never);
    const { result } = renderHook(() => useConsentSubmission(def));
    await act(async () => { await result.current.submitConsent(state); });
    expect(result.current.submitError).toBe("numDoc duplicado");
    expect(result.current.emailError).toBeNull();
    expect(result.current.done).toBe(false);
    expect(notifyConsent).not.toHaveBeenCalled();
  });

  it("si el POST tiene éxito, genera el PDF y pide al servidor el correo del registro creado", async () => {
    vi.mocked(createConsentApi).mockResolvedValue({ data: { id: "r1" }, error: null } as never);
    const { result } = renderHook(() => useConsentSubmission(def));
    await act(async () => { await result.current.submitConsent(state); });
    expect(notifyConsent).toHaveBeenCalledTimes(1);
    expect(notifyConsent).toHaveBeenCalledWith("r1", {
      name: "consentimiento-vih.pdf",
      contentType: "application/pdf",
      contentBytes: "BASE64",
    });
    expect(result.current.emailStatus).toBe("sent");
  });
});
