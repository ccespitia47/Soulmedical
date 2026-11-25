import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * - `tokenVersion`: invalida las sesiones abiertas de un usuario al cambiar
 *   su contraseña, desactivarlo, eliminarlo o reiniciar su 2FA.
 * - `totpLastStep`: último time-step TOTP aceptado, para que el mismo código
 *   no se pueda reutilizar.
 *
 * Idempotente (IF NOT EXISTS), igual que AddUserSoftDelete.
 */
export class AddUserTokenVersionAndTotpLastStep1795564800000 implements MigrationInterface {
  name = 'AddUserTokenVersionAndTotpLastStep1795564800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "totpLastStep" INTEGER NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "totpLastStep"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "tokenVersion"`);
  }
}
