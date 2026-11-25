/**
 * Texto para comparar en búsquedas: minúsculas y sin tildes ni diéresis
 * ("Bogotá" → "bogota", "Núñez" → "nunez"). Así "Bogota" encuentra "Bogotá"
 * y al revés.
 */
export function foldText(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}
