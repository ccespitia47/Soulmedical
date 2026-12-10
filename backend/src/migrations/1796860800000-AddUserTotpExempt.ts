import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * - `totpExempt`: excepción al 2FA obligatorio para una cuenta de integración.
 *   Por defecto false para todos; se activa a mano en la BD para el usuario
 *   que lo necesite.
 *
 * Idempotente (IF NOT EXISTS), igual que AddUserTokenVersionAndTotpLastStep.
 */
export class AddUserTotpExempt1796860800000 implements MigrationInterface {
  name = 'AddUserTotpExempt1796860800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "totpExempt" BOOLEAN NOT NULL DEFAULT false`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "totpExempt"`);
  }
}
