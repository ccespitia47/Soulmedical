import { describe, it, expect } from "vitest";
import { act, render } from "@testing-library/react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { loginUrlWithReturn, safeReturnTo } from "./returnTo";
import { filenameFromDisposition } from "../services/api";
import { useUrlParam } from "../hooks/useUrlParam";

describe("returnTo (volver a la misma página tras iniciar sesión)", () => {
  it("acepta rutas internas con su query", () => {
    expect(safeReturnTo("/userapp?section=tasks")).toBe("/userapp?section=tasks");
    expect(safeReturnTo("/builder/f1/x1")).toBe("/builder/f1/x1");
  });

  it("rechaza redirecciones a otros sitios y pantallas de login", () => {
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "/login", "/consientify/login?x=1", "/", "", null]) {
      expect(safeReturnTo(bad)).toBeNull();
    }
  });

  it("arma la URL de login con la ruta actual codificada", () => {
    expect(loginUrlWithReturn("/login", "/admin?section=reportes")).toBe(
      "/login?returnTo=%2Fadmin%3Fsection%3Dreportes",
    );
    expect(loginUrlWithReturn("/login", "/")).toBe("/login");
  });
});

describe("filenameFromDisposition", () => {
  it("decodifica el nombre (antes quedaba 'Juan%20P%C3%A9rez.pdf')", () => {
    const enc = encodeURIComponent("Juan Pérez.pdf");
    expect(filenameFromDisposition(`attachment; filename="${enc}"; filename*=UTF-8''${enc}`, "x.pdf")).toBe("Juan Pérez.pdf");
    expect(filenameFromDisposition(`attachment; filename="${enc}"`, "x.pdf")).toBe("Juan Pérez.pdf");
    expect(filenameFromDisposition(null, "reporte.zip")).toBe("reporte.zip");
  });
});

describe("useUrlParam (BrowserRouter, como en producción)", () => {
  type Api = { section: ReturnType<typeof useUrlParam<"a" | "b">>; folder: ReturnType<typeof useUrlParam<string>> };
  function Probe({ onReady }: { onReady: (api: Api) => void }) {
    const section = useUrlParam<"a" | "b">("section", "a", ["a", "b"]);
    const folder = useUrlParam<string>("folder", "");
    onReady({ section, folder });
    return null;
  }
  const mount = (url: string) => {
    window.history.replaceState(null, "", url);
    let api: Api | undefined;
    render(
      <BrowserRouter>
        <Routes><Route path="/userapp" element={<Probe onReady={(a) => { api = a; }} />} /></Routes>
      </BrowserRouter>,
    );
    return () => api!;
  };

  it("lee el valor de la URL (sobrevive a recargar) e ignora valores inválidos", () => {
    expect(mount("/userapp?section=b")().section[0]).toBe("b");
    expect(mount("/userapp?section=zzz")().section[0]).toBe("a");
  });

  it("dos cambios seguidos se conservan y el valor por defecto quita el parámetro", () => {
    const api = mount("/userapp?section=b&folder=f1");
    act(() => {
      api().folder[1]("f2");
      api().section[1]("a");
    });
    expect(window.location.search).toBe("?folder=f2");
    expect(api().folder[0]).toBe("f2");
  });
});