import { useMemo } from "react";
import type { WidgetInstance } from "../../types/widget.types";
import { reportFieldOptions, type ReportFieldOption } from "./reportFields";
import FieldCheckbox from "./FieldCheckbox";

type Props = {
  widgets: WidgetInstance[];
  selectedFieldIds: Set<string>;
  onChange: (next: Set<string>) => void;
};

/** Bloque consecutivo de opciones: campos sueltos o los de un subformulario. */
type Section = { group?: string; key: string; fields: ReportFieldOption[] };

function toSections(fields: ReportFieldOption[]): Section[] {
  const out: Section[] = [];
  for (const f of fields) {
    const last = out[out.length - 1];
    if (last && last.group === f.group) last.fields.push(f);
    else out.push({ group: f.group, key: f.id, fields: [f] });
  }
  return out;
}

export default function ExcelFieldSelector({ widgets, selectedFieldIds, onChange }: Props) {
  const fields = useMemo(() => reportFieldOptions(widgets), [widgets]);
  const sections = useMemo(() => toSections(fields), [fields]);
  const selectedCount = fields.filter((f) => selectedFieldIds.has(f.id)).length;

  const toggleField = (id: string) => {
    const next = new Set(selectedFieldIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  };

  const toggleGroup = (group: ReportFieldOption[], on: boolean) => {
    const next = new Set(selectedFieldIds);
    for (const f of group) {
      if (on) next.add(f.id);
      else next.delete(f.id);
    }
    onChange(next);
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="text-[12px] font-medium text-slate-500">
          <span className="font-bold text-[#0891b2]">{selectedCount}</span> de {fields.length} campo
          {fields.length !== 1 ? "s" : ""}
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => onChange(new Set(fields.map((f) => f.id)))}
            className="cursor-pointer rounded-lg border-[1.5px] border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-gray-600 transition hover:border-[#00c2a8]/40 hover:text-[#0891b2]"
          >
            Todos
          </button>
          <button
            type="button"
            onClick={() => onChange(new Set())}
            className="cursor-pointer rounded-lg border-[1.5px] border-slate-200 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-gray-600 transition hover:border-slate-300 hover:text-gray-900"
          >
            Ninguno
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        {sections.map((s) => {
          const grid = (
            <div className="grid gap-2 sm:grid-cols-2">
              {s.fields.map((f) => (
                <FieldCheckbox
                  key={f.id}
                  label={f.label}
                  hint={f.type}
                  checked={selectedFieldIds.has(f.id)}
                  onToggle={() => toggleField(f.id)}
                />
              ))}
            </div>
          );
          if (!s.group) return <div key={s.key}>{grid}</div>;
          const all = s.fields.every((f) => selectedFieldIds.has(f.id));
          return (
            <fieldset key={s.key} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <legend className="sr-only">Subformulario {s.group}</legend>
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="min-w-0 truncate text-[12px] font-bold text-slate-700">
                  {s.group}
                  <span className="ml-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Subformulario
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => toggleGroup(s.fields, !all)}
                  className="flex-shrink-0 cursor-pointer rounded-lg border-none bg-transparent px-2 py-1 text-[11.5px] font-semibold text-[#0891b2] hover:underline"
                >
                  {all ? "Quitar todos" : "Elegir todos"}
                </button>
              </div>
              {grid}
            </fieldset>
          );
        })}
      </div>
    </div>
  );
}
