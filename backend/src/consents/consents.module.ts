import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FormsModule } from '../forms/forms.module';
import { UsersModule } from '../users/users.module';
import { FilesModule } from '../files/files.module';
import { AdminAuditModule } from '../admin-audit/admin-audit.module';
import { EmailModule } from '../email/email.module';
import { ConsentsSeeder } from './consents.seeder';
import { ConsentsService } from './consents.service';
import { ConsentValidationService } from './consent-validation.service';
import { ConsentsController } from './consents.controller';
import { ConsentNotifyService } from './consent-notify.service';
import { ConsentRecord, ConsentRecordSchema } from './consent-record.schema';

@Module({
  imports: [
    FormsModule,
    UsersModule,
    FilesModule,
    AdminAuditModule,
    EmailModule,
    MongooseModule.forFeature([
      { name: ConsentRecord.name, schema: ConsentRecordSchema },
    ]),
  ],
  controllers: [ConsentsController],
  providers: [ConsentsSeeder, ConsentsService, ConsentValidationService, ConsentNotifyService],
})
export class ConsentsModule {}
