import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PushSubscription } from './push-subscription.entity';
import { User } from '../users/user.entity';
import { PushService } from './push.service';
import { PushController } from './push.controller';

/**
 * Notificaciones Web Push (app instalada). Usa el repositorio de User
 * directamente (solo para buscar por email) para no depender de UsersModule
 * y no sumar otro ciclo de forwardRef.
 */
@Module({
  imports: [TypeOrmModule.forFeature([PushSubscription, User])],
  providers: [PushService],
  controllers: [PushController],
  exports: [PushService],
})
export class PushModule {}
