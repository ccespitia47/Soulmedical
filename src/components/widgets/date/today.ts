/** Hoy en la zona horaria del dispositivo, como YYYY-MM-DD (formato de <input type="date">).
 *  No usar toISOString(): es UTC y en Colombia, desde las 7 p. m., ya da el día siguiente. */
export function todayLocalIso(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
