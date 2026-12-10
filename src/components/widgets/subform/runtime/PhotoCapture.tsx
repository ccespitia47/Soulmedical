import { useCallback, useRef, useState } from "react";
import Icon from "../../../common/Icon";
import CameraCapture from "../../photo/CameraCapture";
import { prefersNativeCamera } from "../../photo/camera";

type Props = {
  value: string;
  onChange: (v: string) => void;
  name: string;
  allowCamera?: boolean;
  allowUpload?: boolean;
  maxSizeMB?: number;
};

const BTN =
  "inline-flex cursor-pointer items-center gap-1.5 rounded-[7px] border-[1.5px] px-3 py-1.5 font-sans text-[13px] font-semibold transition-colors";

/**
 * Foto del subformulario (guarda la imagen como data URL). Igual que el
 * widget Foto del formulario: en celular "Tomar foto" abre la cámara nativa y
 * en computador abre la cámara web dentro de la página.
 */
export default function PhotoCapture({
  value,
  onChange,
  name,
  allowCamera = true,
  allowUpload = true,
  maxSizeMB,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showCamera, setShowCamera] = useState(false);
  const nativeCamera = prefersNativeCamera();
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const tooBig = (bytes: number) =>
    !!maxSizeMB && bytes > maxSizeMB * 1024 * 1024;

  const handle = (f: File | null) => {
    if (!f) return;
    setError("");
    if (tooBig(f.size)) {
      setError(`El archivo excede ${maxSizeMB} MB.`);
      return;
    }
    setBusy(true);
    const reader = new FileReader();
    reader.onload = () => {
      onChange(typeof reader.result === "string" ? reader.result : "");
      setBusy(false);
    };
    reader.onerror = () => setBusy(false);
    reader.readAsDataURL(f);
  };

  const takePhoto = () => {
    setError("");
    if (nativeCamera) cameraInputRef.current?.click();
    else setShowCamera(true);
  };

  const handleCaptured = (dataUrl: string) => {
    setShowCamera(false);
    // Tamaño aproximado del JPEG (base64 ocupa ~4/3 del binario).
    if (tooBig((dataUrl.length * 3) / 4)) {
      setError(`La foto excede ${maxSizeMB} MB.`);
      return;
    }
    onChange(dataUrl);
  };

  const closeCamera = useCallback(() => setShowCamera(false), []);
  const handleUnavailable = useCallback((message: string) => {
    setShowCamera(false);
    setError(message);
  }, []);

  if (!allowCamera && !allowUpload) {
    return (
      <div className="rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-4 text-center text-xs text-slate-400">
        Este campo no tiene fuentes de captura habilitadas.
      </div>
    );
  }

  return (
    <div>
      <input type="hidden" name={name} value={value} />
      <div className="flex flex-wrap gap-2">
        {allowCamera && (
          <button
            type="button"
            onClick={takePhoto}
            className={`${BTN} border-[#00c2a8] bg-[#00c2a8] text-white hover:bg-[#00a892]`}
          >
            <Icon name="camera" size={14} />
            {value ? "Tomar otra" : "Tomar foto"}
          </button>
        )}
        {allowUpload && (
          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            className={`${BTN} border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}
          >
            <Icon name="upload" size={14} />
            Subir imagen
          </button>
        )}
      </div>

      {allowCamera && (
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => {
            handle(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
          className="hidden"
        />
      )}
      {allowUpload && (
        <input
          ref={uploadInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => {
            handle(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
          className="hidden"
        />
      )}

      {busy && <div className="mt-1 text-xs text-slate-500">Cargando…</div>}
      {error && (
        <div role="alert" className="mt-1 text-xs text-amber-700">
          {error}
        </div>
      )}
      {value && (
        <img
          src={value}
          alt="Vista previa"
          className="mt-2 max-h-[200px] rounded border border-slate-200 object-contain"
        />
      )}
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          className="mt-1 block cursor-pointer rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-600"
        >
          Quitar foto
        </button>
      )}

      {showCamera && (
        <CameraCapture
          onCapture={handleCaptured}
          onClose={closeCamera}
          onUnavailable={handleUnavailable}
        />
      )}
    </div>
  );
}
