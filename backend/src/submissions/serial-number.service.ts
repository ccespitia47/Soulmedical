import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { FormCounter, FormCounterDocument } from './form-counter.schema';
import { FormSubmission, FormSubmissionDocument } from './form-submission.schema';

/**
 * Consecutivo por formulario (`serialNumber`): 1, 2, 3... en orden de envío.
 *
 * - Atómico: `$inc` sobre `form_counters`, así dos envíos simultáneos nunca
 *   reciben el mismo número (además hay índice único formId+serialNumber).
 * - Sin reutilización: el contador solo sube. Un registro eliminado (soft
 *   delete) conserva su número y deja el salto.
 * - Si un guardado falla después de reservar el número, ese número queda sin
 *   usar (salto). Es aceptable: lo importante es no repetir.
 */
@Injectable()
export class SerialNumberService {
  constructor(
    @InjectModel(FormCounter.name)
    private readonly counterModel: Model<FormCounterDocument>,
    @InjectModel(FormSubmission.name)
    private readonly submissionModel: Model<FormSubmissionDocument>,
  ) {}

  async next(formId: string): Promise<number> {
    await this.ensureCounter(formId);
    const counter = await this.counterModel
      .findOneAndUpdate({ _id: formId }, { $inc: { seq: 1 } }, { new: true })
      .lean();
    return counter!.seq;
  }

  /**
   * Primer envío de un formulario sin contador: arranca en la cantidad de
   * registros que ya tenga (incluidos eliminados). Así, si el formulario
   * tenía registros viejos aún sin numerar, el script de backfill les da
   * 1..N y los nuevos siguen en N+1 sin chocar.
   */
  private async ensureCounter(formId: string): Promise<void> {
    const exists = await this.counterModel.exists({ _id: formId });
    if (exists) return;
    const [existing, maxDoc] = await Promise.all([
      this.submissionModel.countDocuments({ formId }),
      this.submissionModel
        .findOne({ formId, serialNumber: { $gte: 1 } })
        .sort({ serialNumber: -1 })
        .select({ serialNumber: 1 })
        .lean(),
    ]);
    const start = Math.max(existing, maxDoc?.serialNumber ?? 0);
    try {
      await this.counterModel.updateOne(
        { _id: formId },
        { $setOnInsert: { seq: start } },
        { upsert: true },
      );
    } catch (err) {
      // Dos primeros envíos simultáneos: el otro ya creó el contador.
      if ((err as { code?: number }).code !== 11000) throw err;
    }
  }
}
