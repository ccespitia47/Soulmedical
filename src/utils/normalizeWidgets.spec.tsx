import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { normalizeWidgets } from "./normalizeWidgets";
import PhotoRender from "../components/widgets/photo/Photo.render";
import type { WidgetInstance } from "../types/widget.types";

describe("normalizeWidgets", () => {
  it("un widget guardado sin config (foto antigua) ya no rompe la pantalla", () => {
    const stored = [{ id: "foto", type: "photo", label: "Foto", required: false }] as unknown as WidgetInstance[];
    const [widget] = normalizeWidgets(stored);
    expect(widget.config).toEqual({});
    const { getByText } = render(<PhotoRender widget={widget} />);
    expect(getByText("Tomar foto")).toBeTruthy();
  });

  it("conserva el config existente y tolera listas vacías", () => {
    const w = { id: "a", type: "text", label: "A", required: false, config: { x: 1 } } as WidgetInstance;
    expect(normalizeWidgets([w])[0]).toBe(w);
    expect(normalizeWidgets(undefined)).toEqual([]);
  });
});
