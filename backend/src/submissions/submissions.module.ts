import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FormSubmission, FormSubmissionSchema } from './form-submission.schema';
import { FormCounter, FormCounterSchema } from './form-counter.schema';
import { SerialNumberService } from './serial-number.service';
import { TEMPLATE_PDF_RENDERER } from './template-pdf-renderer';
import { SubmissionsService } from './submissions.service';
import { SubmissionsController } from './submissions.controller';
import { SubmissionUploadsController } from './submission-uploads.controller';
import { RecordsController } from './records.controller';
import { RecordsService } from './records.service';
import { PdfRendererService } from './pdf-renderer.service';
import { BulkPdfService } from './bulk-pdf.service';
import { PlanningService } from './planning.service';
import { ActivityReportService } from './activity-report.service';
import { FormsModule } from '../forms/forms.module';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { ApiKeyGuard } from '../auth/api-key.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { FilesModule } from '../files/files.module';
import { UsersModule } from '../users/users.module';
import { AdminAuditModule } from '../admin-audit/admin-audit.module';
import { EmailModule } from '../email/email.module';
import { ReportsModule } from '../reports/reports.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: FormSubmission.name, schema: FormSubmissionSchema },
      { name: FormCounter.name, schema: FormCounterSchema },
    ]),
    FormsModule,
    ApiKeysModule,
    FilesModule,
    UsersModule,
    AdminAuditModule,
    EmailModule,
    // ReportsModule exporta SecureDownloadsService (necesario para guardar el
    // ZIP de BulkPdfService). ReportsModule a su vez importa SubmissionsModule
    // (para SubmissionsService) -> dependencia circular entre ambos módulos,
    // resuelta con forwardRef() en los dos lados.
    forwardRef(() => ReportsModule),
  ],
  controllers: [SubmissionsController, SubmissionUploadsController, RecordsController],
  providers: [
    SubmissionsService,
    SerialNumberService,
    RecordsService,
    PdfRendererService,
    BulkPdfService,
    { provide: TEMPLATE_PDF_RENDERER, useExisting: BulkPdfService },
    PlanningService,
    ActivityReportService,
    ApiKeyGuard,
    PermissionsGuard,
  ],
  // BulkPdfService se exporta además de SubmissionsService: TasksController
  // (módulo distinto) lo inyecta para el endpoint POST /tasks/:id/bulk-pdf.
  exports: [SubmissionsService, BulkPdfService, ActivityReportService, TEMPLATE_PDF_RENDERER],
})
export class SubmissionsModule {}