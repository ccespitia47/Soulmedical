/** Instructivo de 3 pasos para instalar en iPhone/iPad (Safari no tiene botón nativo). */
export default function IosInstallSteps() {
  const steps = [
    <>Abre esta página en <strong>Safari</strong> y toca el botón <strong>Compartir</strong> (cuadro con flecha ⬆️).</>,
    <>Elige <strong>«Agregar a inicio»</strong>.</>,
    <>Toca <strong>Agregar</strong> y abre SoulForms desde el ícono nuevo.</>,
  ];
  return (
    <>
      <ol className="m-0 mb-3 list-none space-y-2 p-0">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-2.5 text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300">
            <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-[#00c2a8] text-[11px] font-bold text-white">
              {i + 1}
            </span>
            <span>{s}</span>
          </li>
        ))}
      </ol>
      <p className="m-0 text-[11.5px] text-slate-500 dark:text-slate-400">
        En iPhone las notificaciones solo funcionan con la app instalada (iOS 16.4 o superior).
      </p>
    </>
  );
}
