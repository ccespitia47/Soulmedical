import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  UnauthorizedException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ApiKeyGuard } from '../auth/api-key.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermission } from '../auth/permissions.decorator';
import { Permission } from '../auth/permissions';
import { SubmissionsService } from './submissions.service';
import { PlanningService } from './planning.service';
import { CreateSubmissionDto } from './dto/create-submission.dto';
import { FormsService } from '../forms/forms.service';

interface OptionalAuthRequest { user?: { id: number; role?: string } }
interface AuthRequest { user: { id: number; role?: string } }

/** Tope de filas por página en los listados de envíos. */
const MAX_PAGE_SIZE = 200;
function pageArgs(page: string, limit: string): [number, number] {
  const p = Math.max(1, parseInt(page, 10) || 1);
  const l = Math.min(MAX_PAGE_SIZE, Math.max(1, parseInt(limit, 10) || 50));
  return [p, l];
}

@Controller('')
export class SubmissionsController {
  constructor(
    private readonly submissionsService: SubmissionsService,
    private readonly planningService: PlanningService,
    private readonly formsService: FormsService,
  ) {}

  /**
   * Devuelve las actividades que el usuario logueado planeó y aún no ha
   * cumplido. El widget `pending_activity` del formulario de Cumplimiento
   * llama a este endpoint al montarse. Montado ANTES de `submissions/:id`
   * y de `forms/:formId/*` para que ninguna ruta parametrizada se lo coma.
   */
  @UseGuards(JwtAuthGuard)
  @Get('planning/pending')
  findPendingActivities(
    @Request() req: OptionalAuthRequest,
    @Query('planningFormId') planningFormId: string,
    @Query('subformWidgetId') subformWidgetId: string,
  ) {
    const user = req.user;
    if (!user) throw new UnauthorizedException('Usuario no autenticado');
    if (!planningFormId || !subformWidgetId) return [];
    return this.planningService.findPending(
      user.id,
      planningFormId,
      subformWidgetId,
    );
  }

  // Solo usuarios con sesión y acceso al formulario. Los anónimos envían por
  // POST /forms/public/:id/submit (formularios públicos) o por los enlaces de
  // tarea; esta ruta aceptaba envíos anónimos a cualquier formulario.
  @UseGuards(JwtAuthGuard)
  @Post('forms/:formId/submit')
  async submit(
    @Param('formId') formId: string,
    @Body() dto: CreateSubmissionDto,
    @Request() req: AuthRequest,
  ) {
    await this.formsService.assertFormAccess(formId, req.user);
    return this.submissionsService.submit(formId, dto, req.user.id);
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermission(Permission.REPORTS_VIEW)
  @Get('forms/:formId/submissions')
  async findByForm(
    @Param('formId') formId: string,
    @Request() req: AuthRequest,
    @Query('page') page = '1',
    @Query('limit') limit = '50',
  ) {
    await this.formsService.assertFormAccess(formId, req.user);
    return this.submissionsService.findByForm(formId, ...pageArgs(page, limit));
  }

  // Envíos hechos por el usuario logueado (vista "Enviados")
  @UseGuards(JwtAuthGuard)
  @Get('submissions/mine/list')
  findMine(
    @Request() req: OptionalAuthRequest,
    @Query('page') page = '1',
    @Query('limit') limit = '50',
  ) {
    const user = req.user;
    if (!user) throw new UnauthorizedException('Usuario no autenticado');
    return this.submissionsService.findByUser(user.id, ...pageArgs(page, limit));
  }

  // Endpoint para Power BI y herramientas externas — usa X-Api-Key
  @UseGuards(ApiKeyGuard)
  @Get('forms/:formId/submissions/export')
  exportByForm(
    @Param('formId') formId: string,
    @Query('page') page = '0',
    @Query('limit') limit = '100',
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.submissionsService.exportByForm(
      formId,
      parseInt(page),
      parseInt(limit),
      from,
      to,
    );
  }

  // El autor ve su envío; los demás necesitan REPORTS_VIEW y acceso al
  // formulario. (GET /submissions, que listaba TODOS los envíos a cualquier
  // usuario con sesión, se eliminó: el frontend no lo usaba.)
  @UseGuards(JwtAuthGuard)
  @Get('submissions/:id')
  findOne(@Param('id') id: string, @Request() req: AuthRequest) {
    return this.submissionsService.findOneForUser(id, req.user);
  }
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermission(Permission.REPORTS_VIEW)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('forms/:formId/submissions/search')
  async searchSubmissions(
    @Param('formId') formId: string,
    @Query('q') q: string,
    @Query('fields') fields: string,
    @Query('limit') limit = '20',
  ) {
    return this.submissionsService.searchSubmissions(
      formId,
      q ?? '',
      fields ? fields.split(',') : [],
      parseInt(limit) || 20,
    );
  }
}
