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

  // Las páginas recalculan las reglas en el onChange del <form>. El menú con
  // casillas no es un control nativo: sin aviso explícito, las reglas que
  // dependen del desplegable se quedan con el valor anterior.
  describe("avisa al formulario para recalcular reglas", () => {
    const setup = (config: Record<string, unknown>) => {
      const seen: string[] = [];
      const w = { ...widget, config } as unknown as WidgetInstance;
      render(
        <form onChange={(e) => seen.push(new FormData(e.currentTarget).getAll("w1").join(","))}>
          <SelectRender widget={w} />
        </form>,
      );
      return seen;
    };

    it("múltiple: cada casilla y Limpiar llegan con el valor ya actualizado", () => {
      const seen = setup({ options: ["A", "B", "C"], multiple: true });
      fireEvent.click(screen.getByRole("button", { name: /Desplegable/ }));
      fireEvent.click(screen.getByRole("option", { name: "B" }));
      expect(seen[seen.length - 1]).toBe("B");
      fireEvent.click(screen.getByRole("option", { name: "A" }));
      expect(seen[seen.length - 1]).toBe("A,B");
      fireEvent.click(screen.getByRole("button", { name: "Limpiar" }));
      expect(seen[seen.length - 1]).toBe("");
    });

    it("única: el formulario ve la opción recién elegida, no la anterior", () => {
      const seen = setup({ options: ["A", "B", "C"] });
      fireEvent.change(screen.getByRole("combobox"), { target: { value: "B" } });
      expect(seen[seen.length - 1]).toBe("B");
    });

    it("no avisa al montar con valor predeterminado", () => {
      const seen = setup({ options: ["A", "B"], multiple: true, defaultValue: ["A"] });
      expect(seen).toEqual([]);
    });
  });
});
