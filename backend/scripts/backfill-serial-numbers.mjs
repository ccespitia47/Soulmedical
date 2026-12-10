// ============================================================================
// Numera los registros existentes con `serialNumber` (consecutivo por
// formulario) y deja el contador de cada formulario en el último número.
//
// Uso (desde backend/):
//   node scripts/backfill-serial-numbers.mjs           -> SIMULACIÓN, no escribe
//   node scripts/backfill-serial-numbers.mjs --apply   -> aplica los cambios
//
// Reglas:
// - Por formulario, del envío más antiguo (1) al más reciente (submittedAt).
// - Los registros eliminados (deletedAt) también reciben número: quedan en la
//   base como traza y su número no se reutiliza.
// - Idempotente: solo toca registros que aún no tienen número y nunca cambia
//   uno ya asignado. Se puede correr varias veces (p. ej. tras re-migrar datos).
// - Si ya hay números asignados (registros nuevos), los viejos ocupan los
//   números libres desde 1 sin chocar con ellos.
// ============================================================================
import 'dotenv/config';
import mongoose from 'mongoose';

const APPLY = process.argv.includes('--apply');
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/soulformsdb';

await mongoose.connect(MONGO_URI);
const db = mongoose.connection.db;
const submissions = db.collection('form_submissions');
const counters = db.collection('form_counters');

console.log(APPLY ? '>>> MODO APLICAR: se escribirán cambios' : '>>> SIMULACIÓN: no se escribe nada (usa --apply)');

const formIds = await submissions.distinct('formId');
let totalAssigned = 0;
let formsTouched = 0;

for (const formId of formIds) {
  const pending = await submissions
    .find({ formId, $or: [{ serialNumber: null }, { serialNumber: { $exists: false } }] })
    .project({ _id: 1, submittedAt: 1 })
    .sort({ submittedAt: 1, _id: 1 })
    .toArray();

  const used = new Set(
    (await submissions
      .find({ formId, serialNumber: { $type: 'number' } })
      .project({ serialNumber: 1 })
      .toArray()).map((d) => d.serialNumber),
  );

  const ops = [];
  let n = 0;
  for (const doc of pending) {
    do { n++; } while (used.has(n));
    used.add(n);
    ops.push({
      updateOne: {
        // Solo si sigue sin número: nunca pisa uno asignado en paralelo.
        filter: { _id: doc._id, $or: [{ serialNumber: null }, { serialNumber: { $exists: false } }] },
        update: { $set: { serialNumber: n } },
      },
    });
  }

  const maxSerial = used.size ? Math.max(...used) : 0;
  const counter = await counters.findOne({ _id: formId });
  const seq = Math.max(counter?.seq ?? 0, maxSerial);

  if (ops.length > 0 || (counter?.seq ?? -1) !== seq) {
    formsTouched++;
    totalAssigned += ops.length;
    console.log(
      `${formId}  a numerar: ${String(ops.length).padStart(4)}  ` +
      `último número: ${String(maxSerial).padStart(4)}  contador: ${counter?.seq ?? '(nuevo)'} -> ${seq}`,
    );
    if (APPLY) {
      if (ops.length) await submissions.bulkWrite(ops, { ordered: true });
      // $max: el contador nunca baja, aunque el backend haya avanzado mientras tanto.
      await counters.updateOne({ _id: formId }, { $max: { seq } }, { upsert: true });
    }
  }
}

console.log(`\nFormularios con cambios: ${formsTouched} de ${formIds.length}`);
console.log(`Registros ${APPLY ? 'numerados' : 'por numerar'}: ${totalAssigned}`);

if (APPLY) {
  const sinNumero = await submissions.countDocuments({
    $or: [{ serialNumber: null }, { serialNumber: { $exists: false } }],
  });
  console.log(`Registros que quedan sin número: ${sinNumero} (debe ser 0)`);
}

await mongoose.disconnect();
