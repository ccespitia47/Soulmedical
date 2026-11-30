/**
 * Plantillas de correo de un formulario con la misma forma que arma el
 * frontend (useFolderStore.mapForm): ids sintéticos (`tpl-N`) para las que no
 * tienen, y el singular legacy envuelto en array (`legacy-0`) si el array está
 * vacío. Lo usan las tareas (snapshot) y las notificaciones de formularios.
 */
export function snapshotEmailTemplates(form: {
  emailTemplate?: Record<string, unknown> | null;
  emailTemplates?: Record<string, unknown>[] | null;
}): Record<string, unknown>[] {
  const list = form.emailTemplates ?? [];
  if (list.length > 0) {
    return list.map((t, i) => ({ ...t, id: t.id ?? `tpl-${i}` }));
  }
  const single = form.emailTemplate;
  return single ? [{ ...single, id: single.id ?? 'legacy-0' }] : [];
}
