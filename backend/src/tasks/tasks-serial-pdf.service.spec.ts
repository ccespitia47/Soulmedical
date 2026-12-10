import { TasksService } from './tasks.service';

// `${serialNumber}` en los adjuntos de una tarea (applySerialToAttachments):
// TaskPage arma los PDF antes de que exista el registro, así que el servidor
// los regenera o renombra solo cuando la plantilla usa el número.
describe('TasksService · ${serialNumber} en PDF de tareas', () => {
  const widgets = [{ id: 'w1', type: 'text', label: 'Paciente' }];
  const clientPdf = { name: 'cliente.pdf', contentType: 'application/pdf', contentBytes: 'QQ==', templateId: 't1' };

  function build(renderFails = false) {
    const forms = { findOne: jest.fn(async () => ({ schema: { widgets } })) };
    const bulkPdf = {
      renderTemplatePdf: jest.fn(async (input: { template: string; extraValues?: Record<string, string> }) => {
        if (renderFails) throw new Error('puppeteer caído');
        return Buffer.from(`PDF:${input.template}:${input.extraValues?.serialNumber}`);
      }),
    };
    const svc = new TasksService(
      {} as never,
      {} as never,
      {} as never,
      forms as never,
      {} as never,
      undefined,
      bulkPdf as never,
    );
    const apply = (template: Record<string, unknown>, extras: Record<string, string>) =>
      (svc as unknown as {
        applySerialToAttachments: (...a: unknown[]) => Promise<Array<{ name: string; contentBytes: string }>>;
      }).applySerialToAttachments({ _id: 'task1', formId: 'f1' }, template, [clientPdf], { w1: 'Ana' }, extras);
    return { apply, bulkPdf };
  }

  it('plantilla sin ${serialNumber}: deja el PDF del navegador tal cual', async () => {
    const { apply, bulkPdf } = build();
    const out = await apply({ id: 't1', attachPDF: true, pdfTemplate: '<p>${paciente}</p>' }, { serialNumber: '5' });
    expect(out).toEqual([clientPdf]);
    expect(bulkPdf.renderTemplatePdf).not.toHaveBeenCalled();
  });

  it('plantilla HTML con ${serialNumber}: regenera el PDF en el servidor con el número', async () => {
    const { apply } = build();
    const out = await apply(
      { id: 't1', attachPDF: true, pdfTemplate: '<p>N° ${serialNumber}</p>', pdfFilename: 'Registro ${serialNumber} ${paciente}' },
      { serialNumber: '5' },
    );
    expect(out).toHaveLength(1);
    expect(out[0].name).toBe('Registro 5 Ana.pdf');
    expect(Buffer.from(out[0].contentBytes, 'base64').toString()).toBe('PDF:<p>N° ${serialNumber}</p>:5');
  });

  it('solo el nombre usa ${serialNumber}: renombra sin regenerar', async () => {
    const { apply, bulkPdf } = build();
    const out = await apply(
      { id: 't1', attachPDF: true, pdfTemplate: '<p>${paciente}</p>', pdfFilename: 'Reg-${serialNumber}' },
      { serialNumber: '9' },
    );
    expect(bulkPdf.renderTemplatePdf).not.toHaveBeenCalled();
    expect(out).toEqual([{ ...clientPdf, name: 'Reg-9.pdf' }]);
  });

  it('si regenerar falla, se envía el PDF del navegador (no se pierde el adjunto)', async () => {
    const { apply } = build(true);
    const out = await apply({ id: 't1', attachPDF: true, pdfTemplate: '<p>${serialNumber}</p>' }, { serialNumber: '5' });
    expect(out).toEqual([clientPdf]);
  });

  it('sin número asignado no toca nada', async () => {
    const { apply, bulkPdf } = build();
    const out = await apply({ id: 't1', attachPDF: true, pdfTemplate: '<p>${serialNumber}</p>' }, {});
    expect(out).toEqual([clientPdf]);
    expect(bulkPdf.renderTemplatePdf).not.toHaveBeenCalled();
  });
});
