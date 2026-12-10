import { accentInsensitivePattern, foldText } from './accent-insensitive';
import { SubmissionsService } from '../submissions/submissions.service';

const matches = (query: string, text: string) =>
  new RegExp(accentInsensitivePattern(query), 'i').test(text);

describe('Búsqueda sin tildes', () => {
  it('foldText quita tildes, ñ y mayúsculas', () => {
    expect(foldText('Bogotá D.C.')).toBe('bogota d.c.');
    expect(foldText('NÚÑEZ')).toBe('nunez');
  });

  it('el patrón encuentra el texto con o sin tildes, en cualquier dirección', () => {
    expect(matches('Bogota', 'Bogotá')).toBe(true);
    expect(matches('bogotá', 'BOGOTA')).toBe(true);
    expect(matches('nunez', 'Pedro Núñez')).toBe(true);
    expect(matches('medellin', 'Bogotá')).toBe(false);
  });

  it('el input del usuario sigue siendo texto literal (sin regex injection)', () => {
    expect(matches('a.c', 'abc')).toBe(false);
    expect(matches('a.c', 'a.c')).toBe(true);
    expect(matches('(.*)+', 'cualquier cosa')).toBe(false);
  });
});

describe('SubmissionsService.searchSubmissions sin tildes', () => {
  function build(rows: Record<string, unknown>[]) {
    type Chain = { sort: jest.Mock; limit: jest.Mock; select: jest.Mock };
    const chain: Chain = {
      sort: jest.fn((): Chain => chain),
      limit: jest.fn((): Chain => chain),
      select: jest.fn(async () => rows.map((data) => ({ data }))),
    };
    const model = { find: jest.fn(() => chain) };
    const service = new SubmissionsService(model as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    return { service, model };
  }

  it('con campos buscables manda a Mongo un patrón que acepta tildes', async () => {
    const { service, model } = build([]);
    await service.searchSubmissions('f1', 'Bogota', ['ciudad']);
    const filter = (model.find.mock.calls[0] as unknown[])[0] as { $or: Record<string, { $regex: string }>[] };
    const pattern = filter.$or[0]['data.ciudad'].$regex;
    expect(new RegExp(pattern, 'i').test('Bogotá')).toBe(true);
  });

  it('sin campos buscables filtra en memoria sin tildes', async () => {
    const { service } = build([{ ciudad: 'Bogotá' }, { ciudad: 'Cali' }]);
    const out = await service.searchSubmissions('f1', 'bogota', []);
    expect(out.results).toEqual([{ ciudad: 'Bogotá' }]);
  });
});
