import { useEffect, useRef, useState } from "react";

type Props = {
  /** Foto tomada como data URL JPEG. */
  onCapture: (dataUrl: string) => void;
  onClose: () => void;
  /** La cámara no está disponible o se negó el permiso: abrir el selector de archivos. */
  onUnavailable: (message: string) => void;
};

/** Lado mayor de la foto: suficiente para evidencias y liviano para enviar. */
const MAX_SIDE = 1920;

/**
 * Cámara en computador. En escritorio el atributo `capture` del input se
 * ignora y el navegador abre el explorador de archivos; aquí se usa la
 * cámara web con getUserMedia y se captura un cuadro del video.
 */
export default function CameraCapture({ onCapture, onClose, onUnavailable }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const denied = err instanceof DOMException && err.name === "NotAllowedError";
        onUnavailable(
          denied
            ? "No se dio permiso para usar la cámara. Puedes elegir una imagen del equipo."
            : "No se encontró una cámara disponible. Puedes elegir una imagen del equipo.",
        );
      });
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [onUnavailable]);

  // Cerrar con ESC.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const capture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const scale = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    onCapture(canvas.toDataURL("image/jpeg", 0.85));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tomar foto"
      className="fixed inset-0 z-[500] flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[640px] overflow-hidden rounded-2xl bg-white shadow-[0_24px_60px_rgba(0,0,0,0.35)] dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative aspect-[4/3] w-full bg-black">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            onLoadedData={() => setReady(true)}
            className="h-full w-full object-contain"
          />
          {!ready && (
            <div className="absolute inset-0 flex items-center justify-center text-[13px] text-white/80">
              Abriendo la cámara…
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 p-4">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border-[1.5px] border-slate-200 bg-transparent px-4 py-2 text-[13px] font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={capture}
            disabled={!ready}
            className="cursor-pointer rounded-lg border-none bg-[#00c2a8] px-5 py-2 text-[13px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            Capturar
          </button>
        </div>
      </div>
    </div>
  );
}
