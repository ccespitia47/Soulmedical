# Plan maestro de SoulForms: auditoría integral

- **Fecha:** 19 de noviembre de 2026
- **Alcance:** `D:\SoulForms\app\Soulmedical`, en su estado actual: rama `sync/trabajo-acumulado-2026-10-26` con 51 archivos modificados o nuevos sin commit. Incluye la configuración del servidor de producción HV-SOULFORMS-01.
- **Tipo de revisión:** solo lectura. No se modificó código ni configuración; el único archivo creado es este.
- **Estado:** **borrador para aprobación.** No se ha implementado nada de este plan.

---

## Índice

1. [Diagnóstico general](#1-diagnóstico-general)
2. [Cómo se hizo la auditoría](#2-cómo-se-hizo-la-auditoría)
3. [Métricas medidas](#3-métricas-medidas)
4. [Riesgos de seguridad](#4-riesgos-de-seguridad)
5. [Problemas funcionales y de calidad](#5-problemas-funcionales-y-de-calidad)
6. [Funcionalidades incompletas: estado real](#6-funcionalidades-incompletas-estado-real)
7. [Revisión de los cambios sin commit](#7-revisión-de-los-cambios-sin-commit)
8. [Hallazgos descartados (falsos positivos)](#8-hallazgos-descartados-falsos-positivos)
9. [Plan de trabajo por bloques](#9-plan-de-trabajo-por-bloques)
10. [Decisiones que necesito de ti](#10-decisiones-que-necesito-de-ti)

---

## 1. Diagnóstico general

SoulForms es una aplicación **funcional y en uso**: formularios, tareas, Consientify, reportes, PWA y push funcionan en sus flujos principales. El servidor nuevo está bien encaminado: tiene TLS válido, Postgres y Mongo solo escuchan en localhost, firewall restrictivo y backup diario que corre bien. Hay partes bien construidas que conviene tomar como modelo: Consientify (con pruebas y componentes pequeños), la descarga segura de reportes (TOTP, un solo uso, archivo cifrado), el OTP de formularios públicos y la allowlist anti-SSRF de push.

Aun así, la auditoría encontró **problemas graves de seguridad en el control de acceso del backend**. En una aplicación que maneja datos clínicos y consentimientos sujetos a la Ley 1581, son prioritarios:

1. **La autenticación de dos factores se puede saltar con solo la contraseña**, y con el token de un formulario público se puede obtener la sesión del primer usuario de la base de datos, normalmente el administrador.
2. **Varios endpoints solo exigen "tener sesión" y no revisan permisos ni pertenencia.** Por eso cualquier usuario puede leer todos los registros de pacientes y los tokens de todas las tareas, y un anónimo puede borrar firmas de consentimientos.
3. **El límite de peticiones es global para toda la organización**, porque el backend no sabe que está detrás de Caddy. El día de la auditoría el **20 % de las peticiones (892 de 4.390) fueron rechazadas con error 429**, y eso afecta a los usuarios hoy.

En lo funcional destacan: el constructor puede perder trabajo en formularios vacíos, "Duplicar" crea copias vacías, el versionado de formularios no se guarda y los consentimientos firmados se pueden editar sin dejar rastro.

En calidad: cobertura de pruebas del backend del 24 %, pruebas del frontend rotas por la versión de Node del servidor, un bundle de 1 MB comprimido sin carga diferida, modo oscuro roto en el área principal y archivos de hasta 2.950 líneas, cuando la regla del proyecto es menos de 300.

El código en producción **no está en Git**: 51 archivos sin commit, sin versión y sin CI. Ese es el primer riesgo operativo a cerrar.

**Veredicto:** no hace falta reescribir nada. Casi todos los problemas críticos se corrigen con cambios pequeños y localizados: guards, validación del token, `trust proxy`. El plan prioriza cerrar esos huecos en días y deja la deuda de diseño y arquitectura para bloques posteriores.

---

## 2. Cómo se hizo la auditoría

- **Seis auditorías en paralelo, de solo lectura:**
  1. Seguridad.
  2. Backend y base de datos.
  3. Formularios, consentimientos y tareas.
  4. Reportes, PDF, PWA y push.
  5. Frontend, UX y rendimiento.
  6. Producción y despliegue.
- **Skills usadas:**
  - `code-review` sobre los cambios sin commit, sin aplicar correcciones.
  - La guía `reference/audit.md` de **impeccable** como checklist del frontend. Sus scripts no se ejecutaron, porque su arranque crea archivos.
  - Las reglas de **frontend-design** y `.claude/rules` (Atomic Design, archivos de menos de 300 líneas, Zustand, Tailwind, mobile first, dark mode).
  - **security-guidance** como criterio de revisión.
  - No hay skills instaladas de pruebas ni de arquitectura de backend; esas áreas se revisaron sin ellas.
- **Verificación directa:** cada hallazgo crítico se confirmó leyendo el código, ejecutando pruebas o revisando los logs y servicios del servidor. Ningún exploit se ejecutó contra producción. Los hallazgos marcados **[S]** son sospechas con alta probabilidad que hay que confirmar al implementar.
- **Datos sensibles:** no se leyeron valores de `.env`. Las credenciales que aparecen en el código **no se reproducen en este documento**.

---

## 3. Métricas medidas

| Indicador | Resultado | Lectura |
|---|---|---|
| Compilación backend (`tsc --noEmit`) | 0 errores | ✅ |
| Compilación frontend (`tsc -b`, la que usa el build) | 0 errores | ✅ |
| Compilación estricta (`tsc -p tsconfig.app.json`) | 10 errores (alias `@/` sin `paths` y variables sin usar) | ⚠️ Nadie la ejecuta: la configuración "estricta" está muerta |
| Pruebas backend (Jest) | 199 tests: 191 pasan y 8 fallan | ⚠️ Los 8 fallos son de `assignments-tree.service.spec.ts`: al spec le falta inyectar `AssignmentHistoryService`. Ya fallaban antes |
| Cobertura backend (líneas) | **24,3 %** (ramas 15 %) | ❌ auth 9,8 %, users 15 %, groups 7 %, api-keys 0 %, email 3 % |
| Pruebas frontend (Vitest) | 277 tests: 252 pasan y 25 fallan | ⚠️ 24 fallan por Node 26 (su `localStorage` nativo tapa el de jsdom); 1 fallo real (`consentsApi.spec.ts`) |
| Componentes con pruebas | 16 de 318, todos en `consents/` | ❌ |
| ESLint frontend | 87 errores y 20 avisos | ⚠️ Incluye 2 de `rules-of-hooks`, que son bugs reales |
| ESLint backend | 138 errores (132 `no-explicit-any`) | ⚠️ El backend no tiene configuración propia: usa la del frontend |
| Bundle principal | 3,75 MB (**1,04 MB gzip**), 0 `React.lazy` | ❌ |
| Puntuación impeccable (5 dimensiones, 0-4) | Accesibilidad 1 · Rendimiento 1 · Theming 1 · Responsive 2 · Integridad 2 = **7/20** | ❌ |
| `npm audit --omit=dev` backend | 2 críticas y 7 altas | ❌ |
| `npm audit --omit=dev` frontend | 5 altas | ⚠️ |
| Respuestas 429 en el log de hoy | 892 de 4.390 (20 %) | ❌ |
| Archivos de más de 300 líneas | Los mayores: `FieldEditor.tsx` (2.951), `FieldInput.tsx` (2.389), `tasks.service.ts` (1.785), `api.ts` (1.159), `forms.service.ts` (1.131) | ❌ |

---

## 4. Riesgos de seguridad

**Severidad:**
- **CRÍTICO:** se puede explotar hoy con poco esfuerzo y expone datos de pacientes o la cuenta del administrador.
- **ALTO:** abuso serio, o requiere sesión.
- **MEDIO:** defensa en profundidad o impacto acotado.
- **BAJO:** endurecimiento.

**Verificación:** [V] = verificado leyendo el código o el servidor. [S] = sospecha.

### 4.1 Críticos

| ID | Hallazgo | Dónde | Impacto |
|---|---|---|---|
| **S-01** | **El 2FA se puede saltar.** Los tokens intermedios del login (`pendingToken` y `setupToken`) se firman con el mismo secreto que la sesión, y `JwtStrategy.validate` no revisa su campo `stage`. Con solo la contraseña, `POST /auth/refresh` devuelve una sesión completa. Además, esos tokens ya sirven en cualquier endpoint protegido con `PermissionsGuard`. [V] | `auth/jwt.strategy.ts:26-32`, `auth/auth.service.ts:60-75, 266`, `auth/auth.controller.ts:121-125` | Robar una contraseña basta para entrar. El 2FA obligatorio queda sin efecto |
| **S-02** | **Escalada a la cuenta del primer usuario (admin) con el token de un formulario público.** El token OTP público (`{scope:'public_form'}`, sin `sub`) usa el mismo secreto. En `/auth/refresh`, `req.user.id` llega como `undefined`, y TypeORM 0.3 ignora `where:{id:undefined}`, así que `findById` devuelve la primera fila de `users`. [V en código; no se ejecutó] | `forms/forms.service.ts:318`, `users/users.service.ts` (`findById`), `auth/auth.service.ts:266` | Cualquiera con un correo registrado que reciba un OTP puede obtener la sesión del administrador |
| **S-03** | **Cualquier usuario autenticado lee todos los registros de pacientes.** `GET /submissions`, `GET /submissions/:id` y `GET /forms/:formId/submissions` solo exigen sesión. `limit` no tiene tope y `findOne` devuelve incluso los registros borrados. [V] | `submissions/submissions.controller.ts:65-124`, `submissions.service.ts:222-231` | Fuga masiva de datos clínicos (Ley 1581) y riesgo de agotar memoria |
| **S-04** | **Borrado anónimo de cualquier archivo.** `DELETE /submissions/uploads/:fileId` no tiene autenticación y borra del bucket GridFS donde están las firmas y fotos de registros y consentimientos ya enviados. [V] | `submissions/submission-uploads.controller.ts:71-76`, `files/files.service.ts:179` | Destrucción de evidencia legal de consentimientos firmados |
| **S-05** | **`GET /tasks` y `GET /tasks/:id` devuelven los tokens de todas las tareas**: pasos, destinatarios y enlaces compartidos, además de los datos ya diligenciados. Cualquier sesión los obtiene. [V] | `tasks/tasks.controller.ts:92-113`, `tasks.service.ts:676-694` | Suplantar a otro destinatario, firmar en su nombre y leer datos de pacientes |
| **S-06** | **Credenciales del administrador inicial escritas en el código fuente** y en el historial de Git (`seedAdmin`). Si la tabla de usuarios queda vacía (por ejemplo, en una recuperación de desastre), se crea un admin con contraseña conocida. [V] | `users/users.service.ts:254-264`, `users.module.ts:36` | Si esa contraseña sigue vigente, cualquiera con acceso al repositorio entra como admin. **Rotarla de inmediato** |

### 4.2 Altos

| ID | Hallazgo | Dónde |
|---|---|---|
| **S-07** | **Límite de peticiones global.** El backend no tiene `trust proxy`, así que detrás de Caddy todos los usuarios comparten una sola IP (127.0.0.1). Hoy hubo 892 respuestas 429 de 4.390. Un atacante puede bloquear el login de todos con 60 peticiones por minuto. Antes de activar `trust proxy` hay que actualizar `proxy-addr`, que tiene una CVE crítica de suplantación de IP. [V] | `backend/src/main.ts`, `app.module.ts:28-35` |
| **S-08** | **Envío anónimo a cualquier formulario,** aunque no sea público y sin OTP. `POST /forms/:id/submit` usa un guard opcional y solo valida `isActive`. Tampoco valida las respuestas contra el schema. [V] | `submissions.controller.ts:55-63`, `submissions.service.ts:49-58` |
| **S-09** | **`POST /email/send` envía correos arbitrarios** (destinatarios, HTML y adjuntos libres) desde el buzón corporativo, con cualquier sesión. Lo usan Consientify y FormPage desde el cliente. [V] | `email/email.controller.ts:13-17` |
| **S-10** | **Cualquier usuario puede hacer público un formulario** o quitarle la verificación OTP (`PATCH /forms/:id/toggle-public`, sin permiso). [V] | `forms/forms.controller.ts:256-274` |
| **S-11** | **La búsqueda anónima del enlace compartido** devuelve los últimos 50 registros completos del formulario fuente cuando la consulta va vacía. [V] | `tasks.controller.ts:298-309`, `tasks.service.ts:1117-1160`, `submissions.service.ts:421-429` |
| **S-12** | **Grupos, proyectos y carpetas se pueden modificar con cualquier sesión.** Cualquier usuario crea o borra grupos, agrega miembros, asigna formularios a grupos, crea proyectos y renombra carpetas. Hoy los grupos **no** dan acceso a datos (ver F-06), así que es un problema de integridad, no de fuga. [V] | `groups/groups.controller.ts:11-80`, `projects.controller.ts:21-40`, `folders.controller.ts:20-47` |
| **S-13** | **El permiso nuevo `forms_assign` se puede saltar** con `PUT /users/:id/assignments/tree` y `PUT /groups/:id/assignments/tree`, que solo exigen el rol admin o coordinador. [V] | `users.controller.ts:267-269`, `groups.controller.ts:95-97` |
| **S-14** | **Cualquier usuario lee cualquier Excel de SharePoint del tenant.** `/excel/search` acepta una URL del cliente y la lee con el permiso de aplicación `Files.Read.All`. [V] | `excel/excel.controller.ts:105-145`, `excel.service.ts` |
| **S-15** | **Robo de tareas cambiando el propio correo.** El perfil permite cambiar el email sin verificarlo ni pedir la contraseña actual; después `GET /tasks/my-tasks` devuelve las tareas del dueño original de ese correo. [V] | `auth.service.ts:updateOwnProfile`, `tasks.service.ts:925-931` |
| **S-16** | **Las sesiones no se revocan.** `JwtStrategy.validate` no consulta la base de datos, y `RolesGuard` usa el rol escrito en el token. Un usuario desactivado o degradado conserva el acceso hasta que el token expira. `PermissionsGuard` tampoco revisa `isActive`/`deletedAt`, así que **la API key de un admin eliminado sigue funcionando**. [V] | `jwt.strategy.ts`, `roles.guard.ts`, `permissions.guard.ts:65-68`, `api-key.guard.ts:33-48` |
| **S-17** | **El código de producción puede ser reemplazado sin elevación.** El grupo `BI-SoulForms` tiene permiso de modificación sobre `backend\dist`, `nssm.exe`, `caddy.exe`, el Caddyfile, los scripts y los `.env`, y los servicios corren como SYSTEM. El `icacls` del runbook sobre `backend\.env` **no se aplicó**. [V] | ACL de `D:\SoulForms\...` |
| **S-18** | **MongoDB sin autenticación** (`mongod.cfg` sin `security:`) y **el backend se conecta a Postgres como el superusuario `postgres`**. [V] | `C:\Program Files\MongoDB\Server\8.0\bin\mongod.cfg`, `backend\.env` (solo se revisó el nombre de la variable) |
| **S-19** | **Dependencias con CVE.** Backend: `mongoose` (contaminación de prototipo en updates; relevante porque `data` es libre), `proxy-addr`, `multer`, `body-parser`, `@nestjs/platform-express`, `puppeteer-core`. Frontend: `xlsx` (sin parche en npm) y `react-router` (no aplica a SPA). [V] | `package.json` raíz y `backend/package.json` |

### 4.3 Medios

| ID | Hallazgo | Dónde |
|---|---|---|
| S-20 | Sin cabeceras de seguridad en la aplicación web: Caddy no envía CSP, HSTS, `X-Frame-Options` ni `Referrer-Policy` (solo `/api` las tiene, por helmet). Se puede embeber la app en un iframe. | `D:\SoulForms\app\caddy\Caddyfile` |
| S-21 | El JWT se guarda en `localStorage`, así que cualquier XSS roba la sesión. Los SVG subidos como recursos de formulario se sirven públicamente desde el mismo origen (XSS almacenado; requiere `forms_edit`). | `src/services/api.ts:241`, `forms/form-assets.service.ts:40` |
| S-22 | Datos personales y tokens en los logs: `[REQ]` registra la URL completa (`/consents/paciente?numDoc=<cédula>`, `/tasks/public/<token>`). | `main.ts:44-53`, log de Caddy |
| S-23 | Secretos guardados en claro: API keys (y `GET /api-keys` las devuelve), `resetToken` y `totpSecret`. | `api-keys/api-key.schema.ts:11`, `users/user.entity.ts` |
| S-24 | El envío público mete en los correos los valores del usuario sin escapar el HTML, y los destinatarios `field`/`lookup` llegan desde el cliente. | `forms.service.ts:557-664`, `email.service.ts:288-310` |
| S-25 | El snapshot de una tarea (widgets, plantillas de correo y BCC) lo envía el cliente. Quien tenga `tasks_create` puede añadir un BCC externo y recibir el PDF del paciente. | `tasks.controller.ts:50-67` |
| S-26 | `GET /forms/:id` y las rutas `/assignments` están abiertas a cualquier sesión y devuelven plantillas, destinatarios y archivos base64. | `forms.controller.ts`, `projects.controller.ts` |
| S-27 | El cifrado del ZIP/XLSX es fuerte (AES-256), pero la contraseña es el número de documento del usuario: baja entropía, y el propio usuario la puede cambiar desde su perfil. | `reports.service.ts:80-83`, `bulk-pdf.service.ts:139` |
| S-28 | Política de contraseñas débil (mínimo 4-6 caracteres, sin complejidad). Editar el perfil no pide la contraseña actual. 28 endpoints reciben el body como tipo en línea, así que `ValidationPipe` no los valida. | `auth/dto/*`, `auth.controller.ts:106-124` |
| S-29 | El QR de 2FA del admin (cambio nuevo) revela el secreto TOTP del usuario y no se lo notifica. Sumado a `PATCH /users/:id {password}`, permite al admin suplantar a cualquier usuario; solo queda constancia en la bitácora. Es aceptable solo si se documenta como decisión. | `users.controller.ts:233-251` |
| S-30 | CORS acepta cualquier origen `http://` de IP privada con `credentials:true`, y `FRONTEND_ORIGIN` todavía incluye `localhost`. | `main.ts:31`, `backend\.env` |

### 4.4 Bajos

- **S-31:** Node escucha en todas las interfaces (`:::3001`). El firewall lo mitiga.
- **S-32:** Sin protección contra la reutilización del código TOTP dentro de la ventana de ±30 s.
- **S-33:** Enumeración de usuarios en el login: responde distinto a una cuenta eliminada y hay diferencia de tiempo porque no corre bcrypt.
- **S-34:** El body admite 50 MB en todas las rutas, y la subida anónima admite 200 MB en memoria.
- **S-35:** En `GET /tasks?status[$ne]=x` el parámetro llega a Mongo como objeto.
- **S-36:** `forms_duplicate` habilita `POST /forms` completo, así que en la práctica equivale a `forms_create`.

---

## 5. Problemas funcionales y de calidad

### 5.1 Pérdida de datos o comportamiento incorrecto visible

| ID | Sev. | Hallazgo | Dónde |
|---|---|---|---|
| **F-01** | ALTO | **El constructor entra en bucle con formularios vacíos.** Si el formulario tiene 0 widgets, el efecto pide el detalle, el store cambia, el efecto vuelve a ejecutarse y además hace `clearWidgets()` en cada vuelta. Lo que el usuario agrega en un formulario nuevo puede borrarse antes de guardar, y las peticiones no paran. [V en código, falta confirmarlo en runtime] | `src/pages/BuilderPage.tsx:17-37` |
| **F-02** | ALTO | **El guardado del constructor no reporta errores.** Muestra "Guardado" con un `setTimeout` sin esperar la respuesta, y un 403 o 500 pasa en silencio. Guardar reglas y widgets casi a la vez puede pisar uno con el otro. El backend aplica "el último gana", sin control de versión. [V] | `BuilderLayout.tsx:167-187`, `useFolderStore.ts:368-415`, `forms.service.ts:1087` |
| **F-03** | ALTO | **El versionado y la publicación no se guardan.** `publishForm` y `revertToVersion` solo existen en memoria (Zustand), así que el historial se pierde al recargar y "revertir" no guarda nada. [V] | `useFolderStore.ts:501-560` |
| **F-04** | ALTO | **"Duplicar" formulario o carpeta crea copias vacías.** Copia el formulario en "modo resumen" (sin widgets, reglas ni plantillas). [V] | `HomePage.tsx` (`onDuplicate`), `useFolderStore.ts:238-263, 346-366` |
| **F-05** | ALTO | **Los consentimientos firmados se pueden editar o anular sin trazabilidad.** `update()` cambia las respuestas de un registro FIRMADO o ANULADO y **recalcula el hash**, así que `verificar` siempre dice "válido". No guarda la versión anterior, ni motivo, ni actor. El hash cubre el id del archivo de la firma y no su contenido. [V] | `consents/consents.service.ts:172-215, 247`, `consents.controller.ts:94-107` |
| **F-06** | ALTO | **Los grupos no dan acceso a formularios.** `getAccessibleFormIds` y `projects.findAll` solo consultan asignaciones por `userId`, así que asignar un formulario a un grupo no tiene efecto. [V] | `forms.service.ts:122-148`, `projects.service.ts:28-36` |
| **F-07** | ALTO | **El envío de una tarea no revisa si la tarea fue cancelada ni el orden de los pasos**: con el token se completa una tarea cancelada o un paso futuro. En un paso paralelo, el destinatario queda como "completado" aunque su envío falle, y al reintentar le dice "ya diligenció", con lo que se pierde el registro. [V] | `tasks.service.ts:345-462` |
| **F-08** | MEDIO | **El enlace de un solo uso tiene una carrera**: dos envíos simultáneos pasan. [V] | `tasks.service.ts:1174-1232` |
| **F-09** | MEDIO | **Las asignaciones por árbol no son atómicas** (`deleteMany` y luego `insertMany`). Si el insert falla, el usuario queda sin asignaciones y el historial se pierde. [V] | `forms/assignments-tree.service.ts:96-134` |
| **F-10** | MEDIO | **Borrar una carpeta o proyecto no se propaga**: los formularios hijos siguen públicos y accesibles. Al borrar un usuario tampoco se limpian sus asignaciones, membresías, API keys ni suscripciones push. [V] | `folders.service.ts:119-123`, `projects.service.ts:53-60` |
| **F-11** | MEDIO | **Las firmas y fotos dentro de subformularios se guardan como texto base64 en Mongo**, con riesgo de superar el límite de 16 MB por documento. [V] | `submissions.service.ts:138-166` |
| **F-12** | MEDIO | **La búsqueda de registros solo filtra la página actual**, mientras el total cuenta todo. [V] | `submissions/records.service.ts:61-87` |
| **F-13** | MEDIO | **pdf-lib con Helvetica:** tildes y ñ funcionan, pero `✓`, `≥` y emojis dejan **el campo vacío** en el PDF. No ajusta ni corta los textos largos. [V, se ejecutó la prueba] | `forms/pdf-fill.service.ts:49, 80-92` |
| **F-14** | MEDIO | **El PDF masivo se genera entero en memoria y sin cola** (hasta 500 PDFs, unas 3 copias en RAM). Si falla, el usuario no recibe aviso y los PDFs que fallan se omiten en silencio. [V] | `submissions/bulk-pdf.service.ts:98-160`, `records.controller.ts:190-238` |
| **F-15** | MEDIO | **Los ZIP cifrados nunca se borran de GridFS**: `cleanupExpired()` es un stub y ningún cron lo llama. [V] | `reports/secure-downloads.service.ts:205-215` |
| **F-16** | MEDIO | **Push en dispositivos compartidos:** el logout no cancela la suscripción. El usuario anterior sigue recibiendo avisos y el siguiente recibe un error 409 al activar los suyos. Desactivar falla en silencio si el servidor responde con error. [V] | `src/store/useAuthStore.ts:15-26`, `push.service.ts:72-81`, `usePushKeySync.ts:26`, `usePushNotifications.ts:75` |
| **F-17** | MEDIO | **Los recordatorios de tareas no terminan nunca** (cron a las 9:00 y 15:00, sin vencimiento ni máximo). Ahora cada recordatorio envía también un push. [V] | `tasks-reminders.service.ts:18` |
| **F-18** | MEDIO | **Cambio de permisos sin comunicar:** desde el despliegue, coordinadores y usuarios pierden Tarea, Duplicar y Asignar. Fue tu decisión explícita; queda como recordatorio para avisarles. [V] | `auth/permissions.ts`, `src/types/auth.types.ts` |
| **F-19** | MEDIO | **Hooks condicionales y componentes creados en cada render**: el subformulario se cae si cambia su configuración mientras está montado, y el panel de propiedades pierde el foco al escribir. [V, ESLint] | `subform/runtime/FieldInput.tsx:1960, 2031, 2039`, `select/Select.properties.tsx:339-378` |
| **F-20** | BAJO | El QR de 2FA del admin guarda el secreto antes de generar la imagen y la entrada de bitácora: si algo falla después, el usuario queda sin 2FA válido. El panel sigue mostrando "Sin configurar" tras generarlo (prop desactualizada). `:id` sin `ParseIntPipe`. [V] | `users.controller.ts:233-251`, `TwoFactorAdminPanel.tsx` |
| **F-21** | BAJO | El correo del consentimiento "al paciente" se envía al profesional logueado si el formulario no tiene campo de email. [V] | `useConsentSubmission.ts:32`, `email.service.ts:337` |
| **F-22** | BAJO | `APP_BASE_URL` toma `http://localhost:5173` si falta, y los enlaces de los correos quedan rotos sin error. [V] | `reports.service.ts:115`, `bulk-pdf.service.ts:177` |

### 5.2 Base de datos y migraciones

| ID | Sev. | Hallazgo |
|---|---|---|
| **D-01** | ALTO | **No hay migración base.** Ninguna migración crea `users`: la primera ya hace `ALTER TABLE`. Varias columnas (`resetToken`, `name`, `role`…) no tienen migración, y `database/init.sql` crea `users.id` como UUID cuando la entidad usa entero. Con `synchronize:false`, un servidor nuevo no se levanta solo con migraciones; hoy funciona gracias a `pg_restore`. |
| **D-02** | ALTO | **La migración de push no está en el runbook.** `npm run migration:run` es manual y no figura en ningún checklist. *(Ya se aplicó en este servidor; el riesgo es para futuros despliegues.)* |
| **D-03** | MEDIO | **Email único exacto, pero búsqueda sin distinguir mayúsculas.** No hay índice `LOWER(email)`, así que cada login y cada push hacen un recorrido completo de la tabla. `create()` no recorta los espacios del email. Pueden existir duplicados que solo difieren en mayúsculas. |
| **D-04** | MEDIO | **Índices faltantes en Mongo:** `steps.token`, `steps.respondents.token`, `steps.respondents.email`, `steps.recipientEmail` y `{status, createdAt}` en `tasks`. Todas esas búsquedas recorren la colección completa. |
| **D-05** | MEDIO | **No hay integridad entre Postgres y Mongo** (ids de usuario huérfanos) ni transacciones en Mongo (instancia standalone). |
| **D-06** | MEDIO | **Listados pesados sin paginar:** `GET /tasks`, y `findAssignedToUser` devuelve formularios completos con base64. Cada submission copia un `templateSnapshot` con el logo en base64. |
| **D-07** | BAJO | Los nombres de índices y constraints no coinciden entre entidad y migración, así que `migration:generate` producirá cambios de ruido. `users.findAll` devuelve usuarios eliminados sin el campo `deletedAt`. |

### 5.3 Frontend: arquitectura, UX y rendimiento

| ID | Sev. | Hallazgo |
|---|---|---|
| **U-01** | ALTO | **Bundle de 1,04 MB gzip en un solo bloque**, sin `React.lazy`. Los enlaces públicos que se abren en celular (`/f/`, `/task/`) descargan el constructor, exceljs, jspdf y react-pdf. |
| **U-02** | ALTO | **Modo oscuro roto en el área principal.** El sidebar sí cambia de tema, pero el contenido y los modales siguen blancos: solo 21 de 279 archivos usan `dark:`, hay 1.898 colores hex y 95 archivos con `bg-white` fijo. |
| **U-03** | ALTO | **Modales sin accesibilidad:** sin `role="dialog"`, sin atrapar el foco, Escape no cierra en la mayoría (2 de 35 modales lo manejan) y hay 3 "carcasas" de modal distintas. |
| **U-04** | ALTO | **El constructor no se puede usar en móvil ni en tablet vertical:** la paleta y el panel de propiedades se ocultan por debajo de 768px sin alternativa. |
| **U-05** | MEDIO | **Contraste insuficiente:** `--theme-text-muted` da unos 2,5:1 y hay 287 usos de `text-gray-400`. |
| **U-06** | MEDIO | **`/admin` solo exige sesión, no rol.** Las secciones internas se filtran dentro, y el backend valida. |
| **U-07** | MEDIO | **Archivos gigantes:** 20 archivos superan las 400 líneas (ver métricas). `api.ts` tiene 134 exports. Hay `fetch` directos fuera de la capa de servicios (`CreateTaskModal`, `ShareFormModal`). |
| **U-08** | MEDIO | **Estilos mezclados:** 1.164 `style={{}}`, 34 hovers hechos en JS y 25 avisos de `set-state-in-effect`. |
| **U-09** | BAJO | Botones con áreas táctiles de unos 28px, emojis como iconos sin `aria-hidden` y duplicación en el código PWA nuevo (`PwaModalShell`, `DEFAULT_CLASS`). `pdf-lib` está en el frontend sin usarse. |

### 5.4 Producción y operación

| ID | Sev. | Hallazgo |
|---|---|---|
| **O-01** | ALTO | **El código en producción no está en Git**: 51 archivos sin commit, sin tag, sin CI, versión `0.0.0`. El backup **no incluye el repositorio**. |
| **O-02** | ALTO | **Los backups están en el mismo disco** que las bases de datos, no hay copia fuera del servidor ni restauración probada. El zip de configuración contiene secretos en claro (su carpeta sí tiene la ACL restringida). |
| **O-03** | MEDIO | **No hay `/api/health`** (responde 404) ni monitoreo o alertas de caída, de vencimiento del certificado o de backup fallido. |
| **O-04** | MEDIO | **Caddy sin `Cache-Control`:** `index.html` y `sw.js` sin `no-cache`, y assets con hash sin `immutable`. Usa `gzip` sin `zstd`, no limita el body y el bloque `http://localhost` sigue activo. |
| **O-05** | MEDIO | **Restos del cutover:** `allowedHosts` con la IP vieja `10.10.20.15`, un comentario que dice que producción usa `npm run dev` (falso), `NODE_ENV` sin definir, `scripts/register-soulforms-task.ps1` y `start-backend.cmd` que pelearían con NSSM por el puerto 3001, y el log de Mongo sin rotación. |
| **O-06** | BAJO | Warning de Mongoose (`new` deprecado → `returnDocument:'after'`). El backup depende de una ruta fija de Mongo Tools `\100\`. El backend no tiene `eslint.config` propio ni regla contra promesas flotantes. No se fija `engines` en `package.json`, y Node 26 rompe las pruebas del frontend. |

---

## 6. Funcionalidades incompletas: estado real

| Funcionalidad | Estado | Nota |
|---|---|---|
| Login + 2FA obligatorio | **Roto (seguridad)** | S-01, S-02 |
| Constructor: agregar y editar widgets | Parcial | F-01 en formularios vacíos; no usable en móvil (U-04) |
| Guardado del constructor | Parcial | F-02 |
| Versionado y publicación de formularios | **No persistido** | F-03 |
| Duplicar formulario o carpeta | **Roto** | F-04 |
| Formularios públicos `/f/:id` + OTP | Parcial | El flujo es correcto, pero se puede saltar (S-08) |
| Validación de respuestas contra el schema | No implementado | S-08 |
| Subformularios anidados | Parcial | F-11 |
| Widget `barcode` principal | No implementado | No está en `registry.ts`; imports rotos con `tsconfig.app.json` |
| Consientify: crear y firmar | Funciona | Buen ejemplo a seguir |
| Consientify: editar, anular y verificar | **Riesgo legal** | F-05 |
| Historial del paciente y vacunas | Funciona | |
| Usuarios: CRUD (admin) | Funciona | |
| Permisos granulares | Parcial | Rutas paralelas sin proteger (S-12, S-13, S-10) |
| Grupos: CRUD | Funciona, pero inseguro | S-12 |
| Grupos: acceso a formularios | **No implementado** | F-06 |
| Tareas: crear, pasos y paralelos | Parcial | F-07, S-05, S-25 |
| Recordatorios de tareas | Funciona | Sin tope (F-17) |
| Enlace compartido / de un solo uso | Parcial | F-08, S-11 |
| Reporte Excel cifrado + descarga segura | Funciona | S-27 |
| PDF individual | Funciona | |
| PDF masivo en ZIP | Parcial | F-14 |
| Limpieza de descargas expiradas | No implementado | F-15 |
| Búsqueda de registros | Parcial | F-12 |
| Instalación PWA (Android, iPhone, PC) | Funciona | El SW no cachea la API (correcto) |
| Push al asignar un paso | Funciona | Falta F-16 (logout) |
| Modo oscuro | Parcial | U-02 |
| Pruebas automatizadas | Parcial | 8 + 25 fallos; cobertura del 24 % en backend |
| Healthcheck y monitoreo | No implementado | O-03 |

---

## 7. Revisión de los cambios sin commit

Los 51 archivos pendientes contienen: PWA e iconos, push, el QR de 2FA del admin, el login sin distinguir mayúsculas y los permisos nuevos.

**Correcto:**
- El guard *any-of* de permisos mantiene el bloqueo para API keys.
- Los permisos están sincronizados entre frontend y backend.
- El patrón "callback `undefined` oculta el botón" es limpio.
- `BuilderRoute` bloquea la entrada por URL sin el permiso.
- Push tiene allowlist anti-SSRF, payload sin datos sensibles y migración idempotente.
- `findByEmail` sin mayúsculas usa parámetros, así que no hay riesgo de inyección SQL.

**Por corregir antes o justo después de commitear:**
- F-16 (push al cerrar sesión).
- F-20 (orden de operaciones del QR, panel desactualizado, `ParseIntPipe`).
- S-36 (`forms_duplicate` equivale a crear).
- S-13 (el árbol de asignaciones se salta `forms_assign`).
- "Duplicar carpeta", "Compartir" y Editar/Eliminar proyecto siguen visibles sin permiso.
- `sendToEmail` repite la búsqueda por `LOWER(email)` sin índice (D-03).

**Despliegue:**
- La migración `AddPushSubscriptions` ya se aplicó en este servidor; falta documentarla en el runbook (D-02).
- Comunicar a los coordinadores el cambio de permisos (F-18).
- Arreglar la codificación de `.claude/skills/frontend-design/SKILL.md`, que tiene los acentos dañados.

---

## 8. Hallazgos descartados (falsos positivos)

Algunos reportes los dieron por ciertos, pero **se comprobó que no son reales**:

- **"Producción corre `npm run dev`".** Falso. Caddy (servicio `SoulFormsCaddy`) sirve `dist` en los puertos 80/443, el backend corre en el 3001 con NSSM y no hay ningún proceso de Vite. El error venía de un comentario desactualizado en `vite.config.ts`, que se corrige en el bloque 5.
- **"`importScripts` rompe el service worker".** Falso en producción: `devOptions` solo aplica en desarrollo, `dist/sw.js` incluye bien `importScripts("/push-sw.js?v=1")` y vite-plugin-pwa fuerza `classic` con `generateSW`.
- **"El build del frontend no compila".** Falso: `tsc -b` termina con 0 errores y el `dist` se generó hoy. Lo que falla es `tsconfig.app.json`, que nadie ejecuta (ver U-07 y el bloque 9).
- **"Escalada de privilegios por grupos para leer datos".** Rebajado a ALTO (S-12): los grupos no dan acceso a formularios en el backend (F-06).

---

## 9. Plan de trabajo por bloques

**Reglas para todos los bloques:**
- Rama propia por bloque, a partir de `main` una vez commiteado el bloque 0.
- No reescribir funcionalidades existentes.
- Cambios incrementales.
- `tsc` + pruebas al final de cada bloque.
- Despliegue con el runbook: build del backend → `nssm restart SoulFormsBackend` → build del frontend.
- Esperar tu aprobación entre bloques.

**Orden y duración estimada (desarrollo + pruebas, una persona):**

| Bloque | Tema | Prioridad | Estimado |
|---|---|---|---|
| 0 | Línea base: proteger el código actual | P0 | 0,5 día |
| 1 | Autenticación y sesiones | P0, crítico | 1-1,5 días |
| 2 | Acceso a datos de pacientes y tareas | P0, crítico | 2-3 días |
| 3 | Infraestructura de producción | P0/P1 | 1-2 días (requiere admin del servidor) |
| 4 | Integridad de datos: constructor, duplicar, tareas, consentimientos | P1 | 3-4 días |
| 5 | Permisos coherentes en toda la UI y limpieza de los cambios recientes | P1 | 1-2 días |
| 6 | Base de datos: migración base, índices, secretos | P1 | 2 días |
| 7 | Reportes, PDF y push | P2 | 2-3 días |
| 8 | Frontend: rendimiento, accesibilidad y modo oscuro | P2 | 4-6 días |
| 9 | Pruebas, calidad y CI | P2, transversal | 3-4 días |
| 10 | Deuda de arquitectura: archivos gigantes, estilos, responsive del constructor | P3 | Continuo |

---

### Bloque 0. Línea base: proteger el código actual (P0)

**Objetivo:** que lo que está en producción quede versionado y recuperable antes de tocar nada más.

**Tareas:**
1. Commit de los cambios actuales (separados por tema: PWA/iconos, push, 2FA QR, login sin mayúsculas, permisos) y tag `v2026.11.19`.
2. Arreglar el spec `assignments-tree.service.spec.ts` (agregar el mock de `AssignmentHistoryService`).
3. Arreglar el entorno de pruebas del frontend con Node 26: stub de `localStorage` en `src/test/setup.ts` o `NODE_OPTIONS=--no-experimental-webstorage`. Arreglar el mock de `consentsApi.spec.ts` (header `content-type`).
4. Agregar `migration:run` al checklist de despliegue del runbook.
5. Arreglar la codificación de `.claude/skills/frontend-design/SKILL.md`.
6. **Rotar la contraseña del admin inicial** si sigue vigente. Lo haces tú desde la aplicación.

**Archivos:**
- `backend/src/forms/assignments-tree.service.spec.ts`
- `src/test/setup.ts`
- `src/services/__tests__/consentsApi.spec.ts` (o su ruta real)
- `docs/runbook-server-nuevo.md`
- `.claude/skills/frontend-design/SKILL.md`

**Pruebas:**
- `npx jest` en el backend: 199/199.
- `npx vitest run`: 277/277.
- `git status` limpio y `git describe` igual al tag.

**Terminado cuando:**
- [ ] Todo el código de producción está en Git con tag.
- [ ] Las pruebas del backend y del frontend están 100 % en verde.
- [ ] El runbook incluye las migraciones.
- [ ] Rotaste la contraseña del admin inicial.

---

### Bloque 1. Autenticación y sesiones (P0, crítico)

**Resuelve:** S-01, S-02, S-06, S-07, S-16, S-32, S-33.

**Tareas:**
1. **`JwtStrategy.validate`:** aceptar solo tokens de sesión (`typ:'session'` + `sub` numérico + `role`). Rechazar los que traigan `stage` o `scope`. Firmar los tokens cortos (2FA y formulario público) con otra `audience` o secreto.
2. **`findById`:** lanzar error si el id no es un entero. Configurar TypeORM con `invalidWhereValuesBehavior` en `throw`.
3. **`validate` consulta el usuario** (con caché corta): rechazar si está inactivo o eliminado y tomar el rol de la base de datos. Añadir `tokenVersion` para invalidar sesiones al cambiar la contraseña, desactivar al usuario o restablecer su 2FA.
4. **`PermissionsGuard` y `ApiKeyGuard`:** rechazar dueños inactivos o eliminados. Desactivar sus API keys al eliminarlos.
5. **`trust proxy`:** primero `npm audit fix` de `proxy-addr`/`express`, luego `app.set('trust proxy','loopback')`. Throttle por email en login y 2FA.
6. **`seedAdmin`:** leer del entorno (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`) o eliminarlo.
7. **TOTP:** guardar el último *time-step* usado para impedir que se reutilice el mismo código.
8. **Login:** respuesta y tiempo uniformes (ejecutar bcrypt también con usuarios inexistentes).

**Archivos:**
- `backend/src/auth/jwt.strategy.ts`, `auth.service.ts`, `auth.controller.ts`, `permissions.guard.ts`, `api-key.guard.ts`, `roles.guard.ts`, `totp.service.ts`
- `backend/src/forms/forms.service.ts` (token público)
- `backend/src/users/users.service.ts`, `user.entity.ts`
- `backend/src/data-source.ts`, `app.module.ts`, `main.ts`
- Nueva migración `AddTokenVersion` y `TotpLastStep`
- `backend/package.json`

**Pruebas (nuevas specs):**
- `pendingToken` / `setupToken` / token público → `/auth/refresh` y `GET /submissions` deben dar **401**.
- Login completo con 2FA sigue funcionando.
- `findById(undefined)` lanza error.
- Usuario desactivado: su token deja de funcionar en la siguiente petición.
- API key de un usuario eliminado da 403.
- Throttle: dos IPs con contadores independientes.
- El mismo código TOTP usado dos veces: el segundo falla.

**Terminado cuando:**
- [ ] Las nuevas specs de `auth` pasan.
- [ ] Cobertura de `auth/` ≥ 70 %.
- [ ] En el log de producción, 429 < 1 % durante 48 h.
- [ ] Prueba manual de login con 2FA, cambio de contraseña y desactivación de un usuario.
- [ ] No queda ninguna credencial en el código (grep).

---

### Bloque 2. Acceso a datos de pacientes y tareas (P0, crítico)

**Resuelve:** S-03, S-04, S-05, S-08, S-09, S-10, S-11, S-14, S-15, S-25, S-26.

**Tareas:**
1. **Submissions:** `GET /submissions*` exige `REPORTS_VIEW` o acceso al formulario (`getAccessibleFormIds`) o que sea el autor. Filtrar `deletedAt` y poner tope de `limit` en 200. Eliminar `GET /submissions` si no se usa (no se encontró ningún uso en el frontend).
2. **`POST /forms/:id/submit`:** sin JWT, solo formularios `isPublic && !requiresEmailVerification`; con JWT, comprobar el acceso. Validar `data` contra `schema.widgets` (ids conocidos, obligatorios y tipos básicos).
3. **`DELETE /submissions/uploads/:id`:** solo archivos `user_upload` no referenciados y recientes, con un `deleteToken` firmado devuelto al subir. Validar el MIME y bajar el máximo a ~25 MB.
4. **Tareas:**
   - `GET /tasks` y `/tasks/:id` filtrados por creador (admin ve todo), con proyección sin tokens y paginación.
   - Derivar el snapshot (widgets, reglas, plantillas) en el servidor desde el formulario.
   - En `my-tasks`, comprobar contra un email verificado.
5. **Enlace compartido:** la búsqueda devuelve solo `displayColumns`, con mínimo 3 caracteres y nada con la consulta vacía.
6. **`toggle-public`** exige `FORMS_EDIT`.
7. **`/email/send`:** eliminarlo y mover el envío al servidor, derivado de la submission o consentimiento guardado. Escapar el HTML en `interpolate` y resolver los destinatarios `lookup` en el servidor.
8. **`/excel/search`:** resolver la URL desde `formId` + `widgetId` de un formulario accesible.
9. **Perfil:** cambiar el email o la contraseña exige la contraseña actual. El cambio de email solo lo hace un admin, o requiere verificación por correo.
10. **`GET /forms/:id` y `/assignments`:** filtrar por formularios accesibles y no devolver base64 ni destinatarios a quien no edita.

**Archivos:**
- `backend/src/submissions/submissions.controller.ts`, `submissions.service.ts`, `submission-uploads.controller.ts`
- `backend/src/files/files.service.ts`
- `backend/src/tasks/tasks.controller.ts`, `tasks.service.ts`, `tasks.dto.ts`
- `backend/src/forms/forms.controller.ts`, `forms.service.ts`
- `backend/src/email/email.controller.ts`, `email.service.ts`
- `backend/src/excel/excel.controller.ts`, `excel.service.ts`
- `backend/src/auth/auth.controller.ts` (con DTO de clase)
- Frontend: `src/services/api.ts` y los consumidores de `/email/send` (Consientify `useConsentSubmission.ts`, `FormPage.tsx`), el widget search (Excel), `CreateTaskModal.tsx`.

**Pruebas (specs o e2e con usuarios admin / coordinador / user / anónimo):**
- Usuario `user` en `GET /submissions*` → 403.
- Anónimo en `POST /forms/<privado>/submit` → 401.
- Anónimo en `DELETE uploads/<firma>` → 403 y la firma sigue existiendo.
- `GET /tasks` sin campos `token`.
- Búsqueda del enlace compartido con consulta vacía → `[]`.
- `toggle-public` sin permiso → 403.
- `/email/send` → 404.
- `/excel/search` con una URL ajena → 400.
- Cambiar el email sin contraseña → 400.

**Regresión manual:**
- Diligenciar `/f/:id` con OTP.
- Tarea de 2 pasos y paralela por enlace.
- Consentimiento con correo al paciente.
- Reportes con `REPORTS_VIEW`.

**Terminado cuando:**
- [ ] Ningún endpoint que devuelva datos de pacientes o tokens se puede usar sin permiso. Verificarlo con un script que liste las rutas que solo tienen `JwtAuthGuard` y revisarlas una por una.
- [ ] Todas las specs de autorización pasan.
- [ ] Los flujos públicos siguen funcionando en producción.

---

### Bloque 3. Infraestructura de producción (P0/P1)

**Resuelve:** S-17, S-18, S-19, S-20, S-30, S-31, O-02, O-03, O-04, O-05. Requiere PowerShell como administrador y una ventana de mantenimiento.

**Tareas:**
1. **ACL:** quitar el permiso de modificación de `BI-SoulForms` en `tools`, `app\caddy`, `app\scripts`, `backend\dist` y `node_modules`. Restringir `backend\.env` y `.env` a SYSTEM + Administradores (con SID). Evaluar cuentas de servicio virtuales en lugar de LocalSystem.
2. **Mongo:** activar `security.authorization`, crear un usuario `readWrite` para la app y otro con rol de backup, y actualizar `MONGO_URI` y `backup-dbs.ps1`.
3. **Postgres:** crear el rol `soulforms_app` dueño de su base de datos. Rotar la contraseña vieja.
4. **Dependencias:** `npm audit fix` en el backend (mongoose, multer, body-parser, platform-express, puppeteer-core) y en el frontend. Reemplazar `xlsx` por el paquete oficial de SheetJS o por `exceljs`.
5. **Caddy:**
   - Cabeceras: HSTS, CSP, `X-Frame-Options DENY`, `nosniff`, `Referrer-Policy`.
   - `no-cache` en `index.html`, `sw.js`, `registerSW.js`, `push-sw.js` y el manifest.
   - `immutable` en `/assets/*`.
   - `encode zstd gzip`, `request_body max_size` y quitar el bloque `localhost`.
6. **Backend:** `app.listen(port,'127.0.0.1')`, CORS LAN solo si `NODE_ENV!=='production'`, quitar `localhost` de `FRONTEND_ORIGIN` y definir `NODE_ENV=production`.
7. **`/api/health`** (ping a Postgres y Mongo) y un monitor externo (Uptime Kuma o similar) con alertas: caída, certificado, backup con más de 26 h y disco.
8. **Backups:** copia diaria fuera del servidor, zip de configuración cifrado y restauración de prueba documentada.
9. **Limpieza:** quitar `10.10.20.15` y el comentario obsoleto de `vite.config.ts`, archivar `register-soulforms-task.ps1` y `start-backend.cmd`, y configurar la rotación del log de Mongo.
10. **Pendiente de red, fuera del código:** que el área de redes apunte el DNS interno a 172.16.101.10 y permita el tráfico 10.10.x.x → 172.16.101.10:443. Luego, apagar el servidor viejo.

**Archivos y configuraciones:**
- `D:\SoulForms\app\caddy\Caddyfile`
- `mongod.cfg`
- `backend\.env` (lo editas tú)
- `D:\SoulForms\app\scripts\backup-dbs.ps1`
- `backend/src/main.ts`, `backend/src/app.module.ts` (health)
- `vite.config.ts`
- `scripts/register-soulforms-task.ps1`
- `docs/runbook-server-nuevo.md`

**Pruebas:**
- `curl -I` en `/`, `/sw.js` y `/assets/x.js` muestra las cabeceras esperadas.
- `Get-Content backend\.env` sin elevación da acceso denegado.
- `mongodump` sin credenciales falla.
- `select current_user` muestra `soulforms_app`.
- `netstat` muestra el 3001 solo en `127.0.0.1`.
- `npm audit --omit=dev` sin críticas ni altas.
- `curl /api/health` responde 200.
- Restauración de prueba en otra instancia con conteos iguales.

**Terminado cuando:**
- [ ] Todas las validaciones anteriores pasan.
- [ ] Smoke test completo (login, diligenciar, tarea, reporte, consentimiento).
- [ ] El runbook está actualizado.

---

### Bloque 4. Integridad de datos (P1)

**Resuelve:** F-01, F-02, F-03, F-04, F-05, F-07, F-08, F-09.

**Tareas:**
1. **Constructor:** marcar los formularios ya hidratados (`hydratedIds`) en lugar de usar "0 widgets" como señal, y no hacer `clearWidgets()` en cada vuelta.
2. **Guardado:** una sola acción que guarde el schema completo, `await` con mensaje de error visible, y `expectedVersion` en el backend con respuesta 409 si otro guardó antes.
3. **Versionado:** colección `form_versions` en el backend. Publicar crea una versión y revertir la restaura y la guarda. *Alternativa si prefieres alcance mínimo:* ocultar publicar/revertir hasta implementarlo.
4. **Duplicar:** endpoint `POST /forms/:id/duplicate` (y para carpetas) que copie en el servidor. `POST /forms` vuelve a exigir solo `FORMS_CREATE`.
5. **Consentimientos:**
   - Un registro FIRMADO no se edita: una corrección crea una nueva versión enlazada.
   - Guardar el hash original y el SHA-256 del binario de la firma.
   - `anular` y `update` con motivo obligatorio, auditados en la bitácora.
6. **Tareas:**
   - El envío público repite las validaciones de cancelación y paso activo.
   - Crear la submission antes de marcar el paso completado.
   - Actualizar con `findOneAndUpdate` atómico.
   - Bloquear el enlace de un solo uso de forma atómica antes de enviar.
7. **Árbol de asignaciones:** archivar antes de borrar y aplicar el diff con `bulkWrite`.

**Archivos:**
- `src/pages/BuilderPage.tsx`, `src/store/useFolderStore.ts`, `src/store/useBuilderStore.ts` (o equivalente), `src/components/builder/BuilderLayout.tsx`, `src/pages/HomePage.tsx`
- `backend/src/forms/forms.controller.ts`, `forms.service.ts`, nuevo esquema `form-version.schema.ts`, `folders/folders.service.ts`
- `backend/src/consents/consents.service.ts`, `consents.controller.ts`, `consent.schema.ts`
- `backend/src/tasks/tasks.service.ts`
- `backend/src/forms/assignments-tree.service.ts`

**Pruebas:**
- Crear un formulario vacío, abrir Config, agregar 3 widgets y guardar: siguen ahí y Network no muestra bucle.
- Un guardado que falla (backend apagado) muestra error.
- Dos pestañas guardan: la segunda recibe 409.
- Publicar → recargar → el historial sigue.
- Duplicar copia widgets, reglas y plantillas.
- Editar un consentimiento firmado crea una versión y `verificar` del original sigue siendo válido.
- Envío a una tarea cancelada → 410.
- Dos envíos simultáneos con el enlace de un solo uso: solo pasa uno (spec con `Promise.all`).
- Un fallo de insert en asignaciones conserva las anteriores.

**Terminado cuando:**
- [ ] Specs nuevas en verde y regresión manual del constructor, tareas y Consientify.
- [ ] Ningún flujo informa "éxito" sin confirmación del servidor.

---

### Bloque 5. Permisos coherentes en la UI y limpieza de los cambios recientes (P1)

**Resuelve:** S-12, S-13, S-29, S-36, F-06, F-16, F-18, F-20, U-06.

**Tareas:**
1. **Grupos, proyectos y carpetas:** las mutaciones exigen `FORMS_ASSIGN` o `FORMS_EDIT` (o un permiso nuevo `projects_manage`, si lo apruebas). `PUT .../assignments/tree` exige `FORMS_ASSIGN`.
2. **UI:** ocultar según el permiso "Duplicar carpeta", "Nueva carpeta", Editar/Eliminar proyecto y "Compartir".
3. **Rutas:** `ProtectedRoute` con `roles`/`permission`, y guard en `/admin` y en sus secciones de auditoría y reportes.
4. **Grupos con acceso real** a formularios (si lo apruebas; ver decisión 3): incluir las filas `groupId` del usuario en `resolveAccessibleFormIds`.
5. **Push:**
   - Un `logout()` central que desuscriba el push (servidor y navegador) antes de borrar el token, también en el cierre por inactividad.
   - El backend permite reasignar el endpoint al usuario autenticado.
   - `disable()` revisa el error.
   - `sendToEmail` reutiliza `findByEmail`.
6. **QR de 2FA:**
   - Generar el QR antes de guardar el secreto.
   - Notificar al usuario por correo.
   - Refrescar el panel.
   - `ParseIntPipe`.
   - Opcional: impedirlo sobre otros administradores.
7. **Coordinadores:** comunicar el cambio de permisos (o el script de otorgamiento, si cambias la decisión).

**Archivos:**
- `backend/src/groups/groups.controller.ts`, `projects/projects.controller.ts`, `folders/folders.controller.ts`, `users/users.controller.ts`
- `backend/src/forms/forms.service.ts`, `projects/projects.service.ts`, `push/push.service.ts`
- `src/pages/HomePage.tsx`, `src/components/home/ProjectRow.tsx`, `FormPopover.tsx`
- `src/router/ProtectedRoute.tsx`, `src/router/AppRouter.tsx`, `src/pages/AdminLayout.tsx`
- `src/store/useAuthStore.ts`, `src/router/routes/*Route.tsx` (logout)
- `src/hooks/usePushNotifications.ts`, `usePushKeySync.ts`
- `src/components/users/TwoFactorAdminPanel.tsx`

**Pruebas:**
- Matriz de permisos por rol (spec del backend con un usuario por rol y una tabla endpoint → código esperado).
- Coordinador sin permisos solo ve "Diligenciar".
- `/admin` como `user` redirige.
- Usuario A activa push, cierra sesión; B entra y activa sin 409; A deja de recibir avisos.
- El QR con fallo simulado no cambia el secreto.

**Terminado cuando:**
- [ ] La matriz de permisos está documentada y su spec pasa.
- [ ] Ningún botón visible lleva a un 403.

---

### Bloque 6. Base de datos (P1)

**Resuelve:** D-01, D-03, D-04, D-06, D-07, S-23, S-22.

**Tareas:**
1. **Migración base idempotente** (`CREATE TABLE IF NOT EXISTS users …` con todas las columnas actuales), con timestamp anterior a la primera migración. Eliminar o corregir `database/init.sql`.
2. **Normalizar emails:** trim y minúsculas al guardar. Script que detecte duplicados que solo difieren en mayúsculas; los resuelves tú antes del índice. Índice único `LOWER(email)`.
3. **Índices Mongo** en los tokens y emails de `tasks` y en `{status, createdAt}`.
4. **Secretos:** hash de las API keys (mostrarlas una sola vez) y del `resetToken`; cifrar `totpSecret` con una clave del entorno.
5. **Logs:** enmascarar los tokens y la query, y registrar la ruta plantilla. Pasar `numDoc` a POST.
6. **Paginación** de `GET /tasks` y forms ligeros en `findAssignedToUser`.

**Archivos:**
- `backend/src/migrations/*` (nuevas), `database/init.sql`
- `backend/src/users/users.service.ts`, `user.entity.ts`
- `backend/src/tasks/task.schema.ts`
- `backend/src/api-keys/*`
- `backend/src/auth/auth.service.ts`, `totp.service.ts`
- `backend/src/main.ts`
- `backend/src/consents/consents.controller.ts`, `src/services/consentsApi.ts`
- `backend/src/forms/forms.service.ts`

**Pruebas:**
- `migration:run` sobre un Postgres vacío (Docker o una instancia temporal), y luego `migration:generate` sale vacío.
- Login con el email en mayúsculas.
- `explain` usa el índice.
- Una API key nueva funciona y en la base de datos solo queda su hash.
- El log ya no contiene cédulas ni tokens.

**Terminado cuando:**
- [ ] Un servidor nuevo se levanta solo con migraciones.
- [ ] Los secretos están hasheados o cifrados.
- [ ] Hay migración de datos para los usuarios existentes (re-cifrado del TOTP sin romper el 2FA actual).

---

### Bloque 7. Reportes, PDF y push (P2)

**Resuelve:** F-11, F-12, F-13, F-14, F-15, F-17, F-21, F-22, S-27.

**Tareas:**
1. **Cron de limpieza de GridFS** para las descargas expiradas o agotadas.
2. **PDF masivo:**
   - Cola persistente (colección Mongo + worker de concurrencia 1).
   - ZIP en streaming.
   - Validar antes de responder 202.
   - Correo de fallo o de "N de M generados".
   - Aplicar el filtro `q` antes del límite.
3. **Búsqueda de registros:** filtrar en Mongo (regex escapado o índice `$text`).
4. **pdf-lib:** fuente TTF embebida (Noto Sans) + `maxWidth`, o sustituir los caracteres no soportados en lugar de dejar el campo vacío.
5. **Subformularios:** `offloadBinaries` recursivo.
6. **Recordatorios:** vencimiento y máximo de envíos por paso.
7. **Contraseña del ZIP/XLSX:** una aleatoria por descarga, mostrada una sola vez tras el TOTP.
8. **Correo al paciente:** no enviarlo al profesional si falta el email. `APP_BASE_URL` obligatorio al arrancar.

**Archivos:**
- `backend/src/reports/secure-downloads.service.ts`, `reports.module.ts`, `reports.service.ts`
- `backend/src/submissions/bulk-pdf.service.ts`, `records.controller.ts`, `records.service.ts`, `submissions.service.ts`, `zip-crypto.ts`
- `backend/src/forms/pdf-fill.service.ts`
- `backend/src/tasks/tasks-reminders.service.ts`
- `src/hooks/useConsentSubmission.ts` (o su ruta real)
- Pantalla de descarga segura del frontend

**Pruebas:**
- Spec: un token expirado y, tras el cron, el blob no existe.
- Carga de 500 registros midiendo la memoria (por debajo de un umbral acordado).
- Búsqueda con 3 páginas devuelve coincidencias de todas.
- PDF con `✓ ≥ ñ` muestra el texto.
- Subform con firma guarda `gridfs:` y no base64.
- El recordatorio se detiene tras N envíos.

**Terminado cuando:**
- [ ] Las specs pasan.
- [ ] El PDF masivo de prueba llega por correo con el conteo correcto.
- [ ] GridFS no crece con las descargas expiradas.

---

### Bloque 8. Frontend: rendimiento, accesibilidad y modo oscuro (P2)

**Resuelve:** U-01, U-02, U-03, U-05, F-19, U-09. Se puede apoyar en `impeccable` (`optimize`, `harden`, `colorize`), con tu autorización para que ejecute sus scripts.

**Tareas:**
1. **Carga diferida:** `React.lazy` + `Suspense` por ruta (admin, builder, Consientify, formulario, públicas). `import()` dinámico de exceljs, xlsx, jspdf, html2canvas y react-pdf. `manualChunks`.
2. **Componente `Dialog` base accesible:** `role="dialog"`, `aria-modal`, atrapar el foco, Escape y devolver el foco. Que `ModalShell`, `ConfirmModal` y `PwaModalShell` lo usen.
3. **Corregir `rules-of-hooks`** (`FieldInput.tsx`) y los componentes creados en render (`Select.properties.tsx`).
4. **Tokens del tema como utilidades Tailwind** (`@theme`). Migrar `bg-white`/hex por áreas: home y modales → usuarios y reportes → constructor.
5. **Contraste:** muted ≥ #6b7280 (claro) y ≥ #94a3b8 (oscuro).
6. **Pequeños:** `aria-hidden` en los emojis, áreas táctiles de 44px en móvil y quitar `pdf-lib` del frontend.

**Archivos:**
- `src/router/AppRouter.tsx`, `vite.config.ts`
- `src/components/common/ModalShell.tsx`, `ConfirmModal.tsx`, `src/components/pwa/PwaModalShell.tsx`, nuevo `src/components/common/Dialog.tsx` + `src/hooks/useFocusTrap.ts`
- `src/components/widgets/subform/runtime/FieldInput.tsx`, `src/components/widgets/select/Select.properties.tsx`
- `src/index.css`, `src/context/ThemeContext.tsx`
- `src/components/home/*`, `src/components/common/*` (fase 1 del modo oscuro)
- `package.json`

**Pruebas:**
- Build en una carpeta temporal: chunk de entrada < 300 KB gzip.
- Lighthouse móvil en `/f/:id` ≥ 80 en rendimiento y accesibilidad.
- Testing Library: Tab cíclico en `Dialog`, Escape llama a `onClose` y el foco vuelve al disparador.
- ESLint `rules-of-hooks` = 0.
- Revisión visual en tema oscuro de home y modales.
- `grep "bg-white"` sin `dark:` = 0 en `home/` y `common/`.

**Terminado cuando:**
- [ ] Se cumplen las métricas.
- [ ] Puntuación impeccable ≥ 12/20 (accesibilidad, rendimiento y theming ≥ 3).

---

### Bloque 9. Pruebas, calidad y CI (P2, transversal)

**Resuelve:** las métricas de cobertura, O-01 (CI) y O-06.

**Tareas:**
1. `eslint.config` propio del backend (con `no-floating-promises`) y `engines` en ambos `package.json`.
2. Que `build` ejecute `tsc -p tsconfig.app.json` (con `paths` para `@/`) y corregir los 10 errores. Registrar o eliminar el widget `barcode` principal.
3. Specs del backend: `auth` (C1/C2), `users`, `groups`, `folders`, `projects`, `email`, `api-keys`, `push.service` (409, 404/410, `sendToEmail`).
4. Pruebas del frontend: stores (`useAuthStore`, `useFolderStore`), `ProtectedRoute`, gating de permisos en `FormsView`, hooks de push.
5. GitHub Actions (o un pipeline local con un script): lint + tsc + jest + vitest + build en cada push. El despliegue se hace solo desde un tag, y el SHA queda en `dist/version.json`.
6. Corregir el warning de Mongoose (`returnDocument:'after'`) y el aviso de handles abiertos en Jest.

**Archivos:**
- `backend/eslint.config.js` (nuevo), `backend/package.json`, `package.json`
- `tsconfig.app.json`, `tsconfig.json`
- `backend/src/**/*.spec.ts` (nuevos), `src/**/*.test.tsx` (nuevos)
- `.github/workflows/ci.yml` (nuevo)
- `src/components/widgets/registry.ts`

**Pruebas:** el propio pipeline en verde.

**Terminado cuando:**
- [ ] Cobertura del backend ≥ 50 % global y ≥ 70 % en `auth`, `users` y los guards.
- [ ] El frontend tiene pruebas en los stores y el router.
- [ ] CI obligatorio antes de desplegar.

---

### Bloque 10. Deuda de arquitectura (P3, continuo)

**Resuelve:** U-04, U-07, U-08, D-05 y el tamaño de los servicios.

**Tareas** (en paralelo con otros trabajos, sin cambiar comportamiento):
- Dividir `api.ts` por dominio, como ya se hizo con `pushApi.ts`.
- Dividir `FieldEditor.tsx` y `FieldInput.tsx` por tipo de campo.
- Extraer de `tasks.service.ts`: `TaskEmailComposer`, `TaskStepEngine`. Extraer de `forms.service.ts`: `PublicFormOtpService`.
- Constructor responsive: paleta y propiedades como paneles laterales, y acciones secundarias en un menú "⋯".
- Reemplazar estilos inline y hovers en JS por Tailwind (`hover:` / `focus-visible:`).
- Pasar los `fetch` directos a la capa de servicios.
- `ConfigModule` con validación de variables de entorno al arrancar.

**Pruebas:** las existentes siguen en verde y la regresión visual de las pantallas afectadas no cambia.

**Terminado cuando:**
- [ ] Ningún archivo nuevo supera las 300 líneas.
- [ ] Los 5 archivos más grandes quedan por debajo de 600.

---

## 10. Decisiones que necesito de ti

1. **Orden de los bloques.** Recomiendo 0 → 1 → 2 → 3 lo antes posible, porque 1 y 2 cierran los críticos. ¿De acuerdo?
2. **`/email/send`.** ¿Lo eliminamos y movemos el envío al servidor (recomendado), o lo dejamos restringido a admin y plantillas?
3. **Grupos.** ¿Deben dar acceso real a formularios (completar F-06) o solo sirven para organizar y autocompletar?
4. **Versionado de formularios.** ¿Implementarlo en el backend (bloque 4) u ocultar publicar/revertir por ahora?
5. **QR de 2FA del admin.** ¿Mantenerlo tal cual (documentado), limitarlo a usuarios no admin, o exigir confirmación del propio admin?
6. **Permisos de proyectos y carpetas.** ¿Crear un permiso nuevo `projects_manage` o reutilizar `forms_create`/`forms_edit`?
7. **Consentimientos firmados.** ¿Prohibir la edición (solo anular y crear uno nuevo) o permitir correcciones versionadas?
8. **Infraestructura (bloque 3).** Requiere PowerShell como administrador y una ventana de mantenimiento corta para Mongo y Postgres. ¿Quién la ejecuta y cuándo?
