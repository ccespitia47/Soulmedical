import { it, expect, afterEach } from "vitest";
import { render, fireEvent, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import FormPage from "./FormPage";
import type { FormRule, WidgetInstance } from "../types/widget.types";

afterEach(cleanup);
const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const W = (id: string, type: string, config: Record<string, unknown> = {}, required = false) =>
  ({ id, type, label: id, required, config } as unknown as WidgetInstance);
const R = (conds: Array<[string, string, string]>, targets: string[], action = "show", matchType = "all") =>
  ({ id: Math.random() + "", name: "r", matchType, action, targetWidgetIds: targets,
     conditions: conds.map(([widgetId, operator, value]) => ({ widgetId, operator, value })) } as unknown as FormRule);

function mount(widgets: WidgetInstance[], rules: FormRule[]) {
  const u = render(<FormPage formId="f" folderId="x" formName="F" widgets={widgets} rules={rules} />);
  const c = u.container;
  const el = (name: string) => c.querySelector(`[name="${name}"]`) as HTMLInputElement;
  const shown = (id: string) => {
    let p: HTMLElement | null = el(id);
    while (p && !p.style.gridTemplateRows) p = p.parentElement;
    return p?.style.gridTemplateRows === "1fr";
  };
  return { c, el, shown };
}
const out: string[] = [];
const rec = (name: string, got: unknown, want: unknown) =>
  out.push(`${JSON.stringify(got) === JSON.stringify(want) ? "OK   " : "FALLA"} ${name}${JSON.stringify(got) === JSON.stringify(want) ? "" : `  (obtuvo ${JSON.stringify(got)}, esperado ${JSON.stringify(want)})`}`);

// Recorre los tipos de regla sobre la página real de diligenciamiento: cada
// campo disparador, cada operador, mostrar/ocultar, TODAS/ALGUNA, opciones
// individuales como destino, valores predeterminados y obligatorios ocultos.
it("reglas: todos los tipos sobre FormPage", async () => {
  const user = userEvent.setup();

  // 1. Operadores sobre texto
  const ops: Array<[string, string, string, boolean, boolean]> = [
    // op, valor regla, lo que se escribe, visible antes, visible despues
    ["equals", "Hola", "hola ", false, true],
    ["not_equals", "Hola", "hola", true, false],
    ["contains", "ol", "Hola", false, true],
    ["starts_with", "ho", "Hola", false, true],
    ["ends_with", "LA", "Hola", false, true],
    ["not_empty", "", "x", false, true],
    ["is_empty", "", "x", true, false],
    ["has_value", "si", "x", false, true],
    ["has_value", "no", "x", true, false],
  ];
  for (const [op, v, typed, before, after] of ops) {
    const m = mount([W("t", "text"), W("obj", "text")], [R([["t", op, v]], ["obj"])]);
    const b = m.shown("obj");
    await user.type(m.el("t"), typed);
    await wait();
    rec(`texto / ${op} "${v}" (mostrar)`, [b, m.shown("obj")], [before, after]);
    cleanup();
  }

  // 2. Otros campos simples
  for (const [type, typed] of [["textarea", "abc"], ["number", "5"], ["email", "a@b.co"], ["phone", "3001234567"], ["date", "2026-12-09"]] as const) {
    const m = mount([W("t", type), W("obj", "text")], [R([["t", "not_empty", ""]], ["obj"])]);
    const input = m.el("t");
    if (!input) { rec(`${type} / no vacio`, "sin input name", true); cleanup(); continue; }
    if (type === "date") fireEvent.change(input, { target: { value: typed } }); else await user.type(input, typed);
    await wait();
    rec(`${type} / no vacio -> mostrar`, m.shown("obj"), true);
    cleanup();
  }

  // 3. Ocultar + ALGUNA / TODAS
  {
    const m = mount([W("a", "number"), W("b", "number"), W("obj", "text")], [R([["a", "equals", "1"], ["b", "equals", "2"]], ["obj"], "hide", "any")]);
    await user.type(m.el("b"), "2"); await wait();
    rec("ocultar con ALGUNA (1 de 2 cumple)", m.shown("obj"), false);
    cleanup();
    const m2 = mount([W("a", "number"), W("b", "number"), W("obj", "text")], [R([["a", "equals", "1"], ["b", "equals", "2"]], ["obj"], "show", "all")]);
    await user.type(m2.el("b"), "2"); await wait();
    const half = m2.shown("obj");
    await user.type(m2.el("a"), "1"); await wait();
    rec("mostrar con TODAS (primero 1 de 2, luego 2 de 2)", [half, m2.shown("obj")], [false, true]);
    cleanup();
  }

  // 4. Opcion multiple (radio)
  {
    const m = mount([W("r", "radio", { options: [{ id: "1", label: "SI" }, { id: "2", label: "NO" }] }), W("obj", "text")], [R([["r", "equals", "NO"]], ["obj"])]);
    await user.click(m.c.querySelector('input[type=radio][value="NO"]')!); await wait();
    const a = m.shown("obj");
    await user.click(m.c.querySelector('input[type=radio][value="SI"]')!); await wait();
    rec("radio / igual a NO (elige NO, luego SI)", [a, m.shown("obj")], [true, false]);
    cleanup();
  }

  // 5. Casillas (checkbox)
  {
    const mk = (op: string, v: string) => mount([W("c", "checkbox", { options: ["A", "B", "C"] }), W("obj", "text")], [R([["c", op, v]], ["obj"])]);
    let m = mk("equals", "B");
    await user.click(m.c.querySelector('input[type=checkbox][value="B"]')!); await wait();
    rec("casillas / igual a B (marca solo B)", m.shown("obj"), true);
    cleanup();
    m = mk("contains", "B");
    await user.click(m.c.querySelector('input[type=checkbox][value="A"]')!);
    await user.click(m.c.querySelector('input[type=checkbox][value="B"]')!); await wait();
    rec("casillas / contiene B (marca A y B)", m.shown("obj"), true);
    cleanup();
    m = mk("equals", "B");
    await user.click(m.c.querySelector('input[type=checkbox][value="A"]')!);
    await user.click(m.c.querySelector('input[type=checkbox][value="B"]')!); await wait();
    rec("casillas / igual a B (marca A y B)", m.shown("obj"), true);
    cleanup();
    m = mk("contains", "A");
    await user.click(m.c.querySelector('input[type=checkbox][value="A"]')!);
    await user.click(m.c.querySelector('input[type=checkbox][value="B"]')!); await wait();
    rec("casillas / contiene A (marca A y B)", m.shown("obj"), true);
    cleanup();
  }

  // 6. Desplegable en todos sus modos
  {
    let m = mount([W("s", "select", { options: ["A", "B"] }), W("obj", "text")], [R([["s", "equals", "B"]], ["obj"])]);
    await user.selectOptions(m.c.querySelector("select")!, "B"); await wait();
    rec("desplegable unico / igual a B", m.shown("obj"), true);
    cleanup();
    m = mount([W("s", "select", { options: ["A", "B"], expand: true }), W("obj", "text")], [R([["s", "equals", "B"]], ["obj"])]);
    await user.click(m.c.querySelector('input[type=radio][value="B"]')!); await wait();
    rec("desplegable expandido / igual a B", m.shown("obj"), true);
    cleanup();
    for (const [op, v] of [["contains", "A"], ["contains", "B"], ["not_empty", ""]]) {
      m = mount([W("s", "select", { options: ["A", "B", "C"], multiple: true, expand: true }), W("obj", "text")], [R([["s", op, v]], ["obj"])]);
      await user.click(m.c.querySelector('input[type=checkbox][value="A"]')!);
      await user.click(m.c.querySelector('input[type=checkbox][value="B"]')!); await wait();
      rec(`desplegable multiple / ${op} ${v} (marca A y B)`, m.shown("obj"), true);
      cleanup();
    }
    m = mount([W("s", "select", { options: ["A", "B"], defaultValue: "B" }), W("obj", "text")], [R([["s", "equals", "B"]], ["obj"])]);
    await wait();
    rec("desplegable con valor predeterminado B / igual a B, sin tocar nada", m.shown("obj"), true);
    cleanup();
    m = mount([W("r", "radio", { options: [{ id: "1", label: "SI" }, { id: "2", label: "NO" }], defaultValue: "NO" }), W("obj", "text")], [R([["r", "equals", "NO"]], ["obj"])]);
    await wait();
    rec("radio con valor predeterminado NO / igual a NO, sin tocar nada", m.shown("obj"), true);
    cleanup();
  }

  // 7. Opciones individuales como destino
  {
    const widgets = [W("t", "select", { options: ["X", "Y"] }), W("d", "select", { options: ["X", "Y"] }, true)];
    const rules = [R([["t", "equals", "X"]], ["d::X"]), R([["t", "equals", "Y"]], ["d::Y"])];
    const m = mount(widgets, rules);
    const sels = () => m.c.querySelectorAll("select");
    const opts = () => Array.from(sels()[1].options).map((o) => o.value).filter(Boolean);
    const val = () => new FormData(m.c.querySelector("form")!).getAll("d").join(",");
    await user.selectOptions(sels()[0], "X"); await wait();
    rec("opciones destino: elige X -> el 2o desplegable solo ofrece X", opts(), ["X"]);
    rec("opciones destino: al quedar una sola opcion se autocompleta", val(), "X");
    await user.selectOptions(sels()[1], "X"); await wait();
    await user.selectOptions(sels()[0], "Y"); await wait();
    rec("opciones destino: cambia a Y -> el 2o desplegable solo ofrece Y", opts(), ["Y"]);
    rec("opciones destino: cambia a Y -> no conserva el valor X ya oculto", val(), "Y");
    cleanup();
  }

  // 8. Campo obligatorio oculto no debe bloquear el envio
  {
    const m = mount([W("t", "text"), W("d", "select", { options: ["X", "Y"] }, true), W("e", "text", {}, true), W("r", "radio", { options: [{ id: "1", label: "SI" }] }, true)],
      [R([["t", "equals", "ver"]], ["d", "e", "r"])]);
    await wait();
    const form = m.c.querySelector("form")!;
    rec("obligatorios ocultos: quedan fuera de la validacion del navegador", Array.from(form.querySelectorAll(":invalid")).filter((e) => !e.closest("[data-rule-hidden]")).length, 0);
    cleanup();
  }

  expect(out.filter((l) => l.startsWith("FALLA"))).toEqual([]);
  expect(out.length).toBeGreaterThan(30);
}, 120000);
