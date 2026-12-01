# Taller Órdenes

Aplicación web multiusuario para gestionar órdenes de trabajo de un taller mecánico:
API REST (NestJS + PostgreSQL) y una interfaz React con registro, inicio de sesión,
renovación y cierre de sesión, CRUD de órdenes propias y un listado administrativo de
solo lectura para cuentas `ADMIN`.

Proyecto de Desarrollo de Aplicaciones Web II, Evaluación 3 (producto computacional
terminado). Adapta el proyecto guía TaskBoard al dominio del taller: `Task` → `WorkOrder`,
`/tasks` → `/work-orders`.

## Problema

Los talleres pequeños suelen llevar las órdenes en cuadernos o mensajes, y se pierde
el seguimiento del estado de cada vehículo. Esta aplicación centraliza las órdenes de
trabajo con su estado, prioridad, fecha límite y costo estimado. Cada cuenta ve y
modifica únicamente sus propias órdenes; solo una cuenta `ADMIN` puede consultar, en
modo lectura, las órdenes de todos.

## Stack

NestJS 12 (ESM) · Prisma ORM 7 · PostgreSQL 18 en Docker · Passport JWT · bcrypt ·
Swagger/OpenAPI · React 19 · Vite 8 · TanStack Query 5 · Axios · React Router 7 ·
pnpm workspaces

## Estructura

```
apps/api     API REST (NestJS, Prisma, sesiones con refresh tokens, roles)
apps/web     Interfaz React (Vite)
infra        Docker Compose de PostgreSQL
```

## Requisitos

Node 24 LTS, pnpm 12.2.1, Git y Docker Desktop.

## Instalación y puesta en marcha

Los comandos son de PowerShell y se ejecutan desde la raíz del repositorio.

### 1. Variables de entorno

Cada `.env` es local y está ignorado por Git. Los `.env.example` sí se versionan.

```powershell
Copy-Item infra/.env.example infra/.env
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env
```

Genera **dos secretos distintos** y pégalos como `JWT_SECRET` y `JWT_REFRESH_SECRET`
en `apps/api/.env` (ejecuta el comando dos veces):

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

| Archivo         | Variable                 | Descripción                                                                        |
| --------------- | ------------------------ | ---------------------------------------------------------------------------------- |
| `infra/.env`    | `POSTGRES_*`             | Usuario, contraseña, base y puerto (5433) del contenedor.                          |
| `apps/api/.env` | `DATABASE_URL`           | Debe coincidir con los valores de `infra/.env`.                                    |
| `apps/api/.env` | `PORT`                   | Puerto de la API (3000).                                                           |
| `apps/api/.env` | `WEB_ORIGIN`             | Origen permitido por CORS (`http://localhost:5173`).                               |
| `apps/api/.env` | `JWT_SECRET`             | Secreto del access token, mínimo 32 bytes. La API no inicia sin él.                |
| `apps/api/.env` | `JWT_EXPIRES_IN`         | Vigencia del access en segundos, entre 60 y 3600 (900 = 15 min).                   |
| `apps/api/.env` | `JWT_REFRESH_SECRET`     | Secreto del refresh token, mínimo 32 bytes y **distinto** de `JWT_SECRET`.         |
| `apps/api/.env` | `JWT_REFRESH_EXPIRES_IN` | Vigencia absoluta de la familia de sesión, 60 a 2 592 000 s (1 209 600 = 14 días). |
| `apps/web/.env` | `VITE_API_URL`           | Origen público de la API. Es visible en el navegador: nunca pongas secretos aquí.  |

Si cambias un `.env`, reinicia el proceso correspondiente (NestJS o Vite).

### 2. Dependencias, base de datos y cliente

```powershell
pnpm install --frozen-lockfile
docker compose --env-file infra/.env -f infra/compose.yaml up -d
pnpm --filter @taller/api exec prisma migrate deploy --config prisma7.config.ts
pnpm --filter @taller/api exec prisma generate --config prisma7.config.ts
pnpm --filter @taller/api exec prisma migrate status --config prisma7.config.ts
```

La migración `20261123172458_refresh_tokens_and_roles` crea el enum `Role`, agrega
`users.role` (valor predeterminado `USER`, por lo que las cuentas existentes quedan como
`USER`) y crea `refresh_tokens`. Los datos de demostración son opcionales:
`pnpm --filter @taller/api exec prisma db seed --config prisma7.config.ts`.

### 3. Iniciar la API y la web

```powershell
pnpm dev        # API y web a la vez
# o por separado, en dos terminales:
pnpm dev:api
pnpm dev:web
```

| Qué                     | Dirección                      |
| ----------------------- | ------------------------------ |
| Interfaz web            | http://localhost:5173          |
| API                     | http://localhost:3000          |
| Swagger (documentación) | http://localhost:3000/api/docs |

## Uso de la interfaz

1. Abre http://localhost:5173 y pulsa **Necesito crear una cuenta**. La contraseña
   necesita al menos 15 caracteres. Las cuentas nuevas nacen como `USER`.
2. Crea órdenes con título, patente (`ABCD12` o `AB1234`), costo, prioridad, estado,
   fecha límite y descripción opcional. **Editar** envía solo los campos modificados;
   vaciar descripción o fecha envía `null`. **Eliminar** pide confirmación.
3. El listado muestra 20 órdenes por página (`skip`/`take`); usa **Anterior** y
   **Siguiente**. No existe un total: una página vacía indica que no hay más.
4. **Renovar sesión** rota el par de tokens. Si el access vence, las consultas se
   recuperan solas con una única renovación compartida.
5. **Cerrar sesión** revoca la familia en el servidor y limpia la caché privada. Si la
   API no responde, la sesión se cierra localmente y la interfaz avisa que el servidor
   no confirmó la revocación.
6. Una cuenta `ADMIN` ve además **Todas las órdenes** (solo lectura, con el
   propietario de cada orden). **Actualizar** vuelve a consultar el rol en `/auth/me`.

Recargar la página termina la sesión local: los tokens viven solo en memoria. Las
cuentas y órdenes permanecen en PostgreSQL.

### Promover y degradar una cuenta de ensayo

No hay endpoints públicos de promoción. Usa un correo `@example.test` de ensayo:

```powershell
$email = Read-Host 'Correo exacto de la cuenta de ensayo (@example.test)'
if ($email -cnotmatch '^[a-z0-9._+%-]+@example\.test$') { throw 'Correo de ensayo inválido.' }
"UPDATE users SET role = 'ADMIN' WHERE email = '$email' RETURNING email, role;" |
  docker compose --env-file infra/.env -f infra/compose.yaml exec -T db psql -X -v ON_ERROR_STOP=1 -U app -d taller
```

Para devolverla a `USER`, repite el bloque con `SET role = 'USER'`. El mismo access
vigente pasa de 200 a 403 en la ruta administrativa porque el rol se lee de PostgreSQL
en cada petición.

## API

Documentación interactiva en `/api/docs`. Para probar rutas protegidas en Swagger,
ejecuta `POST /auth/signup` o `POST /auth/login`, pulsa **Authorize** y pega el
`access_token` (sin la palabra `Bearer`). El `refresh_token` se pega en el cuerpo de
`/auth/refresh` y `/auth/logout`.

| Método | Ruta                     | Acceso  | Descripción                                                           |
| ------ | ------------------------ | ------- | --------------------------------------------------------------------- |
| POST   | `/auth/signup`           | Público | Crea una cuenta `USER` y emite el par de tokens (201).                |
| POST   | `/auth/login`            | Público | Emite el par de tokens (200) o responde 401.                          |
| POST   | `/auth/refresh`          | Público | Rota el refresh (200). Inválido, usado, vencido o revocado: 401.      |
| POST   | `/auth/logout`           | Público | Revoca la familia (200, `{ "ok": true }`). Credencial inválida: 401.  |
| GET    | `/auth/me`               | Access  | Identidad actual: `sub`, `email`, `name`, `role`.                     |
| POST   | `/work-orders`           | Access  | Crea una orden de la cuenta activa.                                   |
| GET    | `/work-orders`           | Access  | Lista solo sus órdenes (`skip`, `take` ≤ 100), también para `ADMIN`.  |
| GET    | `/work-orders/:id`       | Access  | Consulta una orden propia. UUID ajeno: 404.                           |
| PATCH  | `/work-orders/:id`       | Access  | Modifica una orden propia. UUID ajeno: 404.                           |
| DELETE | `/work-orders/:id`       | Access  | Elimina una orden propia. UUID ajeno: 404.                            |
| GET    | `/work-orders/admin/all` | `ADMIN` | Listado paginado de varios propietarios. `USER`: 403. Sin token: 401. |

Los cuatro POST de `/auth` limitan a 10 solicitudes por minuto por ruta e IP; la
siguiente devuelve 429. Si una prueba lo alcanza, espera un minuto.

## Pruebas y controles de calidad

```powershell
pnpm format:check
pnpm --filter @taller/api exec prisma validate --config prisma7.config.ts
pnpm --filter @taller/api exec prisma generate --config prisma7.config.ts
pnpm --filter @taller/api exec prisma migrate status --config prisma7.config.ts
pnpm --filter @taller/api lint
pnpm --filter @taller/api test
pnpm --filter @taller/api exec node --test checks/auth-settings.check.mjs   # 5 pruebas
pnpm --filter @taller/api build
pnpm --filter @taller/web lint
pnpm --filter @taller/web test                                              # 18 pruebas
pnpm --filter @taller/web build
git diff --check
```

### Prueba HTTP integral (API iniciada, PostgreSQL local encendido)

```powershell
pnpm --filter @taller/api exec node checks/session-flow.check.mjs
```

Crea dos cuentas `@example.test`, ejercita registro, rotación, reutilización, familia
independiente, carrera (dos renovaciones simultáneas → 200 y 401), logout idempotente,
propiedad (404 ajeno), `403/200` del listado administrativo y la baja de rol con el mismo
access, y borra sus cuentas al terminar. Solo funciona contra una API y base locales.
Termina con `Prueba integral aprobada.` Ejecútala en una ventana de rate limit limpia.

### Prueba de vencimiento

Edita temporalmente `apps/api/.env` con `JWT_EXPIRES_IN=60` y
`JWT_REFRESH_EXPIRES_IN=60`, reinicia la API, ejecuta la prueba (tarda ~65 s) y luego
restaura `900` y `1209600`:

```powershell
pnpm --filter @taller/api exec node checks/expiry.check.mjs
```

Espera `200` antes del vencimiento y dos `401` (access y refresh) después.

## Decisiones de diseño

- **Dos credenciales.** El access (15 min, `kind: "access"`, audiencia `taller-ordenes-web`)
  autoriza peticiones; el refresh (`kind: "refresh"`, audiencia `taller-ordenes-session`)
  solo renueva. Usan secretos distintos y la API rechaza un token en la ruta del otro.
- **Familia de sesión.** Cada login abre una familia con vigencia absoluta (14 días por
  defecto) fijada una sola vez. `jti` identifica la fila, `fid` la familia. PostgreSQL
  guarda el hash SHA-256 del token completo, nunca el token.
- **Rotación y reutilización.** Rotar crea el reemplazo y revoca el anterior en una sola
  transacción. Rotación y logout bloquean la misma fila inicial de la familia con
  `FOR UPDATE`, así dos renovaciones simultáneas con el mismo refresh dan 200 y 401, y la
  reutilización revoca la familia sin afectar otras sesiones de la cuenta.
- **Logout.** Revoca la capacidad de renovar la familia y es idempotente. Un access ya
  emitido sigue válido hasta su `exp` (15 min).
- **Rol vigente.** El JWT lleva el rol al emitirse, pero la API lo vuelve a leer de
  PostgreSQL en cada petición: cambiarlo surte efecto sin esperar el vencimiento.
- **Propiedad.** Cada orden guarda `ownerId`, tomado de `user.sub`. El cliente nunca lo
  envía (si lo hace, 400). Un UUID ajeno devuelve 404 incluso para `ADMIN`; el rol
  `ADMIN` solo habilita el listado global de solo lectura.
- **Contraseñas.** bcrypt con costo 12. El registro exige al menos 15 caracteres y como
  máximo 72 bytes UTF-8, sin recortar espacios.
- **Sesión en memoria.** Los tokens no se guardan en `localStorage`, `sessionStorage`,
  la URL ni variables `VITE_`. Las claves de consulta incluyen cuenta y sesión, y al
  abrir o cerrar sesión se cancela y vacía la caché de TanStack Query.
- **Renovación automática.** Un 401 de una ruta privada se vincula a la sesión y al
  access que lo originó, comparte una sola renovación y se repite una vez. El 401 de
  login, el 403 y el 429 de renovación quedan fuera; si el resultado de una rotación es
  incierto, se pide volver a entrar. Tras un timeout, error de red o 5xx de una escritura,
  la interfaz indica consultar el estado antes de repetirla.
- **Fechas.** La fecha límite es un día de calendario: se envía como medianoche UTC y se
  muestra en UTC. Editar otro campo omite `dueDate` y conserva el valor original.

## Avisos conocidos de dependencias

- Al ejecutar `pnpm peers check` puede aparecer una discrepancia entre TypeScript 6
  y el rango `^5.0.0` que declara `tsconfck`. Se conserva TypeScript de la línea base
  y no se ocultan los avisos con overrides.
- pnpm bloquea los scripts de instalación hasta autorizarlos. Las autorizaciones
  (`@prisma/engines`, `bcrypt`, `esbuild`, `prisma`) están en `pnpm-workspace.yaml`.

## Relación de evidencias C1 a C8

Commit evaluado: reemplaza `<commit>` por `git rev-parse HEAD`. Usa cuentas
`@example.test`, oculta tokens, contraseñas y hashes en capturas y no adjuntes `.env`.
Cada fila corresponde a una comprobación de la demostración.

| Nº  | Comprobación                    | Cómo reproducirla                                                                                                                                          | Código                                                                                   | Resultado esperado                                                                                                             |
| --- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| C1  | Migración y acceso              | `prisma migrate status`; en la web, entrar con A y B; en Swagger, `/auth/login` con clave errónea y `/auth/me` sin token.                                  | `prisma/migrations/20261123172458_*`, `schema.prisma`, `auth-settings.ts`, `auth/auth.*` | Migración aplicada; `/auth/me` con `role`; 401 de login distinto del 401 de ruta protegida.                                    |
| C2  | Rotación y cierre en la API     | `checks/session-flow.check.mjs` y `checks/expiry.check.mjs`.                                                                                               | `auth/session-tokens.service.ts`, `auth.controller.ts`                                   | Rotación 200, reuso 401, otra familia sigue viva, carrera 200/401 y luego 401, logout 200 y refresh 401, vencimiento 401.      |
| C3  | CRUD en el navegador            | Crear, editar solo el título, vaciar descripción y fecha, cancelar y confirmar borrado; cambiar A → B → A; recargar. Revisar `PATCH` en Network.           | `web/src/App.tsx`, `work-orders/*`, `tests/work-order-form.test.mjs`                     | `PATCH` solo con campos modificados (`null` borra); cancelar no envía `DELETE`; B no ve datos de A; recargar vuelve al acceso. |
| C4  | Permisos por rol                | Promover B a `ADMIN` (sección anterior), listar `/work-orders/admin/all`, `PATCH` sobre una orden de A, devolver B a `USER` y repetir con el mismo access. | `auth/roles.*`, `work-orders.controller.ts`, `jwt.strategy.ts`; `session-flow.check.mjs` | Listado global 200; orden ajena 404; tras degradar, el mismo access recibe 403 y la web retira **Todas las órdenes**.          |
| C5  | Renovación automática           | Con `JWT_EXPIRES_IN=60`, esperar 61 s y pulsar **Actualizar**; revisar Network.                                                                            | `web/src/api.ts`, `tests/session-refresh.test.mjs`                                       | Dos lecturas 401, un `POST /auth/refresh` 200 y dos lecturas repetidas 200.                                                    |
| C6  | Cierre y errores                | Revocar el refresh desde Swagger y pulsar **Renovar sesión**; **Cerrar sesión** con la API disponible y con la API detenida.                               | `web/src/auth/SessionRoot.tsx`, `web/src/api.ts` (`renewAccess`, `signOut`)              | Refresh 401 y vuelta al acceso con aviso; cierre confirmado vs. cierre local sin confirmación del servidor.                    |
| C7  | Tablero y controles             | Con 21 o más órdenes, avanzar y retroceder (`skip=20&take=20`); recorrer con Tab a 360 px.                                                                 | `web/src/App.tsx`, `web/src/index.css`                                                   | Paginación sin total, página vacía tratada, foco visible y controles operables con teclado.                                    |
| C8  | Pruebas, formato, lint y builds | Comandos de «Pruebas y controles de calidad» en el commit `<commit>`.                                                                                      | `apps/api/checks/*`, `apps/web/tests/*`                                                  | Todo en verde; 5 pruebas de configuración y 18 web.                                                                            |

## Equipo

| Integrantes       |
| ----------------- |
| Roberto Robles    |
| Francisco Chandia |
| Ruth Navarro      |
| Agustín Alvarez   |
