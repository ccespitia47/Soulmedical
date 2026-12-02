import {
  Body,
  Controller,
  HttpException,
  InternalServerErrorException,
  Logger,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermission } from '../auth/permissions.decorator';
import { Permission } from '../auth/permissions';
import { ReportsService } from './reports.service';
import { parseSubmissionFilters } from './submission-filters';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('forms')
export class ReportsController {
  private readonly logger = new Logger(ReportsController.name);

  constructor(private readonly reportsService: ReportsService) {}

  /**
   * Solicita el reporte de envíos del formulario. El backend genera el .xlsx,
   * lo cifra con OOXML AES-256 (contraseña = documentNumber del usuario),
   * guarda el blob en Mongo con TTL 2 min, y envía por correo un enlace
   * único de descarga que requiere autenticación + 2FA para consumirse.
   *
   * El archivo NUNCA viaja adjunto por correo. La única forma de obtenerlo
   * es abriendo el enlace desde la app autenticada y superando 2FA.
   */
  @RequirePermission(Permission.REPORTS_VIEW)
  @Post(':formId/submissions/export-email')
  async requestReportByEmail(
    @Param('formId') formId: string,
    @Body() body: { fieldIds: string[]; from?: string; to?: string; q?: string },
    @Req() req: { user: { id: number } },
  ) {
    try {
      return await this.reportsService.exportSubmissionsAndEmail(
        Number(req.user.id),
        formId,
        Array.isArray(body?.fieldIds) ? body.fieldIds : [],
        // Filtros de la tabla: el Excel trae los registros que se ven.
        parseSubmissionFilters(body),
      );
    } catch (err) {
      // Re-lanzamos errores HTTP conocidos (403 sin documento, 404 form
      // inexistente, etc.) sin envolverlos: ya tienen mensaje amigable.
      if (err instanceof HttpException) throw err;
      // Cualquier otro error (excel/zip/graph) lo logueamos y devolvemos su
      // mensaje real al cliente para poder diagnosticar en el navegador.
      const message = err instanceof Error ? err.message : String(err);
      const stack = err instanceof Error ? err.stack : undefined;
      this.logger.error(
        `[requestReportByEmail] userId=${req.user.id} formId=${formId} error=${message}`,
        stack,
      );
      throw new InternalServerErrorException(
        `Error generando el reporte: ${message}`,
      );
    }
  }

  /**
   * Reporte Excel acotado a los registros de una tarea. Mismo mecanismo seguro
   * (cifrado + enlace único con 2FA). Sin fieldIds exporta todas las columnas.
   */
  @RequirePermission(Permission.REPORTS_VIEW)
  @Post(':formId/tasks/:taskId/export-email')
  async requestTaskReportByEmail(
    @Param('formId') formId: string,
    @Param('taskId') taskId: string,
    @Body() body: { fieldIds?: string[] },
    @Req() req: { user: { id: number } },
  ) {
    try {
      return await this.reportsService.exportTaskSubmissionsAndEmail(
        Number(req.user.id),
        formId,
        taskId,
        Array.isArray(body?.fieldIds) ? body.fieldIds : [],
      );
    } catch (err) {
      if (err instanceof HttpException) throw err;
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(
        `[requestTaskReportByEmail] userId=${req.user.id} formId=${formId} taskId=${taskId} error=${message}`,
        err instanceof Error ? err.stack : undefined,
      );
      throw new InternalServerErrorException(
        `Error generando el reporte: ${message}`,
      );
    }
  }
}
