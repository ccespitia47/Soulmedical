/**
 * Celular/tablet: el input con `capture` abre la cámara nativa. En
 * computador ese atributo se ignora (abre el explorador de archivos), así
 * que se usa la cámara web dentro de la página (CameraCapture).
 */
export function prefersNativeCamera(): boolean {
  if (typeof window === "undefined") return true;
  const touch = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  return touch || !navigator.mediaDevices?.getUserMedia;
}
