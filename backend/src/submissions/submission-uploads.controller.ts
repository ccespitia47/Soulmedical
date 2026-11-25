import {
  BadRequestException,
  Controller,
  Delete,
  ForbiddenException,
  Headers,
  HttpCode,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { FilesService } from '../files/files.service';
import { SubmissionsService } from './submissions.service';
import {
  DELETE_WINDOW_MS,
  isBlockedUpload,
  isValidDeleteToken,
  signDeleteToken,
} from './upload-guard';

// Shape mínimo de Multer.File que consumimos aquí. Evita depender de
// `@types/multer` (no instalado). Multer runtime viene con
// @nestjs/platform-express, así que los campos existen en tiempo real.
type UploadedMulterFile = {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname?: string;
};

// Cap generoso pero no infinito: 200 MB cubre videos de tramo largo en
// calidad media sin exponer el bucket a subidas absurdas. El bucket es el
// mismo `submission_files` que ya usan signature/photo.
const MAX_BYTES = 200 * 1024 * 1024;

@Controller('submissions/uploads')
export class SubmissionUploadsController {
  constructor(
    private readonly files: FilesService,
    private readonly submissions: SubmissionsService,
  ) {}

  /**
   * Subida pública para widgets `file`/`video` en formularios que puede
   * responder un usuario NO autenticado (public forms, task share links).
   * Devuelve el fileId — el widget lo guarda como `gridfs:<id>` en el
   * hidden input y el submit lo reenvía sin reprocesar (submissions.service
   * detecta el prefijo).
   *
   * Sin auth por diseño (el usuario final no tiene JWT). El throttle limita
   * abuso y el tamaño se acota en Multer + en la validación del service.
   */
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post()
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_BYTES } }),
  )
  async upload(
    @UploadedFile() file: UploadedMulterFile | undefined,
  ): Promise<{ fileId: string; contentType: string; size: number; deleteToken: string }> {
    if (!file) throw new BadRequestException('Archivo faltante.');
    if (file.size === 0) throw new BadRequestException('Archivo vacío.');
    if (file.size > MAX_BYTES) {
      throw new BadRequestException('El archivo supera 200 MB.');
    }
    if (isBlockedUpload(file.mimetype, file.originalname)) {
      throw new BadRequestException(
        'Tipo de archivo no permitido (páginas web, SVG, scripts o ejecutables).',
      );
    }
    const fileId = await this.files.uploadBuffer(
      file.buffer,
      file.originalname || 'user_upload',
      file.mimetype || 'application/octet-stream',
      { kind: 'user_upload', originalName: file.originalname },
    );
    return {
      fileId,
      contentType: file.mimetype,
      size: file.size,
      deleteToken: signDeleteToken(fileId),
    };
  }

  /**
   * Borrado público — el usuario cambió de opinión antes de enviar el
   * formulario y quita el archivo. Exige el deleteToken que devolvió la
   * subida (cabecera X-Delete-Token) y solo borra subidas user_upload de
   * menos de 24 h que todavía no estén en ningún envío. Si el id no existe
   * no pasa nada. Throttle idéntico al upload.
   */
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Delete(':fileId')
  @HttpCode(204)
  async remove(
    @Param('fileId') fileId: string,
    @Headers('x-delete-token') deleteToken?: string,
  ): Promise<void> {
    if (!isValidDeleteToken(fileId, deleteToken)) {
      throw new ForbiddenException('No autorizado para borrar este archivo');
    }
    const info = await this.files.getInfo(fileId);
    if (!info) return;
    const tooOld = Date.now() - info.uploadDate.getTime() > DELETE_WINDOW_MS;
    if (info.kind !== 'user_upload' || tooOld) {
      throw new ForbiddenException('Este archivo ya no se puede borrar');
    }
    if (await this.submissions.isFileReferencedSince(fileId, info.uploadDate)) {
      throw new ForbiddenException('El archivo ya forma parte de un envío');
    }
    await this.files.delete(fileId);
  }
}
