# Estado del proyecto

Última actualización: 2026-12-23 15:10:00, hora local UTC-05:00.
Fase activa: misión final de cierre, auditoría y preparación para publicación.

## Estado general

El frontend público de Fase 3, los archivos locales de Fase 4B/4C, las Edge
Functions y el panel administrativo de Fase 4D están en el repositorio. La
aplicación no está lista para producción: la Fase 4B sigue sin aprobación
formal y PostgreSQL, concurrencia, Supabase Auth/MFA y el runtime Edge no se
han verificado contra un stack local o de staging.

No se enlazó, migró, configuró ni desplegó el proyecto Supabase remoto. No se
crearon usuarios Auth, no se enviaron mensajes y no se publicó a GitHub.

## Preparación CI/CD de Fase 5

- Existe CI en `.github/workflows/ci.yml` para pull requests y `master`, con
  instalación reproducible, typechecks, build, pruebas, verificadores Playwright,
  auditoría npm, análisis de secretos y `deno check` de las trece funciones.
- Existe despliegue automático de Cloudflare Pages después de CI para `master`
  y previews para pull requests del mismo repositorio. El workflow usa
  `wrangler pages deploy dist`; no despliega Workers ni ejecuta despliegues
  automáticamente desde comandos locales.
- `public/_redirects` y `public/_headers` están preparados y se copiarán a
  `dist`. Se eliminaron los artefactos locales `.wrangler/`, que ya no se
  versionarán. No existe un archivo Wrangler que convierta el proyecto en
  Worker: Cloudflare debe crear o seleccionar un proyecto **Pages**.
- Los workflows manuales de Supabase están protegidos por GitHub Environments,
  no hacen push al integrar código y mantienen migraciones y funciones en
  trabajos separados con aprobación.
- Se validaron localmente typecheck frontend/Edge, build, los 5 contratos Edge,
  los 4 tests administrativos, ambos verificadores Playwright, `npm audit`,
  el escaneo de secretos y `deno check`; no se hicieron operaciones remotas.

## Funcionalidades implementadas

- Invitación pública por `/invitacion/:token`, estados RSVP, validación de
  cupos, persistencia mock, sobre/carta, música, información del evento,
  cartas, playlist y pantalla de declinación.
- Trece Edge Functions con endpoints específicos para invitados y
  administración; validación de entrada, JWT administrativo, allowlist,
  correo confirmado, TOTP/AAL2, límites de solicitudes, cooldowns, privacidad
  y exportación CSV protegida.
- Panel `/admin` con inicio de sesión, flujo TOTP, dashboard, búsqueda,
  estados RSVP, paginación de invitaciones, creación/edición, correcciones
  auditadas, revocación/regeneración de tokens, cartas, playlist, contactos,
  auditoría y acciones manuales de retención.
- Modo demo visible solo durante desarrollo; no autentica, no persiste
  invitaciones reales, no genera tokens reales y deshabilita escrituras y
  exportaciones. En producción no permite acceso demo.
- El dashboard no descarga contactos para calcular un conteo: en backend real
  esa métrica aparece como no disponible hasta contar con un RPC de agregado
  sin datos personales. Los resultados parciales de invitaciones se marcan
  explícitamente.
- Compatibilidad revisada y probada al actualizar `react-router-dom` a
  `7.18.8`; `npm audit` informa cero vulnerabilidades.

## Archivos creados en esta misión

- `PROJECT_STATUS.md`
- `src/pages/AdminPage.tsx`
- `src/pages/AdminPage.css`
- `src/services/adminPresentation.ts`
- `src/services/adminPresentation.test.mjs`
- `verify_admin.mjs`
- `supabase/functions/deno.lock` (generado por `deno check`, conserva versiones
  y hashes de dependencias Deno/npm).

## Archivos modificados en esta misión

- `src/App.tsx`: ruta administrativa con carga diferida.
- `package.json`, `package-lock.json`: scripts de verificación, actualización
  segura de React Router y axe-core de desarrollo.

No se modificó el diseño ni el flujo público. Las capturas previas de Fase 3
fueron restauradas tras ejecutar su verificador.

## Migraciones locales

1. `supabase/migrations/20261222234200_core_private_schema.sql`
2. `supabase/migrations/20261222234300_guest_operations.sql`
3. `supabase/migrations/20261222234400_admin_operations_and_retention.sql`
4. `supabase/migrations/20261222234500_restricted_rpc_owners.sql`
5. `supabase/migrations/20261223000100_edge_rate_limits.sql`

No se creó ni aplicó una migración durante esta misión. Las cinco anteriores
permanecen sin ejecutar contra una base PostgreSQL.

## Edge Functions

Invitados: `resolve-invitation`, `submit-rsvp`, `submit-letter`, `submit-song`,
`get-playlist`, `withdraw-consent`.

Administración: `admin-claim`, `admin-invitations`, `admin-letters`,
`admin-songs`, `admin-contacts`, `admin-audit`, `admin-retention`.

No existe aún un endpoint de agregado de dashboard, filtros de exportación
server-side ni una categoría persistida de invitación. El tipo individual /
pareja / grupo familiar de la interfaz solo sugiere cupos; el contrato actual
guarda nombre y cupos. La exportación existente entrega el conjunto completo
autorizado, no solo el filtro visual.

## Pruebas ejecutadas

- `npm run typecheck`: aprobado.
- `npm run typecheck:edge`: aprobado.
- `npm run build`: aprobado; el panel se genera como chunk separado.
- `npm run test:edge`: 5/5 aprobadas.
- `npm run test:admin`: 4/4 aprobadas, incluyendo rechazo de respuestas
  administrativas malformadas.
- `npm run verify:admin`: aprobado en escritorio, tablet y móvil; navegación,
  filtros, privacidad demo, exportación/escrituras deshabilitadas, análisis
  axe-core y bloqueo del modo demo en preview de producción.
- `npm run verify:phase3`: aprobado para estados RSVP, cupos, persistencia,
  cartas, playlist, declinación y escritorio/móvil. Las capturas existentes
  se restauraron después.
- `deno check` para las trece funciones: aprobado con Deno 2.9.10.
- `npm audit`: cero vulnerabilidades.
- `git diff --check`: aprobado.
- Revisión automática de texto versionable: no encontró claves privadas,
  valores `service_role` ni JWT incrustados. `.env` está ignorado y no está
  versionado; solo se registraron los nombres de variables, nunca sus valores.

## Pruebas pendientes o no verificables

- `supabase start` no pudo iniciar: no hay Docker ni Podman.
- `supabase test db` no pudo conectar a `127.0.0.1:54322` porque el stack local
  no está ejecutándose.
- No se ejecutaron migraciones, pgTAP, RLS/GRANT, límites de cupos bajo
  concurrencia ni pruebas de dos conexiones PostgreSQL.
- No se verificaron JWT/Auth, cuentas allowlist, correo confirmado, MFA TOTP,
  AAL2 ni RPC contra Supabase real o local.
- `deno test` del archivo `.mjs` existente no se ejecutó: ese test importa
  `typescript` como dependencia Node no declarada en el mapa de Deno. Su
  equivalente `npm run test:edge` sí pasó; `deno check` también pasó.
- No se hicieron pruebas con datos reales ni contra el proyecto remoto.

## Errores conocidos y riesgos de seguridad pendientes

- Falta un RPC/Edge endpoint de conteo agregado para consentimientos. El panel
  no consulta contactos desde el dashboard para evitar exponer PII solo para
  contar.
- Los filtros de cartas/canciones/contactos son de visualización; los CSV del
  backend no admiten esos filtros y exportan todos los registros autorizados.
- El modelo/RPC no persiste el tipo de invitación; crear un campo formal exige
  migración local, cambios de RPC/Edge y pruebas SQL antes de usarlo.
- El token continúa en el path `/invitacion/:token`, como exige la ruta
  aprobada. `Referrer-Policy` no elimina los registros de acceso del hosting o
  CDN; antes de producción hay que configurar redacción del path y retención
  mínima de logs, además de fallback SPA para rutas profundas.
- El límite de 20.000 invitaciones del resumen produce una indicación de total
  parcial si se alcanza. El RPC no devuelve un total agregado.
- La prueba de autenticación del panel usa solo el modo demo; una sesión real
  no debe considerarse validada hasta pasar Auth/MFA en un entorno aislado.

## Dependencias y herramientas

- Router: `react-router-dom@7.18.8`; su paquete mantiene reexportaciones para
  facilitar la migración de aplicaciones v6. La app usa rutas declarativas y
  pasó typecheck, build y verificación Playwright.
- Seguridad de dependencias: `npm audit` aprobó sin hallazgos.
- Node `v26.15.1`, npm `11.21.3`, Supabase CLI `3.8.0` vía `npx` y Deno
  `2.9.10` instalado en alcance de usuario.
- Docker/Podman y `psql` no están disponibles. WSL tampoco está instalado;
  Docker Desktop requeriría habilitar WSL/virtualización y posiblemente
  reiniciar Windows, por lo que no se instaló ni reinició el equipo.

## Variables de entorno necesarias

Frontend: `VITE_INVITATION_BACKEND=mock|supabase`, `VITE_SUPABASE_URL` y
`VITE_SUPABASE_ANON_KEY`.

Edge server-only: `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `RATE_LIMIT_HMAC_SECRET` y
`EDGE_ALLOWED_ORIGINS`. Nunca mover `SUPABASE_SERVICE_ROLE_KEY` a `VITE_*`.
No incluir valores en Git ni en documentación.

## Git y despliegues

- Rama: `master`.
- Commit base antes de esta misión: `1378a84` (`first commit :tada:`).
- Commit funcional de cierre: `58151a3` (`feat: finalize wedding admin and release readiness`).
- El commit de reporte anterior es `b7f97c7`. Esta última actualización se
  guarda en el commit local inmediatamente posterior; consultar `git log -1`
  para su hash exacto.
- `.env` está ignorado por `.gitignore`, no está trackeado y no se añadirá.
- Proyecto Supabase remoto: intacto; no se ejecutó `supabase link`, `db push`,
  migración, despliegue o modificación de Auth.
- Frontend/Edge: sin despliegues.
- Apagado: autorizado explícitamente, pero no ejecutado. Se encontró un
  servidor Vite preexistente iniciado antes de esta misión y el entorno puede
  ser compartido; no se interrumpió ese proceso ni se apagó el equipo.

## Próximos pasos ordenados

1. Proveer Docker/WSL2 o un PostgreSQL de prueba aislado; ejecutar migraciones,
   `supabase test db`, RLS/GRANT y concurrencia de RSVP/cooldowns.
2. Verificar Auth allowlist, correo confirmado, enrolamiento TOTP y AAL2 con
   cuentas de prueba, y ejecutar Edge Functions dentro del runtime Supabase.
3. Añadir, tras revisión SQL, un endpoint de conteo de consentimientos sin
   devolver correos/teléfonos.
4. Extender los RPC/Edge de exportación para aceptar filtros validados, o
   mantener visible que exportan todos los registros autorizados.
5. Decidir si la categoría de grupo debe persistirse; si sí, añadir columna y
   contratos nuevos con migración y pruebas locales.
6. Configurar en el hosting redacción/retención de tokens en access logs y
   fallback SPA. No conectar ni desplegar sin autorización adicional.

## Retomar en otra sesión

1. Leer este archivo y `supabase/README.md`.
2. No ejecutar `supabase link`, `supabase db push`, despliegues ni operaciones
   remotas sin una nueva autorización.
3. Confirmar Docker/WSL y PostgreSQL locales antes de intentar SQL.
4. Ejecutar `npm run typecheck`, `npm run typecheck:edge`, `npm run test:edge`,
   `npm run test:admin`, `npm run build`, `npm run verify:admin`,
   `npm run verify:phase3` y `npm audit`.
5. Configurar solo secretos server-side para Edge; nunca mostrar ni registrar
   sus valores. No tratar los datos demo como reales.
