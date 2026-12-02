import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import SelectRender from "../widgets/select/Select.render";
import type { WidgetInstance } from "../../types/widget.types";

// Desplegable con "Permitir múltiples selecciones": campo con flecha que abre
// casillas (antes era un <select multiple> nativo, una caja gris).
describe("Desplegable múltiple", () => {
  const widget = {
    id: "w1",
    type: "select",
    label: "Desplegable",
    required: false,
    config: { options: ["Opción 1", "Opción 2", "Opción 3"], multiple: true },
  } as unknown as WidgetInstance;

  const hiddenValues = (c: HTMLElement) =>
    Array.from(c.querySelectorAll<HTMLInputElement>('input[type=hidden][name="w1"]')).map((i) => i.value);

  it("es un campo cerrado con flecha, no una lista nativa", () => {
    const { container } = render(<SelectRender widget={widget} />);
    expect(container.querySelector("select")).toBeNull();
    const trigger = screen.getByRole("button", { name: /Desplegable/ });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.textContent).toContain("Selecciona una o varias opciones");
  });

  it("abre las casillas, marca varias en el orden de las opciones y las envía", () => {
    const { container } = render(<SelectRender widget={widget} />);
    fireEvent.click(screen.getByRole("button", { name: /Desplegable/ }));
    expect(screen.getByRole("listbox").getAttribute("aria-multiselectable")).toBe("true");
    fireEvent.click(screen.getByRole("option", { name: "Opción 3" }));
    fireEvent.click(screen.getByRole("option", { name: "Opción 1" }));
    expect(screen.getByRole("option", { name: "Opción 1" }).getAttribute("aria-selected")).toBe("true");
    expect(hiddenValues(container)).toEqual(["Opción 1", "Opción 3"]);

    fireEvent.click(screen.getByRole("button", { name: "Listo (2)" }));
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByRole("button", { name: /Desplegable/ }).textContent).toContain("Opción 1, Opción 3");
  });

  it("Escape cierra la lista y Limpiar quita la selección", () => {
    const { container } = render(<SelectRender widget={widget} />);
    fireEvent.click(screen.getByRole("button", { name: /Desplegable/ }));
    fireEvent.click(screen.getByRole("option", { name: "Opción 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Limpiar" }));
    expect(hiddenValues(container)).toEqual([""]);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
