import { useEffect, useMemo, useState } from "react";
import { requestReportByEmailApi } from "../../services/api";
import type { FormItem } from "../../types/folder.types";
import type { WidgetInstance } from "../../types/widget.types";
import RecordsTable, { type RecordFilters } from "./RecordsTable";
import ExcelFieldSelector from "./ExcelFieldSelector";
import { reportFieldOptions } from "./reportFields";
import Icon from "../common/Icon";

/**
 * Pestaña "Excel por correo": campos a exportar + tabla de registros cuyo
 * filtro (fechas y búsqueda) decide qué registros trae el Excel.
 */
export default function ExcelReportPanel({
  selectedForm,
  currentUser,
}: {
  selectedForm: FormItem | null;
  currentUser: { email?: string } | null;
}) {
  const [selectedFieldIds, setSelectedFieldIds] = useState<Set<string>>(
    new Set(),
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<
    { kind: "ok" | "err"; message: string } | null
  >(null);

  // Incluye los campos internos de los subformularios (`subformId::fieldId`).
  const fields = useMemo(
    () => reportFieldOptions((selectedForm?.widgets ?? []) as WidgetInstance[]),
    [selectedForm],
  );

  useEffect(() => {
    setSelectedFieldIds(new Set(fields.map((f) => f.id)));
    setFeedback(null);
  }, [selectedForm?.id, fields]);

  // Un solo botón: Excel con los campos marcados y los registros que deja
  // ver el filtro de la tabla (fechas y búsqueda).
  const handleSendByEmail = async (filters: RecordFilters) => {
    if (!selectedForm || selectedFieldIds.size === 0) {
      setFeedback({ kind: "err", message: "Selecciona al menos un campo." });
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await requestReportByEmailApi(
      selectedForm.id,
      Array.from(selectedFieldIds),
      filters,
    );
    setBusy(false);
    if (res.error || !res.data) {
      setFeedback({
        kind: "err",
        message: res.error ?? "No se pudo generar el reporte.",
      });
      return;
    }
    setFeedback({ kind: "ok", message: res.data.message });
  };

  if (!selectedForm) {
    return (
      <div className="animate-fade-up rounded-[20px] border-2 border-dashed border-slate-200 bg-white/60 px-6 py-16 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
          <Icon name="table" size={26} />
        </div>
        <p className="text-[15px] font-bold text-slate-700">Elige un formulario</p>
        <p className="mt-1 text-[13px] text-gray-400">
          Selecciona un formulario para armar el reporte de Excel.
        </p>
      </div>
    );
  }

  return (
    <div className="animate-fade-up rounded-[20px] border border-slate-200/80 bg-white p-5 shadow-[0_10px_30px_-18px_rgba(15,40,80,0.25)]">
      {/* Aviso de envío */}
      <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-cyan-100 bg-cyan-50/60 px-3.5 py-3 text-[12.5px] text-slate-700">
        <Icon name="mail" size={16} className="mt-px flex-shrink-0 text-[#0891b2]" />
        <span>
          Te enviaremos un enlace de descarga a{" "}
          <strong className="text-slate-800">{currentUser?.email ?? "tu correo"}</strong>. El
          enlace dura 2 min y requiere 2FA.
        </span>
      </div>

      <ExcelFieldSelector
        widgets={(selectedForm.widgets ?? []) as WidgetInstance[]}
        selectedFieldIds={selectedFieldIds}
        onChange={setSelectedFieldIds}
      />

      {/* Tabla de registros bajo el selector: filtros de fecha, buscador
          (por ID exacto o por valor de campo) y eliminación con motivo.
          Reutiliza el mismo componente que la pestaña "Registros y PDFs";
          aquí su botón es el único "Solicitar reporte" (Excel filtrado). */}
      <div className="mt-6 border-t border-slate-200 pt-6">
        <div className="mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[13px] font-semibold text-slate-700">
          <span className="flex items-center gap-2">
            <Icon name="fileText" size={16} className="text-[#00c2a8]" />
            Registros a incluir
          </span>
          <span className="text-[11.5px] font-normal text-slate-400">
            El Excel trae los registros que deja este filtro.
          </span>
        </div>
        {feedback && (
          <div
            className={`mb-3 flex items-center gap-2 rounded-xl border px-3 py-2.5 text-[12.5px] ${
              feedback.kind === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-800"
            }`}
          >
            <Icon
              name={feedback.kind === "ok" ? "checkCircle" : "alert"}
              size={15}
              className="flex-shrink-0"
            />
            <span>{feedback.message}</span>
          </div>
        )}
        <RecordsTable
          formId={selectedForm.id}
          formName={selectedForm.name}
          renderAction={({ filters, total }) => (
            <button
              type="button"
              onClick={() => void handleSendByEmail(filters)}
              disabled={busy || selectedFieldIds.size === 0 || total === 0}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border-none bg-[linear-gradient(135deg,#00c2a8_0%,#0891b2_100%)] px-4 py-2.5 text-[12.5px] font-bold text-white shadow-[0_4px_14px_-4px_rgba(0,194,168,0.5)] transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-6px_rgba(0,194,168,0.6)] disabled:cursor-not-allowed disabled:translate-y-0 disabled:opacity-60 disabled:shadow-none"
            >
              <Icon name="send" size={15} />
              {busy ? "Enviando…" : "Solicitar reporte"}
            </button>
          )}
        />
      </div>
    </div>
  );
}
