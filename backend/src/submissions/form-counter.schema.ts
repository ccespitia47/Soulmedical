import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type FormCounterDocument = HydratedDocument<FormCounter>;

/**
 * Último `serialNumber` entregado por formulario (`_id` = formId).
 *
 * Solo sube, nunca baja: si se elimina un registro (soft delete) su número
 * no se reutiliza, el siguiente envío toma `seq + 1`. Ver SerialNumberService.
 */
@Schema({ collection: 'form_counters', versionKey: false })
export class FormCounter {
  @Prop({ type: String, required: true })
  _id: string;

  @Prop({ type: Number, required: true, default: 0 })
  seq: number;
}

export const FormCounterSchema = SchemaFactory.createForClass(FormCounter);
