import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { User } from '../users/user.entity';

/**
 * Suscripción Web Push de un navegador/dispositivo. Un usuario puede tener
 * varias (celular, PC del trabajo, tablet). El `endpoint` es la URL del
 * servicio push del navegador (FCM, Apple, Mozilla, Windows) y es único por
 * dispositivo; `p256dh` y `auth` son las llaves con las que web-push cifra
 * el mensaje para ese navegador.
 */
@Entity('push_subscriptions')
export class PushSubscription {
  @PrimaryGeneratedColumn()
  id: number;

  @Index()
  @Column({ type: 'integer' })
  userId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user?: User;

  @Column({ type: 'text', unique: true })
  endpoint: string;

  @Column({ type: 'varchar', length: 256 })
  p256dh: string;

  @Column({ type: 'varchar', length: 256 })
  auth: string;

  @CreateDateColumn()
  createdAt: Date;
}
