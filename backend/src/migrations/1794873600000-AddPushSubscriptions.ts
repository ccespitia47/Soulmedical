import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Tabla de suscripciones Web Push (notificaciones de la app instalada).
 * Una fila por navegador/dispositivo; se borra en cascada con el usuario.
 * Idempotente (IF NOT EXISTS) como el resto de migraciones del proyecto.
 */
export class AddPushSubscriptions1794873600000 implements MigrationInterface {
  name = 'AddPushSubscriptions1794873600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "push_subscriptions" (
        "id" SERIAL PRIMARY KEY,
        "userId" INTEGER NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
        "endpoint" TEXT NOT NULL UNIQUE,
        "p256dh" VARCHAR(256) NOT NULL,
        "auth" VARCHAR(256) NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_push_subscriptions_userId" ON "push_subscriptions" ("userId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "push_subscriptions"`);
  }
}
