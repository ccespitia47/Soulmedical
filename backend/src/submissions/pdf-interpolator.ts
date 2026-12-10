import { FilesService } from '../files/files.service';

type Widget = { id: string; type: string; label?: string };

type Input = {
  template: string;
  data: Record<string, unknown>;
  widgets: Widget[];
  filesService: FilesService;
  // Valores del sistema por clave exacta (p. ej. { serialNumber: '12' }).
  // Tienen prioridad sobre los widgets.
  extraValues?: Record<string, string>;
  // Respaldo por clave exacta (camelCase/legacy de buildPlaceholderValues)
  // para claves que no son el slug del label. Recibe el mismo tratamiento
  // que un valor de widget (imágenes gridfs/data-URL, escape HTML).
  labeledValues?: Record<string, string>;
};

const GRIDFS_PREFIX = 'gridfs:';
const IMG_STYLE =
  'max-height:80px;max-width:100%;object-fit:contain;display:block;';
// Data-URL de imagen bien formada: mime image/* + base64. Cualquier cosa fuera
// de este shape se rechaza para prevenir attribute-injection en el HTML que
// se le pasa a Puppeteer.
const DATA_URL_IMG_RE = /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i;
const IMG_MIME_RE = /^image\/[a-z0-9.+-]+$/i;
const PLACEHOLDER_IMG_UNAVAILABLE =
  '<span style="color:#999">[imagen no disponible]</span>';

function escapeHtml(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function slugLabel(label: string): string {
  return label.toLowerCase().replace(/\s+/g, '').replace(/[^a-z0-9]/gi, '');
}

/**
 * Combina el template HTML (con placeholders `${slug}`) + los datos del envío
 * (`widgetId → value`) + resolución de referencias `gridfs:<id>` → data-URL,
 * y devuelve el HTML listo para enviar a Puppeteer.
 */
export async function interpolatePdfTemplate(input: Input): Promise<string> {
  const { template, data, widgets, filesService, extraValues = {}, labeledValues = {} } = input;

  // Mapa slug(label) → widgetId para expandir ${paciente} → data[widgetId]
  const bySlug = new Map<string, Widget>();
  for (const w of widgets) {
    if (w.label) bySlug.set(slugLabel(w.label), w);
  }

  // Resolver cada placeholder (async por gridfs)
  const parts: Array<string | Promise<string>> = [];
  let last = 0;
  const re = /\$\{([^}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(template))) {
    parts.push(template.slice(last, match.index));
    const key = match[1];
    parts.push(
      Object.prototype.hasOwnProperty.call(extraValues, key)
        ? escapeHtml(extraValues[key])
        : resolveValue(key, data, bySlug, filesService, labeledValues),
    );
    last = re.lastIndex;
  }
  parts.push(template.slice(last));

  const resolved = await Promise.all(parts.map(async (p) => await p));
  return resolved.join('');
}

async function resolveValue(
  key: string,
  data: Record<string, unknown>,
  bySlug: Map<string, Widget>,
  filesService: FilesService,
  labeledValues: Record<string, string> = {},
): Promise<string> {
  const widget = bySlug.get(key);
  const value = widget
    ? data[widget.id]
    : Object.prototype.hasOwnProperty.call(labeledValues, key)
      ? labeledValues[key]
      : undefined;
  if (value == null) return '';
  const str = typeof value === 'string' ? value : JSON.stringify(value);

  if (str.startsWith('data:image/')) {
    // Solo aceptamos data-URLs que cumplen exactamente el shape esperado.
    // Cualquier char fuera (comilla, tag, etc.) escaparía del atributo src.
    if (!DATA_URL_IMG_RE.test(str)) return PLACEHOLDER_IMG_UNAVAILABLE;
    return `<img src="${str}" style="${IMG_STYLE}">`;
  }

  if (str.startsWith(GRIDFS_PREFIX)) {
    const fileId = str.slice(GRIDFS_PREFIX.length);
    try {
      const { buffer, contentType } = await filesService.download(fileId);
      // Sanitizar el contentType: solo mime image/* bien formado. Si el
      // metadato guardado en GridFS trae basura, fallback a image/png.
      const safeMime = IMG_MIME_RE.test(contentType) ? contentType : 'image/png';
      const b64 = buffer.toString('base64');
      return `<img src="data:${safeMime};base64,${b64}" style="${IMG_STYLE}">`;
    } catch {
      return PLACEHOLDER_IMG_UNAVAILABLE;
    }
  }

  // Convierte \n a <br/> DESPUÉS de escapar. Si el value venía con <br/>
  // literal del usuario, escapeHtml ya lo convirtió a &lt;br/&gt; y esta
  // sustitución no lo toca (solo actúa sobre newlines reales). Aplicar
  // transversalmente a todos los widgets es inocuo — valores sin \n no cambian.
  return escapeHtml(str).replace(/\n/g, '<br/>');
}
