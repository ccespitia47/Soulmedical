type Props = {
  label: string;
  hint?: string;
  checked: boolean;
  onToggle: () => void;
};

/** Casilla de un campo en el selector de columnas del reporte. */
export default function FieldCheckbox({ label, hint, checked, onToggle }: Props) {
  return (
    <label
      className="flex cursor-pointer items-center gap-2.5 rounded-xl border-[1.5px] px-3 py-2.5 transition-all"
      style={{
        borderColor: checked ? "rgba(0,194,168,0.35)" : "#e2e8f0",
        background: checked ? "rgba(0,194,168,0.06)" : "#fff",
      }}
    >
      <span
        className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-[6px] transition-colors"
        style={{
          border: `2px solid ${checked ? "#00c2a8" : "#cbd5e1"}`,
          background: checked ? "#00c2a8" : "#fff",
        }}
      >
        {checked && (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12l5 5L20 7" />
          </svg>
        )}
      </span>
      <input type="checkbox" checked={checked} onChange={onToggle} className="sr-only" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px] font-semibold text-gray-900">{label}</div>
        {hint && <div className="text-[10px] uppercase tracking-wide text-gray-400">{hint}</div>}
      </div>
    </label>
  );
}
