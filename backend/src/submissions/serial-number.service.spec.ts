import { SerialNumberService } from './serial-number.service';

/** Contador en memoria que imita form_counters ($inc / $setOnInsert). */
function build(opts: { existingSubmissions?: number; maxSerial?: number | null; counter?: number } = {}) {
  const counters = new Map<string, number>();
  if (opts.counter !== undefined) counters.set('f1', opts.counter);

  const counterModel = {
    exists: jest.fn(async ({ _id }: { _id: string }) => (counters.has(_id) ? { _id } : null)),
    updateOne: jest.fn(async ({ _id }: { _id: string }, upd: { $setOnInsert: { seq: number } }) => {
      if (!counters.has(_id)) counters.set(_id, upd.$setOnInsert.seq);
    }),
    findOneAndUpdate: jest.fn(({ _id }: { _id: string }) => ({
      lean: async () => {
        counters.set(_id, (counters.get(_id) ?? 0) + 1);
        return { _id, seq: counters.get(_id) };
      },
    })),
  };
  const submissionModel = {
    countDocuments: jest.fn(async () => opts.existingSubmissions ?? 0),
    findOne: jest.fn(() => ({
      sort: () => ({
        select: () => ({
          lean: async () => (opts.maxSerial ? { serialNumber: opts.maxSerial } : null),
        }),
      }),
    })),
  };
  const service = new SerialNumberService(counterModel as never, submissionModel as never);
  return { service, counters };
}

describe('SerialNumberService', () => {
  it('formulario nuevo: empieza en 1 y sigue 2, 3', async () => {
    const { service } = build();
    await expect(service.next('f1')).resolves.toBe(1);
    await expect(service.next('f1')).resolves.toBe(2);
    await expect(service.next('f1')).resolves.toBe(3);
  });

  it('formulario con registros viejos sin numerar: sigue después de ellos', async () => {
    // 5 registros viejos (incluidos eliminados): el backfill les da 1..5.
    const { service } = build({ existingSubmissions: 5 });
    await expect(service.next('f1')).resolves.toBe(6);
  });

  it('nunca reutiliza: usa el mayor entre registros existentes y el último número', async () => {
    const { service } = build({ existingSubmissions: 3, maxSerial: 8 });
    await expect(service.next('f1')).resolves.toBe(9);
  });

  it('con contador existente solo incrementa (un eliminado deja su salto)', async () => {
    // Registros 1..3, se eliminó el 3 (soft delete): el contador sigue en 3.
    const { service } = build({ counter: 3, existingSubmissions: 3 });
    await expect(service.next('f1')).resolves.toBe(4);
  });
});
