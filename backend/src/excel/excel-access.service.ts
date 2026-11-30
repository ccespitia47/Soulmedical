import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Form, FormDocument } from '../forms/form.schema';
import { Task, TaskDocument } from '../tasks/task.schema';
import { FormsService } from '../forms/forms.service';
import { UsersService } from '../users/users.service';
import { Permission, userHasPermission } from '../auth/permissions';

/** Una búsqueda permitida se recuerda 5 min (el widget busca en cada tecla). */
const ALLOW_TTL_MS = 5 * 60_000;
const MAX_CACHE = 2000;

/** ¿Algún string (recortado) dentro de `value`, a cualquier profundidad, es `target`? */
export function containsString(value: unknown, target: string): boolean {
  if (typeof value === 'string') return value.trim() === target;
  if (Array.isArray(value)) return value.some((v) => containsString(v, target));
  if (value && typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).some((v) => containsString(v, target));
  }
  return false;
}

/**
 * Decide si un usuario puede buscar en un Excel de SharePoint. El backend lo
 * lee con Files.Read.All (todo el tenant), así que no basta con estar
 * logueado: la URL tiene que estar configurada en un formulario al que el
 * usuario tiene acceso, o en una tarea activa suya. Quien edita formularios
 * puede usar cualquier URL (vista previa del constructor, igual que /headers).
 */
@Injectable()
export class ExcelAccessService {
  private readonly allowed = new Map<string, number>();

  constructor(
    @InjectModel(Form.name) private readonly formModel: Model<FormDocument>,
    @InjectModel(Task.name) private readonly taskModel: Model<TaskDocument>,
    private readonly forms: FormsService,
    private readonly users: UsersService,
  ) {}

  async assertCanSearch(url: string, user: { id: number; role?: string }): Promise<void> {
    const key = `${user.id}|${url}`;
    const until = this.allowed.get(key);
    if (until && until > Date.now()) return;

    if (!(await this.isAllowed(url, user))) {
      throw new ForbiddenException(
        'Este Excel no está configurado en ningún formulario al que tengas acceso',
      );
    }
    if (this.allowed.size >= MAX_CACHE) this.allowed.clear();
    this.allowed.set(key, Date.now() + ALLOW_TTL_MS);
  }

  private async isAllowed(url: string, user: { id: number; role?: string }): Promise<boolean> {
    const actor = await this.users.findById(Number(user.id));
    if (!actor) return false;
    if (userHasPermission(actor, Permission.FORMS_EDIT)) return true;

    const forms = await this.formModel.find({ isActive: true }, { schema: 1 }).lean();
    for (const form of forms) {
      if (!containsString(form.schema, url)) continue;
      try {
        await this.forms.assertFormAccess(String(form._id), { id: actor.id, role: actor.role });
        return true;
      } catch {
        /* sin acceso a este formulario: probar el siguiente */
      }
    }

    const email = (actor.email ?? '').trim().toLowerCase();
    const tasks = await this.taskModel
      .find(
        {
          status: { $in: ['in_progress', 'pending'] },
          $or: [
            { createdById: actor.id },
            { 'steps.recipientEmail': email },
            { 'steps.respondents.email': email },
          ],
        },
        { widgets: 1 },
      )
      .lean();
    return tasks.some((t) => containsString(t.widgets, url));
  }
}
