import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import SignatureRender from "./Signature.render";
import { evaluateRules } from "../../../utils/formRules";
import type { FormRule, WidgetInstance } from "../../../types/widget.types";

const widget = { id: "firma", type: "signature", label: "Firma", required: false, config: {} } as unknown as WidgetInstance;

function setup() {
  const onFormChange = vi.fn();
  const utils = render(
    <form onChange={onFormChange}>
      <SignatureRender widget={widget} />
    </form>,
  );
  const canvas = utils.container.querySelector("canvas") as HTMLCanvasElement;
  const valueOf = () => new FormData(utils.container.querySelector("form")!).get("firma");
  return { canvas, valueOf, onFormChange };
}

describe("SignatureRender", () => {
  beforeEach(() => {
    // jsdom no implementa canvas: contexto mínimo para dibujar.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), clearRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,AAA");
  });

  it("pasar el mouse por encima sin dibujar no guarda una firma en blanco", () => {
    const { canvas, valueOf } = setup();
    fireEvent.mouseLeave(canvas);
    fireEvent.mouseDown(canvas);
    fireEvent.mouseUp(canvas);
    expect(valueOf()).toBe("");
  });

  it("al firmar avisa al formulario (para recalcular reglas); al limpiar también", () => {
    const { canvas, valueOf, onFormChange } = setup();
    fireEvent.mouseDown(canvas);
    fireEvent.mouseMove(canvas);
    fireEvent.mouseUp(canvas);
    expect(valueOf()).toBe("data:image/png;base64,AAA");
    expect(onFormChange).toHaveBeenCalledTimes(1);

    fireEvent.click(document.querySelector("button")!);
    expect(valueOf()).toBe("");
    expect(onFormChange).toHaveBeenCalledTimes(2);
  });
});

describe("Reglas con firma", () => {
  const rule = (operator: FormRule["conditions"][number]["operator"], value = ""): FormRule =>
    ({
      id: "r1",
      action: "show",
      matchType: "all",
      targetWidgetIds: ["detalle"],
      conditions: [{ widgetId: "firma", operator, value }],
    }) as unknown as FormRule;

  it("'tiene valor: Si' muestra el campo solo cuando hay firma", () => {
    expect(evaluateRules([rule("has_value", "si")], { firma: "" }).has("detalle")).toBe(true);
    expect(evaluateRules([rule("has_value", "si")], { firma: "data:image/png;base64,AAA" }).has("detalle")).toBe(false);
  });

  it("'está vacío' se cumple sin firma", () => {
    expect(evaluateRules([rule("is_empty")], { firma: "" }).has("detalle")).toBe(false);
    expect(evaluateRules([rule("is_empty")], { firma: "data:image/png;base64,AAA" }).has("detalle")).toBe(true);
  });
});
