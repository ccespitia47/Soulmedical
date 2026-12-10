/**
 * Token liviano para pedir "renderiza esta plantilla HTML a PDF" sin importar
 * BulkPdfService (que arrastra puppeteer y rompe los specs que solo cargan
 * TasksService). SubmissionsModule lo provee con `useExisting: BulkPdfService`.
 */
export const TEMPLATE_PDF_RENDERER = 'TEMPLATE_PDF_RENDERER';

export interface TemplatePdfRenderer {
  renderTemplatePdf(input: {
    template: string;
    data: Record<string, unknown>;
    widgets: Array<{ id: string; type: string; label?: string }>;
    labeledValues?: Record<string, string>;
    extraValues?: Record<string, string>;
  }): Promise<Buffer>;
}
