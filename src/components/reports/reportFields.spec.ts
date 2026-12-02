import { describe, it, expect } from "vitest";
import { reportFieldOptions } from "./reportFields";
import type { WidgetInstance } from "../../types/widget.types";

const w = (x: Partial<WidgetInstance>) => x as WidgetInstance;

describe("reportFieldOptions", () => {
  it("despliega los campos del subformulario y deja los demás como están", () => {
    const opts = reportFieldOptions([
      w({ id: "t", type: "text", label: "Texto", config: {} }),
      w({
        id: "s",
        type: "subform",
        label: "Subformulario",
        config: { fields: [{ id: "a", label: "Teléfono", type: "phone" }, { id: "b", label: "", type: "text" }] },
      }),
      w({ id: "x", type: "text", label: "  ", config: {} }),
    ]);
    expect(opts).toEqual([
      { id: "t", label: "Texto", type: "text" },
      { id: "s::a", label: "Teléfono", type: "phone", group: "Subformulario" },
    ]);
  });

  it("un subformulario sin campos se ofrece completo", () => {
    const opts = reportFieldOptions([w({ id: "s", type: "subform", label: "Sub", config: { fields: [] } })]);
    expect(opts).toEqual([{ id: "s", label: "Sub", type: "subform" }]);
  });
});

describe("reportFieldOptions: sin encabezados ni bloques HTML", () => {
  it("omite header, html_block, image y video, también dentro de subformularios", () => {
    const opts = reportFieldOptions([
      w({ id: "h", type: "header", label: "Encabezado", config: {} }),
      w({ id: "b", type: "html_block", label: "Bloque HTML", config: {} }),
      w({ id: "t", type: "text", label: "Texto", config: {} }),
      w({
        id: "s",
        type: "subform",
        label: "Sub",
        config: { fields: [{ id: "x", label: "Título", type: "htmlblock" }, { id: "y", label: "Dato", type: "text" }] },
      }),
      w({ id: "s2", type: "subform", label: "Solo títulos", config: { fields: [{ id: "z", label: "T", type: "header" }] } }),
    ]);
    expect(opts.map((o) => o.id)).toEqual(["t", "s::y"]);
  });
});
