import "@testing-library/jest-dom/vitest";

// Node 26 trae su propio localStorage/sessionStorage global (webstorage) y,
// sin --localstorage-file, no es usable: tapa el de jsdom y rompe los specs.
// Si el storage disponible no funciona, se reemplaza por uno en memoria.
class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.data.clear();
  }
  getItem(key: string): string | null {
    return this.data.has(key) ? (this.data.get(key) as string) : null;
  }
  key(index: number): string | null {
    return Array.from(this.data.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  setItem(key: string, value: string): void {
    this.data.set(key, String(value));
  }
}

function storageWorks(name: "localStorage" | "sessionStorage"): boolean {
  try {
    const s = globalThis[name];
    s.setItem("__probe__", "1");
    s.removeItem("__probe__");
    return true;
  } catch {
    return false;
  }
}

for (const name of ["localStorage", "sessionStorage"] as const) {
  if (storageWorks(name)) continue;
  const storage = new MemoryStorage();
  for (const target of [globalThis, typeof window !== "undefined" ? window : undefined]) {
    if (target) Object.defineProperty(target, name, { value: storage, configurable: true, writable: true });
  }
}
