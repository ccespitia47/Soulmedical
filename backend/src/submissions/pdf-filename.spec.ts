import { submissionPdfFilename, uniqueFilenames, configuredPdfPattern } from './pdf-filename';

const form = {
  schema: {
    widgets: [
      { id: 'w1', type: 'text', label: 'Nombre del paciente' },
      { id: 'w2', type: 'text', label: 'Documento' },
    ],
  },
  emailTemplates: [
    { enabled: false, pdfFilename: 'viejo.pdf' },
    { enabled: true, pdfFilename: 'Consentimiento ${nombreDelPaciente} - ${documento}.pdf' },
  ],
};

describe('Nombre del PDF descargado', () => {
  it('usa el patrón configurado con los datos del envío (aunque el envío no lo guardara)', () => {
    const name = submissionPdfFilename(
      form,
      { data: { w1: 'Juan Pérez', w2: '123' }, pdfFilename: null },
      'registro.pdf',
    );
    expect(name).toBe('Consentimiento Juan Pérez - 123.pdf');
  });

  it('prefiere la notificación activa y sanea caracteres prohibidos', () => {
    expect(configuredPdfPattern(form)).toContain('${nombreDelPaciente}');
    const name = submissionPdfFilename(form, { data: { w1: 'A/B: C', w2: '1' } }, 'x.pdf');
    expect(name).toBe('Consentimiento A_B_ C - 1.pdf');
  });

  it('sin patrón: el nombre guardado al enviar, y si no, el de respaldo', () => {
    const plain = { schema: { widgets: [] }, emailTemplates: [] };
    expect(submissionPdfFilename(plain, { pdfFilename: 'guardado.pdf' }, 'r.pdf')).toBe('guardado.pdf');
    expect(submissionPdfFilename(plain, {}, 'r.pdf')).toBe('r.pdf');
  });

  it('nombres repetidos dentro del ZIP quedan únicos', () => {
    expect(uniqueFilenames(['formulario.pdf', 'Formulario.pdf', 'otro.pdf', 'formulario.pdf'])).toEqual([
      'formulario.pdf',
      'Formulario (2).pdf',
      'otro.pdf',
      'formulario (3).pdf',
    ]);
  });
});
