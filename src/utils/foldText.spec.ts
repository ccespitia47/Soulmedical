import { describe, it, expect, vi, afterEach } from "vitest";
import { foldText } from "./foldText";
import { todayLocalIso } from "../components/widgets/date/today";
import { searchGoogleSheets } from "../components/widgets/search/sources/googleSheets";

describe("foldText", () => {
  it("quita tildes, ñ y mayúsculas", () => {
    expect(foldText("Bogotá")).toBe("bogota");
    expect(foldText("NÚÑEZ")).toBe("nunez");
    expect(foldText(null)).toBe("");
  });
});

describe("todayLocalIso", () => {
  it("usa la fecha local, no UTC (21:30 en Colombia sigue siendo el mismo día)", () => {
    expect(todayLocalIso(new Date(2026, 10, 25, 21, 30))).toBe("2026-11-25");
    expect(todayLocalIso(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

describe("Búsqueda en Google Sheets sin tildes", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("'bogota' encuentra 'Bogotá' y 'BOGOTÁ' encuentra 'bogota'", async () => {
    const csv = "Ciudad,Código\nBogotá,1\nMedellín,2\nbogota norte,3\n";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(csv)));
    const config = {
      sourceType: "google_sheets" as const,
      sheetsUrl: "https://docs.google.com/spreadsheets/d/abc/edit",
      sheetsSearchCol: "ciudad",
    };
    const a = await searchGoogleSheets(config, "bogota");
    expect(a.map((r) => r.Ciudad)).toEqual(["Bogotá", "bogota norte"]);
    const b = await searchGoogleSheets(config, "MEDELLIN");
    expect(b.map((r) => r.Ciudad)).toEqual(["Medellín"]);
  });
});
