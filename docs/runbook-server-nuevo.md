# Runbook — Server nuevo HV-SOULFORMS-01

Checklist operativo para terminar la migración de SoulForms en el server nuevo. Todo se corre por RDP en PowerShell **como Administrador**.

## Estado al arrancar este runbook

- ✅ Stack instalado (Node 26, Mongo 8, Postgres 18, LibreOffice, Chrome, Caddy, NSSM, Git, VC++ Redist)
- ✅ Repo clonado en `D:\SoulForms\app\Soulmedical\`
- ✅ Branch `sync/trabajo-acumulado-2026-10-26` checked out
- ✅ `.env` de backend y frontend copiados del server viejo
- ✅ `npm ci` + `npm run build` ejecutados en backend y frontend
- ✅ Migración inicial de datos ejecutada (mongorestore + pg_restore)

> **Cambio de arquitectura respecto al viejo**: en el server viejo el frontend corre con `npm run dev` (Vite dev server en `:5173`) detrás de Caddy. En el nuevo se sirve el **build estático** (`dist\`) con `file_server`. Es más rápido y más seguro, pero implica que el `.env` del frontend se aplica **al compilar** (ver paso 3) y que la PWA/service worker se comporta distinto (ver paso 10).

---

## Paso 1 — Verificar que las BDs tienen datos

Solo lee, no cambia nada.

`mongosh` **no está instalado** en el server nuevo (solo MongoDB Server + Database Tools). Para leer Mongo usamos Node con el `mongoose` que ya trae el backend:

```powershell
# Mongo — stats + lista de colecciones con conteo
cd D:\SoulForms\app\Soulmedical\backend
$js = @'
const mongoose = require('mongoose');
(async () => {
  await mongoose.connect('mongodb://localhost:27017/soulformsdb');
  const db = mongoose.connection.db;
  const s = await db.stats({ scale: 1024 * 1024 });
  console.log('Collections:', s.collections, '| dataSize MB:', s.dataSize.toFixed(2), '| storage MB:', s.storageSize.toFixed(2));
  const names = (await db.listCollections().toArray()).map(x => x.name).sort();
  for (const n of names) console.log(n.padEnd(30), await db.collection(n).countDocuments());
  await mongoose.disconnect();
})().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
'@
node -e $js
```

GridFS (firmas, fotos, uploads) **no usa** el bucket `fs`. Usa dos buckets propios, que aparecen en la lista de arriba:
- `form_assets.files` / `form_assets.chunks`
- `submission_files.files` / `submission_files.chunks`

```powershell
# Postgres — tabla users
$env:PGPASSWORD = [Net.NetworkCredential]::new("", (Read-Host "Password postgres del server NUEVO" -AsSecureString)).Password
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -h localhost -U postgres -d soulformsdb -c "\dt"
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -h localhost -U postgres -d soulformsdb -c "SELECT COUNT(*) AS total_users FROM users;"
$env:PGPASSWORD = $null
```

**Esperamos**: 18 colecciones en Mongo, ~127 MB dataSize, `form_assets.*` y `submission_files.*` > 0, y COUNT de users igual al server viejo.

Resultado de referencia (server nuevo, migración inicial):

```
Collections: 18 | dataSize MB: 127.91 | storage MB: 24.82
forms 285 | form_submissions 350 | folders 46 | tasks 71 | projects 30
user_form_assignments 204 | submission_files.files 122 | form_assets.files 5
```

> Correr los mismos conteos en el server viejo y comparar colección por colección. Anotar los números: se vuelven a comparar después del sync final (paso 11).

---

## Paso 2 — Ajustar backend\.env

```powershell
notepad D:\SoulForms\app\Soulmedical\backend\.env
```

Confirmar que están estas vars con valores correctos:

```
# PostgreSQL (usar password del server NUEVO)
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=<del server nuevo>
DB_DATABASE=soulformsdb

# MongoDB
MONGO_URI=mongodb://localhost:27017/soulformsdb

# JWT — COPIAR EXACTO del server viejo
JWT_SECRET=<idem al prod>
JWT_EXPIRES_IN=30m

# URLs
# http://localhost se agrega SOLO para el smoke test por Caddy local (paso 10).
# El regex de LAN de main.ts exige puerto, así que http://localhost sin puerto
# no pasa CORS si no está acá. Quitarlo después del cutover (paso 12).
FRONTEND_ORIGIN=https://soulforms.com.co,http://localhost
PORT=3001
APP_BASE_URL=https://soulforms.com.co

# Microsoft Graph — YA ESTÁN en el .env pero COMENTADAS (se apagaron).
# Solo hay que quitar el "#" del inicio de cada línea. No cambiar valores.
TENANT_ID=...
CLIENT_ID=...
CLIENT_SECRET=...
SENDER_EMAIL=...
```

Opcionales (solo si el server viejo las tenía o si Chrome/LibreOffice no están en la ruta default):

```
CHROME_PATH=C:\Program Files\Google\Chrome\Application\chrome.exe
SOFFICE_PATH=C:\Program Files\LibreOffice\program\soffice.exe
PDF_IMG_SAFELIST=<idem al viejo, si existía>
```

**Claves**:
- `JWT_SECRET` debe ser igual al viejo. Si cambia, invalida todas las sesiones activas.
- Si las líneas de Graph quedan comentadas, el backend **arranca igual** (el smoke test pasa) pero los emails fallan recién al enviar. Verificar que no quede ningún `#` delante.

---

## Paso 3 — Ajustar .env del frontend y recompilar

El frontend usa `import.meta.env.VITE_API_URL` en todos los servicios (`src/services/api.ts`, etc.). Vite **mete el valor dentro del bundle al compilar**: si el `.env` copiado del viejo apunta a una IP o puerto viejo, el `dist\` que sirve Caddy le va a pegar a la URL equivocada.

```powershell
notepad D:\SoulForms\app\Soulmedical\.env
```

El `.env` se maneja en **dos fases**:

```
# FASE 1 - pruebas en local (Caddy en localhost:80 hace proxy de /api al 3001)
VITE_API_URL=http://localhost
VITE_APP_URL=http://localhost
# FASE 2 - produccion: volver a https://soulforms.com.co y recompilar
#VITE_API_URL=https://soulforms.com.co
#VITE_APP_URL=https://soulforms.com.co
```

- **Ahora va la FASE 1.** Si se compila con `https://soulforms.com.co` antes del cutover, el frontend servido en `http://localhost` le pegaría a la API del **server viejo** (el DNS todavía apunta allá) y las pruebas escribirían en producción.
- La **FASE 2** se activa en el paso 12, justo antes de cambiar el DNS.
- `VITE_API_URL` **sin** `/api` al final (el código lo agrega) y **sin** `:3001` (Caddy proxea `/api/*`).
- `VITE_APP_URL` se usa en los links de compartir formulario. Si no está, cae al default `http://10.10.20.15:5173`.

Recompilar:

```powershell
cd D:\SoulForms\app\Soulmedical
npm run build
```

Verificar que el bundle no tiene URLs viejas y sí la de FASE 1:

```powershell
Select-String -Path D:\SoulForms\app\Soulmedical\dist\assets\*.js -Pattern "localhost:3001","10\.10\.20\.15","https://soulforms.com.co" -List | Select-Object Filename, Pattern
"--- archivos con http://localhost:"
(Select-String -Path D:\SoulForms\app\Soulmedical\dist\assets\*.js -Pattern '"http://localhost"' -List).Count
```

**Esperamos**: nada arriba de `---` y un número mayor a 0 al final.

> Cada vez que se cambie el `.env` del frontend hay que volver a correr `npm run build`.

---

## Paso 4 — Smoke test del backend

Arrancar a mano para ver que conecta a ambas BDs sin errores.

```powershell
cd D:\SoulForms\app\Soulmedical\backend
node dist\main.js
```

**Esperamos** en la salida:
```
SoulForms Backend corriendo en http://localhost:3001
```

Si tira `MongoServerError` o `ECONNREFUSED` → chequear URIs del `.env`.
Si tira `password authentication failed` → `DB_PASSWORD` del `.env` no coincide con Postgres.
Si levanta OK → **Ctrl+C** para bajarlo. Pasamos al paso 5.

---

## Paso 5 — Hardening de MongoDB (bindIp local)

Mongo no debe escuchar fuera del server. Primero ubicar el `mongod.cfg` real que usa el servicio:

```powershell
(Get-CimInstance Win32_Service -Filter "Name='MongoDB'").PathName
```

La salida muestra `--config "<ruta>\mongod.cfg"`. Normalmente es `C:\Program Files\MongoDB\Server\8.0\bin\mongod.cfg`.

```powershell
notepad "C:\Program Files\MongoDB\Server\8.0\bin\mongod.cfg"
```

Buscar la sección `net:` y confirmar:

```yaml
net:
  port: 27017
  bindIp: 127.0.0.1
```

Guardar y reiniciar el servicio:

```powershell
Restart-Service MongoDB
Start-Sleep -Seconds 3
Get-Service MongoDB | Format-List Name, Status
Get-NetTCPConnection -LocalPort 27017 -State Listen | Select-Object LocalAddress, LocalPort
```

Status debe ser `Running` y `LocalAddress` solo `127.0.0.1`.

### Postgres: escuchar solo en local

La instalación por defecto deja `listen_addresses = '*'` (escucha en todas las interfaces). `pg_hba.conf` ya rechaza conexiones remotas, pero es mejor que ni siquiera escuche en la red:

```powershell
$conf = "C:\Program Files\PostgreSQL\18\data\postgresql.conf"
Copy-Item $conf "$conf.bak"
# WriteAllLines escribe UTF-8 SIN BOM (Set-Content -Encoding utf8 en PS 5.1 agrega BOM y Postgres no arranca)
$lines = (Get-Content $conf) -replace "^\s*listen_addresses\s*=.*", "listen_addresses = 'localhost'"
[System.IO.File]::WriteAllLines($conf, $lines)
Select-String -Path $conf -Pattern '^\s*listen_addresses'

Restart-Service postgresql-x64-18
Start-Sleep -Seconds 3
Get-Service postgresql-x64-18 | Format-List Name, Status
Get-NetTCPConnection -LocalPort 5432 -State Listen | Select-Object LocalAddress, LocalPort
```

**Esperamos**: `Running` y solo `127.0.0.1` / `::1` en 5432.

---

## Paso 6 — Configurar Caddy

### 6a. Crear Caddyfile

```powershell
notepad D:\SoulForms\app\caddy\Caddyfile
```

Pegar:

```
# Snippet compartido: mismo sitio para el dominio y para localhost.
(soulforms) {
    encode gzip

    # Backend API — NestJS tiene globalPrefix 'api'
    handle /api/* {
        reverse_proxy localhost:3001
    }

    # Frontend SPA (Vite build)
    handle {
        root * D:/SoulForms/app/Soulmedical/dist
        try_files {path} /index.html
        file_server
    }
}

soulforms.com.co {
    import soulforms
    log {
        output file D:/SoulForms/logs/caddy.log {
            roll_size 10mb
            roll_keep 5
        }
    }
}

# Acceso local por HTTP para smoke tests desde el propio server.
# Sin este bloque, http://localhost no matchea ningún sitio y Caddy
# devuelve una respuesta vacía.
http://localhost {
    import soulforms
}
```

Notas:
- Rutas con `/` en vez de `\`: Caddy las acepta en Windows y se evitan problemas de escape.
- El bloque `http://localhost` solo escucha conexiones locales que manden `Host: localhost`. Desde afuera no aplica porque el DNS apunta al dominio.

Validar la sintaxis:

```powershell
cd D:\SoulForms\app\caddy
.\caddy.exe validate --config Caddyfile
```

### 6b. Prueba foreground

```powershell
.\caddy.exe run --config Caddyfile
```

Si imprime `serving initial configuration` sin errores → Ctrl+C para bajarlo.

**Importante**: Let's Encrypt no va a emitir cert hasta que el DNS apunte acá. Mientras tanto Caddy reintenta en segundo plano; los errores de ACME en el log son esperables hasta el cutover. Para los smoke tests usamos `http://localhost`.

---

## Paso 7 — Registrar servicios con NSSM

> ⚠️ **No correr `scripts\register-soulforms-task.ps1`** en este server. Ese script registra una tarea programada `SoulForms` que también arranca el backend; si conviven la tarea y el servicio NSSM, van a pelear por el puerto 3001. En el server nuevo el backend se maneja **solo con NSSM**.
>
> Si la tarea ya existe, eliminarla:
>
> ```powershell
> Get-ScheduledTask -TaskName 'SoulForms' -ErrorAction SilentlyContinue
> Unregister-ScheduledTask -TaskName 'SoulForms' -Confirm:$false
> ```

Crear la carpeta de logs si no existe:

```powershell
New-Item -ItemType Directory -Force D:\SoulForms\logs | Out-Null
```

### 7a. Backend

```powershell
$nssm = "D:\SoulForms\tools\nssm\nssm.exe"

# Registrar
& $nssm install SoulFormsBackend "C:\Program Files\nodejs\node.exe" "dist\main.js"
& $nssm set SoulFormsBackend AppDirectory "D:\SoulForms\app\Soulmedical\backend"
& $nssm set SoulFormsBackend AppStdout "D:\SoulForms\logs\backend.out.log"
& $nssm set SoulFormsBackend AppStderr "D:\SoulForms\logs\backend.err.log"
& $nssm set SoulFormsBackend AppRotateFiles 1
& $nssm set SoulFormsBackend AppRotateOnline 1
& $nssm set SoulFormsBackend AppRotateBytes 10485760
& $nssm set SoulFormsBackend AppExit Default Restart
& $nssm set SoulFormsBackend AppRestartDelay 5000
& $nssm set SoulFormsBackend AppEnvironmentExtra NO_COLOR=1   # logs sin códigos de color ANSI
& $nssm set SoulFormsBackend Start SERVICE_AUTO_START
& $nssm set SoulFormsBackend ObjectName LocalSystem

# Arrancar + ver status
& $nssm start SoulFormsBackend
Start-Sleep -Seconds 3
& $nssm status SoulFormsBackend
Get-Content D:\SoulForms\logs\backend.out.log -Tail 20
```

`AppDirectory` es importante: el backend carga el `.env` desde el directorio de trabajo (`dotenv/config`).

### 7b. Caddy

```powershell
& $nssm install SoulFormsCaddy "D:\SoulForms\app\caddy\caddy.exe" "run --config D:\SoulForms\app\caddy\Caddyfile"
& $nssm set SoulFormsCaddy AppDirectory "D:\SoulForms\app\caddy"
& $nssm set SoulFormsCaddy AppStdout "D:\SoulForms\logs\caddy-service.log"
& $nssm set SoulFormsCaddy AppStderr "D:\SoulForms\logs\caddy-service.err.log"
& $nssm set SoulFormsCaddy AppRotateFiles 1
& $nssm set SoulFormsCaddy AppRotateOnline 1
& $nssm set SoulFormsCaddy AppRotateBytes 10485760
& $nssm set SoulFormsCaddy Start SERVICE_AUTO_START
& $nssm set SoulFormsCaddy ObjectName LocalSystem

& $nssm start SoulFormsCaddy
Start-Sleep -Seconds 3
& $nssm status SoulFormsCaddy
```

Ambos deben decir `SERVICE_RUNNING`.

Validar en el navegador LOCAL del server: `http://localhost` debería devolver el `index.html` del frontend.

---

## Paso 8 — Firewall

Solo abrimos Caddy. **Nunca** 3001, 27017 ni 5432.

```powershell
New-NetFirewallRule -DisplayName "SoulForms HTTP"  -Direction Inbound -LocalPort 80  -Protocol TCP -Action Allow
New-NetFirewallRule -DisplayName "SoulForms HTTPS" -Direction Inbound -LocalPort 443 -Protocol TCP -Action Allow
Get-NetFirewallRule -DisplayName "SoulForms HTTP","SoulForms HTTPS" | Select-Object DisplayName, Enabled, Direction, Action

# Confirmar que no hay reglas que abran los puertos internos
Get-NetFirewallPortFilter | Where-Object { $_.LocalPort -in 3001,5173,27017,5432 } | Get-NetFirewallRule | Where-Object { $_.Direction -eq 'Inbound' -and $_.Action -eq 'Allow' -and $_.Enabled -eq 'True' } | Select-Object DisplayName
```

La última consulta debe salir vacía.

---

## Paso 9 — Backups programados

### 9a. Guardar el password de Postgres fuera del script

No dejamos el password en claro dentro del `.ps1`. Usamos un `pgpass.conf` con ACL restringida a SYSTEM y Administradores.

```powershell
New-Item -ItemType Directory -Force D:\SoulForms\secrets, D:\SoulForms\backups | Out-Null

$pw = [Net.NetworkCredential]::new("", (Read-Host "Password postgres del server NUEVO" -AsSecureString)).Password
Set-Content -Path D:\SoulForms\secrets\pgpass.conf -Value "localhost:5432:soulformsdb:postgres:$pw" -Encoding ascii
Remove-Variable pw

# Quitar herencia y dejar acceso solo a SYSTEM y Administradores
icacls D:\SoulForms\secrets /inheritance:r /grant:r "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F"
icacls D:\SoulForms\secrets\pgpass.conf
```

> Si el password tiene `:` o `\`, escaparlos con `\` dentro de `pgpass.conf`.

> La misma restricción para `backend\.env` se aplica **al final del paso 12**: antes todavía hay que editarlo (quitar `http://localhost` de `FRONTEND_ORIGIN`) y con la ACL puesta solo se puede editar con un editor elevado.

### 9b. Crear el script

```powershell
New-Item -ItemType Directory -Force D:\SoulForms\app\scripts | Out-Null
notepad D:\SoulForms\app\scripts\backup-dbs.ps1
```

Pegar:

```powershell
$ErrorActionPreference = 'Stop'
$ts   = Get-Date -Format "yyyyMMdd-HHmmss"
$dest = "D:\SoulForms\backups"
$log  = "D:\SoulForms\logs\backup.log"

function Log($msg) { "$(Get-Date -Format s) $msg" | Add-Content $log }

try {
    # MongoDB (mongodump NO está en el PATH del server: ruta completa)
    & "C:\Program Files\MongoDB\Tools\100\bin\mongodump.exe" --uri="mongodb://localhost:27017/soulformsdb" `
                --archive="$dest\mongo-$ts.archive" --gzip
    if ($LASTEXITCODE -ne 0) { throw "mongodump salió con código $LASTEXITCODE" }

    # PostgreSQL (password desde pgpass.conf, nunca en este archivo)
    $env:PGPASSFILE = "D:\SoulForms\secrets\pgpass.conf"
    & "C:\Program Files\PostgreSQL\18\bin\pg_dump.exe" `
        -h localhost -U postgres -d soulformsdb -w `
        -F c -f "$dest\pg-$ts.backup"
    if ($LASTEXITCODE -ne 0) { throw "pg_dump salió con código $LASTEXITCODE" }

    # Configuración (sin esto, un restore de BDs no alcanza para levantar el sistema)
    Compress-Archive -Force -DestinationPath "$dest\config-$ts.zip" -Path `
        "D:\SoulForms\app\Soulmedical\backend\.env", `
        "D:\SoulForms\app\Soulmedical\.env", `
        "D:\SoulForms\app\caddy\Caddyfile"

    # Retención 30 días
    Get-ChildItem "$dest\mongo-*.archive","$dest\pg-*.backup","$dest\config-*.zip" |
      Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } |
      Remove-Item -Force

    Log "OK $ts"
} catch {
    Log "ERROR $ts $_"
    exit 1
}
```

Restringir también la carpeta de backups (los `config-*.zip` tienen secretos):

```powershell
icacls D:\SoulForms\backups /inheritance:r /grant:r "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F"
```

### 9c. Registrar la tarea programada

```powershell
$action    = New-ScheduledTaskAction  -Execute 'powershell.exe' -Argument '-NoProfile -ExecutionPolicy Bypass -File D:\SoulForms\app\scripts\backup-dbs.ps1'
$trigger   = New-ScheduledTaskTrigger -Daily -At 3am
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
Register-ScheduledTask -TaskName 'SoulForms-Backup' -Action $action -Trigger $trigger -Principal $principal -Description 'Backup diario Mongo + Postgres + config'
```

Testearlo una vez a mano:

```powershell
Start-ScheduledTask -TaskName 'SoulForms-Backup'
Start-Sleep -Seconds 60
Get-ChildItem D:\SoulForms\backups\ | Sort-Object LastWriteTime -Descending | Select-Object -First 6
Get-Content D:\SoulForms\logs\backup.log -Tail 5
(Get-ScheduledTaskInfo -TaskName 'SoulForms-Backup').LastTaskResult   # 0 = OK
```

> Los backups quedan en el mismo disco que las BDs. Si se rompe el disco se pierden los dos. Coordinar con infraestructura una copia de `D:\SoulForms\backups` a otro equipo o storage.

---

## Paso 10 — Validación end-to-end (antes del cutover)

Desde el server, probar por Caddy local. En Windows PowerShell 5.1, `Invoke-WebRequest` tira excepción con códigos 4xx, así que usamos un helper para ver el código:

```powershell
function Get-Status($url) {
    try { (Invoke-WebRequest $url -UseBasicParsing).StatusCode }
    catch { [int]$_.Exception.Response.StatusCode }
}

Get-Status http://localhost/              # 200 — index.html del frontend
Get-Status http://localhost/login         # 200 — try_files cae a index.html (SPA)
Get-Status http://localhost/api/forms     # 403 — llegó a Nest; JwtOrApiKeyGuard responde 403 sin token
Get-Status http://localhost/api/no-existe # 404 — respuesta JSON de Nest, no de Caddy
```

No hay endpoint `/api/health` en el backend. El 403 en un endpoint protegido (o el 404 en JSON de Nest) confirma que Caddy proxea bien.

**Checklist funcional** (en el navegador del server, sobre `http://localhost`):
- [ ] Login con usuario existente
- [ ] Abrir un formulario con data histórica
- [ ] Ver firma o foto ya guardada (prueba de GridFS)
- [ ] Enviar un formulario nuevo, generar PDF y **confirmar que el email llega** (prueba de Graph)
- [ ] Generar una vista previa de Excel (prueba de LibreOffice)
- [ ] Compartir un formulario y verificar que el link usa `https://soulforms.com.co` (prueba de `VITE_APP_URL`)
- [ ] Widget "Cumplimiento actividades" con subforms anidados
- [ ] DevTools → Network: ninguna request a `localhost:3001` ni a `10.10.20.15`
- [ ] Logs de Caddy y backend limpios, sin errores recurrentes

---

## Paso 11 — Preparación del cutover

### 11a. Bajar el TTL del DNS (un día antes)

Bajar el TTL del A record de `soulforms.com.co` a **300 s** (5 min) al menos 24 h antes del cutover. Así el cambio se propaga rápido y un rollback también.

### 11b. Sync final de datos (en la ventana de mantenimiento)

La migración inicial es una foto vieja: todo lo que se escribió en el server viejo después de ese dump se pierde si no se re-sincroniza. Justo antes de cambiar el DNS:

1. **Avisar a los usuarios** de la ventana de mantenimiento.
2. **En el server viejo**: frenar el backend (y el `npm run dev` del frontend) para que no entren más escrituras.
3. **En el server viejo**: dump final. El bloque busca solo el `pg_dump.exe` instalado (la versión de Postgres del viejo puede no ser la 18).

   ```powershell
   $ts = Get-Date -Format "yyyyMMdd-HHmmss"

   # Ubicar pg_dump.exe del server viejo (toma la versión más alta instalada)
   $pgDump = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\pg_dump.exe" |
             Sort-Object { [int]$_.Directory.Parent.Name } -Descending |
             Select-Object -First 1 -ExpandProperty FullName
   if (-not $pgDump) { $pgDump = (Get-Command pg_dump -ErrorAction SilentlyContinue).Source }
   "pg_dump encontrado en: $pgDump"   # si sale vacío, ver nota abajo

   mongodump --uri="mongodb://localhost:27017/soulformsdb" --archive="final-mongo-$ts.archive" --gzip

   $env:PGPASSWORD = [Net.NetworkCredential]::new("", (Read-Host "Password postgres del server VIEJO" -AsSecureString)).Password
   & $pgDump -h localhost -U postgres -d soulformsdb -F c -f "final-pg-$ts.backup"
   $env:PGPASSWORD = $null

   Get-ChildItem final-*-$ts.* | Select-Object Name, Length
   ```

   > Si `pg_dump encontrado en:` sale vacío, buscarlo con
   > `Get-ChildItem C:\ -Recurse -Filter pg_dump.exe -ErrorAction SilentlyContinue | Select-Object FullName`
   > y asignar la ruta a mano: `$pgDump = "C:\...\bin\pg_dump.exe"`.
   >
   > Un dump hecho con un `pg_dump` más viejo se restaura sin problemas en Postgres 18.

4. Copiar los dos archivos al server nuevo (por ejemplo a `D:\SoulForms\backups\`).
5. **En el server nuevo**: frenar el backend, restaurar reemplazando lo que hay y volver a levantar.

   ```powershell
   D:\SoulForms\tools\nssm\nssm.exe stop SoulFormsBackend

   & "C:\Program Files\MongoDB\Tools\100\bin\mongorestore.exe" --uri="mongodb://localhost:27017" --drop --gzip `
                --archive="D:\SoulForms\backups\final-mongo-<ts>.archive"

   $env:PGPASSFILE = "D:\SoulForms\secrets\pgpass.conf"
   & "C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" -h localhost -U postgres -w `
       -d soulformsdb --clean --if-exists "D:\SoulForms\backups\final-pg-<ts>.backup"

   D:\SoulForms\tools\nssm\nssm.exe start SoulFormsBackend
   ```

6. Repetir los conteos del **paso 1** en ambos servers y confirmar que coinciden.
7. Repetir rápido el checklist del paso 10 (login + abrir un formulario).

---

## Paso 12 — Cutover de DNS

Cuando todo lo de arriba valide:

0. **Pasar el frontend a FASE 2** (antes de tocar el DNS): en `D:\SoulForms\app\Soulmedical\.env` comentar las líneas de FASE 1, descomentar las de FASE 2 y recompilar.

   ```powershell
   cd D:\SoulForms\app\Soulmedical
   npm run build
   Select-String -Path dist\assets\*.js -Pattern '"http://localhost"',"localhost:3001","10\.10\.20\.15" -List | Select-Object Filename, Pattern   # debe salir vacío
   (Select-String -Path dist\assets\*.js -Pattern "https://soulforms.com.co" -List).Count                                                      # debe ser > 0
   ```

   No hace falta reiniciar Caddy: sirve los archivos nuevos de `dist\` al instante.

1. Cambiar el A record de `soulforms.com.co` de la IP vieja a la nueva (`172.16.101.10` si es interno, o el NAT público).
2. Esperar propagación (con TTL de 300 s, unos minutos).
3. Confirmar que Caddy obtuvo el certificado:

   ```powershell
   Select-String -Path D:\SoulForms\logs\caddy-service.err.log -Pattern "certificate obtained successfully" | Select-Object -Last 1
   ```

4. Monitorear tráfico entrante en `D:\SoulForms\logs\caddy.log` y errores en `backend.err.log`.
5. **Probar la PWA**: abrir la app en un navegador o celular que ya la tenía instalada desde el server viejo. El viejo servía la PWA en modo dev; si queda pegada a la versión anterior, borrar los datos del sitio y reinstalarla.
6. Quitar `http://localhost` de `FRONTEND_ORIGIN` en `backend\.env` y reiniciar el backend (`nssm restart SoulFormsBackend`). El bloque `http://localhost` del Caddyfile se puede dejar: solo responde a conexiones locales.
   Después, restringir el `.env` (tiene `JWT_SECRET`, `CLIENT_SECRET` y el password de Postgres):

   ```powershell
   icacls D:\SoulForms\app\Soulmedical\backend\.env /inheritance:r /grant:r "*S-1-5-18:F" "*S-1-5-32-544:F"
   ```

   A partir de ahí, para editarlo hay que abrir el editor **como Administrador**.
7. Dejar el server viejo prendido **48 h más** (con el backend frenado) por si hay rollback.

### Rollback

Si hace falta volver al viejo durante las 48 h:

1. **En el server nuevo**: frenar el backend y hacer un dump (`mongodump` + `pg_dump`, mismos comandos del paso 11b). Ahí quedan las submissions que entraron en el nuevo.
2. Restaurar ese dump en el viejo (mismos comandos de restore del paso 11b, con las rutas del viejo).
3. Levantar el backend y el frontend del viejo.
4. Revertir el A record a la IP vieja.

Sin el paso 1, todo lo cargado en el server nuevo desde el cutover se pierde.

Pasadas las 48 h sin incidentes → apagar el viejo (o dejarlo apagado con disco disponible por otras 2 semanas). Después volver a subir el TTL del DNS a su valor normal.

---

## Paso 13 — Desplegar una actualización (checklist)

Cada vez que se publiquen cambios del código en este server. El orden importa: **las migraciones van antes de reiniciar el backend**, porque el backend corre con `synchronize: false` y `migrationsRun: false` (no crea tablas ni columnas solo). Si se reinicia sin migrar, los endpoints que usan la tabla nueva fallan con 500.

```powershell
cd D:\SoulForms\app\Soulmedical

# 0. Backup antes de tocar la BD (script del paso 9b)
& D:\SoulForms\app\scripts\backup-dbs.ps1

# 1. Backend: dependencias, build y migraciones pendientes
cd backend
npm ci
npm run build
npm run migration:show     # [ ] = pendiente, [X] = aplicada
npm run migration:run      # aplica solo las pendientes; si no hay, no hace nada
npm run migration:show     # confirmar que todas quedaron en [X]

# 2. Reiniciar el backend y verificar
# nssm no está en el PATH: ruta completa, en PowerShell como Administrador
& D:\SoulForms\tools\nssm\nssm.exe restart SoulFormsBackend
& D:\SoulForms\tools\nssm\nssm.exe status SoulFormsBackend
Get-Content D:\SoulForms\logs\backend.out.log -Tail 30

# 3. Frontend (Caddy sirve dist\ directo, no hace falta reiniciarlo)
cd ..
npm ci
npm run build
```

- [ ] Backup hecho.
- [ ] `migration:show` sin pendientes.
- [ ] `SoulFormsBackend` en `SERVICE_RUNNING` y sin errores en el log.
- [ ] Login y carga de un formulario OK en https://soulforms.com.co (Ctrl+F5).

> `migration:run` lee las credenciales de `backend\.env` (`DB_*`). Si una migración falla, el backend sigue con el esquema anterior: **no reiniciar**, revisar el error y, si hace falta, `npm run migration:revert` (deshace solo la última).
>
> El backup es el mismo script de la tarea programada (paso 9b).

---

## Troubleshooting común

| Síntoma | Causa | Fix |
|---|---|---|
| Backend no arranca: `MongoServerError` | `MONGO_URI` mal / Mongo bindIp mal | Revisar `.env` + `mongod.cfg` |
| Backend no arranca: `password authentication failed` | `DB_PASSWORD` del `.env` ≠ Postgres | Resetear con `ALTER USER postgres PASSWORD '…';` |
| Backend no arranca: `EADDRINUSE :3001` | Quedó corriendo la tarea programada `SoulForms` u otro `node` | `Unregister-ScheduledTask SoulForms` / `Get-NetTCPConnection -LocalPort 3001` para ver el PID |
| Backend arranca pero login falla con 500 | `JWT_SECRET` cambió | Copiar el EXACTO del viejo |
| Login OK pero todo da error de red en el navegador | `VITE_API_URL` viejo quedó compilado en `dist\` | Corregir `.env` del frontend + `npm run build` (paso 3) |
| Error `Origin ... no permitido por CORS` en el backend | Falta el origen en `FRONTEND_ORIGIN` | Agregarlo (separado por coma) y reiniciar el backend |
| `http://localhost` devuelve página vacía | Falta el bloque `http://localhost` en el Caddyfile | Ver paso 6a |
| Formulario se envía pero no sale el email | Variables de Graph todavía comentadas en `backend\.env` | Quitar los `#` (paso 2) y reiniciar el backend |
| Caddy no emite cert HTTPS | DNS todavía no apunta / puerto 80 o 443 cerrado | Esperar DNS + validar firewall (Let's Encrypt necesita el 80 o el 443 abiertos desde internet) |
| PDFs no se generan | Chrome no encontrado | Reinstalar Chrome en ruta default o setear `CHROME_PATH` en `.env` |
| Excel mapper no renderiza | LibreOffice no encontrado | Reinstalar en ruta default o setear `SOFFICE_PATH` en `.env` |
| Firmas/fotos no cargan en server nuevo | mongorestore no incluyó `form_assets.*` / `submission_files.*` | Re-dump con `--db=soulformsdb` + re-restore |
| `mongosh` / `mongodump` no se reconoce | No están en el PATH (mongosh ni siquiera está instalado) | Usar el script Node del paso 1 / ruta completa `C:\Program Files\MongoDB\Tools\100\bin\` |
| Backup falla con `pg_dump: error: ... password` | `pgpass.conf` mal formado o sin acceso para SYSTEM | Revisar formato `host:port:db:user:pass` y `icacls` (paso 9a) |

---

## Rutas y servicios de referencia

```
D:\SoulForms\
├── app\
│   ├── Soulmedical\         # Repo
│   │   ├── backend\.env     # ACL: SYSTEM + Administrators
│   │   ├── backend\dist\main.js
│   │   ├── .env             # VITE_API_URL / VITE_APP_URL (se aplican al compilar)
│   │   └── dist\            # Build frontend servido por Caddy
│   ├── caddy\
│   │   ├── caddy.exe
│   │   └── Caddyfile
│   └── scripts\
│       └── backup-dbs.ps1
├── backups\                  # mongo-*.archive + pg-*.backup + config-*.zip (ACL restringida)
├── secrets\
│   └── pgpass.conf           # ACL: SYSTEM + Administrators
├── db\                       # dbpath de Mongo (opcional, si lo movieron)
├── logs\
│   ├── backend.out.log
│   ├── backend.err.log
│   ├── backup.log
│   ├── caddy.log
│   ├── caddy-service.log
│   └── caddy-service.err.log
└── tools\
    └── nssm\nssm.exe
```

Servicios Windows:
- `MongoDB` (default)
- `postgresql-x64-18` (default EDB)
- `SoulFormsBackend` (NSSM — node dist\main.js)
- `SoulFormsCaddy` (NSSM — caddy run)

Task Scheduler:
- `SoulForms-Backup` (diario 03:00 como SYSTEM)
- ~~`SoulForms`~~ — **no debe existir** en este server (lo reemplaza `SoulFormsBackend`)
