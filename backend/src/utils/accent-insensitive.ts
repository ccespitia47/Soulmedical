/**
 * Búsquedas que no distinguen tildes ni mayúsculas: "Bogota" encuentra
 * "Bogotá", "BOGOTÁ" y "bogota"; "Nunez" encuentra "Núñez".
 */

/** Minúsculas y sin marcas diacríticas, para comparar en memoria. */
export function foldText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

// Cada letra base acepta sus variantes con tilde/diéresis/virgulilla, en
// minúscula y mayúscula (Mongo $regex con 'i' no pliega tildes).
const VARIANTS: Record<string, string> = {
  a: 'aáàäâãAÁÀÄÂÃ',
  e: 'eéèëêEÉÈËÊ',
  i: 'iíìïîIÍÌÏÎ',
  o: 'oóòöôõOÓÒÖÔÕ',
  u: 'uúùüûUÚÙÜÛ',
  n: 'nñNÑ',
  c: 'cçCÇ',
};

/**
 * Patrón de regex (string) que encuentra `query` como texto literal sin
 * importar tildes. Escapa los caracteres especiales primero, para que el
 * input del usuario nunca se interprete como regex (inyección / ReDoS).
 * Usar con la opción 'i'.
 */
export function accentInsensitivePattern(query: string): string {
  let out = '';
  for (const ch of foldText(query)) {
    const variants = VARIANTS[ch];
    out += variants ? `[${variants}]` : ch.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
  }
  return out;
}
