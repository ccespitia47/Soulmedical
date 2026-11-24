import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards, Request } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { JwtOrApiKeyGuard } from '../auth/jwt-or-api-key.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermission } from '../auth/permissions.decorator';
import { Permission } from '../auth/permissions';
import { ProjectsService } from './projects.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';

interface AuthRequest { user: { id: number; role: string } }

// Por defecto JwtOrApiKey (lectura/edición desde MCP, Power BI, integraciones).
// Las operaciones destructivas o de asignación se restringen a JWT abajo: una
// API key fugada no debería poder borrar un proyecto o cambiar sus asignaciones.
@UseGuards(JwtOrApiKeyGuard)
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Post()
  create(@Body() dto: CreateProjectDto, @Request() req: AuthRequest) {
    return this.projectsService.create(dto, req.user.id);
  }

  @Get()
  findAll(@Request() req: AuthRequest) {
    return this.projectsService.findAll(req.user.id, req.user.role);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.projectsService.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateProjectDto, @Request() req: AuthRequest) {
    return this.projectsService.update(id, dto, req.user.id, req.user.role);
  }

  // DELETE: solo JWT. Una API key no debe poder borrar proyectos aunque sea
  // de un admin; es una operación irreversible desde una integración externa.
  @UseGuards(JwtAuthGuard)
  @Delete(':id')
  remove(@Param('id') id: string, @Request() req: AuthRequest) {
    return this.projectsService.remove(id, req.user.id, req.user.role);
  }

  // Asignaciones: solo JWT. Cambios de permisos efectivos no deberían venir
  // de una integración.
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermission(Permission.FORMS_ASSIGN)
  @Post(':id/assign')
  assignUser(@Param('id') id: string, @Body() body: { userId: number }) {
    return this.projectsService.assignUser(id, body.userId);
  }

  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermission(Permission.FORMS_ASSIGN)
  @Delete(':id/assign/:userId')
  unassignUser(@Param('id') id: string, @Param('userId') userId: string) {
    return this.projectsService.unassignUser(id, parseInt(userId));
  }

  @Get(':id/assignments')
  getAssignments(@Param('id') id: string) {
    return this.projectsService.getAssignedUsers(id);
  }
}