import { useTheme, type Theme, type Density } from "../../context/ThemeContext";
import Icon from "./Icon";

const ACCENT = "#00c2a8";

const THEME_OPTS: { id: Theme; icon: string; label: string }[] = [
  { id: "light", icon: "sun", label: "Claro" },
  { id: "dark", icon: "moon", label: "Oscuro" },
  { id: "midnight", icon: "moonStars", label: "Noche" },
];

const DENSITY_OPTS: { id: Density; short: string; label: string }[] = [
  { id: "compact", short: "S", label: "Compacto" },
  { id: "regular", short: "M", label: "Normal" },
  { id: "comfy", short: "L", label: "Espacioso" },
];

/**
 * Selector de Apariencia (Claro/Oscuro/Noche) y Densidad. Ambos se guardan en
 * el navegador (ThemeContext). Se usa en el panel admin y en Vista App.
 */
export default function AppearanceSettings() {
  const { theme, density, T, setTheme, setDensity } = useTheme();

  const segment = "flex gap-0.5 rounded-[7px] p-0.5";
  const option =
    "flex flex-1 cursor-pointer flex-col items-center gap-[3px] rounded-[5px] border-none px-1 py-1.5 font-sans transition-all";
  const tone = (active: boolean) => ({
    background: active ? ACCENT : "transparent",
    color: active ? "#fff" : T.textMuted,
  });
  const title = "m-0 mb-2 text-[10px] font-bold uppercase tracking-[0.08em]";

  return (
    <>
      <p className={title} style={{ color: T.label }}>
        Apariencia
      </p>
      <div role="radiogroup" aria-label="Apariencia" className={`${segment} mb-3`} style={{ background: T.bg }}>
        {THEME_OPTS.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={theme === o.id}
            onClick={() => setTheme(o.id)}
            className={`${option} text-[13px]`}
            style={tone(theme === o.id)}
          >
            <Icon name={o.icon} size={15} />
            <span className="text-[9px] font-semibold">{o.label}</span>
          </button>
        ))}
      </div>

      <p className={title} style={{ color: T.label }}>
        Densidad
      </p>
      <div role="radiogroup" aria-label="Densidad" className={segment} style={{ background: T.bg }}>
        {DENSITY_OPTS.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={density === o.id}
            onClick={() => setDensity(o.id)}
            className={option}
            style={tone(density === o.id)}
          >
            <span className="text-[11px] font-bold">{o.short}</span>
            <span className="text-[9px] font-semibold">{o.label}</span>
          </button>
        ))}
      </div>
    </>
  );
}
