# Supabase Fase 4B (pendiente de aprobación) y Fase 4C local

Este directorio contiene migraciones y pruebas locales. No se ha enlazado ni
modificado el proyecto remoto `ezbppahdronmbroiqmmj`; el `project_id` de
`config.toml` es solo el identificador del stack local. No se crean cuentas
Auth, invitaciones reales ni contraseñas.

## Componentes

- `migrations/20261222234200_core_private_schema.sql`: tablas, restricciones,
  índices, RLS, permisos cerrados por defecto, texto/versionado de consentimiento,
  política de retención y dos filas `pending` en `admin_users`.
- `migrations/20261222234300_guest_operations.sql`: resolución por hash de token,
  RSVP atómico, retirada de consentimiento, envíos con cooldown y lectura
  limitada de playlist.
- `migrations/20261222234400_admin_operations_and_retention.sql`: enlace de
  identidades Auth autorizadas, administración auditada y purga manual.
- `migrations/20261222234500_restricted_rpc_owners.sql`: roles RPC sin login,
  GRANT mínimos, políticas RLS internas y propiedad restringida de funciones.
- `migrations/20261223000100_edge_rate_limits.sql`: buckets transaccionales de
  límite por IP/token, con claves HMAC y acceso solo por RPC.
- `tests/phase4_security.sql`: pruebas pgTAP para permisos, flujos y reglas.
- `tests/phase4c_edge_rate_limits.sql`: permisos y ejecución del RPC de cuotas.
- `functions/`: Edge Functions de propósito específico para invitados y
  administración, servicios compartidos y pruebas locales de validación/CSV.

Las tablas están en `public`, pero `anon`, `authenticated` y `service_role`
carecen de privilegios directos sobre ellas. RLS está habilitado. Las únicas
políticas son para `guest_rpc_owner` y `admin_rpc_owner`, roles internos
`NOLOGIN`, `NOINHERIT` y `NOBYPASSRLS`; ninguna está dirigida a `PUBLIC` ni a
roles de cliente. El rol invitado queda limitado por contexto transaccional al
hash validado y al ID de su invitación. El rol administrativo recibe permisos
de tabla mínimos y solo se usa desde RPC que vuelven a comprobar allowlist,
correo verificado y AAL2. `app_private` no se expone por la API.

Los RPC públicos pertenecen a esos roles restringidos, no a `postgres`. Dos
helpers pequeños propiedad de `postgres` verifican el correo Auth confirmado
y devuelven la playlist sin remitentes; su ejecución está concedida solo al rol
RPC correspondiente. `service_role` no tiene permisos de tabla ni puede llamar
directamente esos helpers.

Los RPC públicos solo tienen `EXECUTE` para `service_role` y sus propietarios
internos no tienen login. Las Edge Functions locales de 4C validan el token y
la identidad administrativa, y llaman únicamente RPC explícitas. **No llamar
RPC desde el navegador ni poner la clave `service_role` en una variable
`VITE_*`.**

`service_role` conserva el `BYPASSRLS` administrado por Supabase; RLS por sí
solo no lo restringiría. La denegación de acceso directo se basa en revocar
sus ACL de tabla y en concederle solo `EXECUTE` sobre los RPC. Al invocar un
RPC `SECURITY DEFINER`, PostgreSQL cambia al propietario interno
(`guest_rpc_owner` o `admin_rpc_owner`), que es `NOBYPASSRLS`, no tiene login
ni membresías y queda limitado por sus ACL y políticas RLS. Así las Edge
Functions pueden usar la clave de servidor para la llamada autorizada sin
obtener lectura/escritura directa de las tablas.

## Aplicar y probar localmente

Requisitos: Supabase CLI y Docker Desktop disponibles. Estas instrucciones
levantan exclusivamente el stack local:

```powershell
supabase start
supabase db reset
supabase test db
supabase stop
```

`db reset` aplica las migraciones locales a la base local y puede borrar datos
locales de prueba. No ejecutar `supabase link`, `supabase db push` ni comandos
de despliegue para este proyecto sin autorización expresa. Antes de cualquier
aplicación remota se debe hacer una revisión independiente del SQL y probarlo
en un proyecto de staging.

Las pruebas crean fixtures Auth ficticios dentro de la transacción de prueba;
se revierten al terminar y no crean usuarios en el proyecto remoto. La fecha
del evento de la política de retención (4 de febrero de 2027) se tomó de
`src/data/eventConfig.ts`; confirmar que siga siendo la fecha aprobada antes de
aplicar la migración.

## Revisión manual de permisos

En la base local, comprobar que todas las tablas privadas tienen RLS y no hay
permisos directos para los roles de cliente:

```sql
select c.relname, c.relrowsecurity
from pg_catalog.pg_class as c
join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'invitations', 'invitation_contacts', 'letters', 'songs',
    'invitation_submission_limits', 'admin_users', 'admin_audit_log',
    'consent_policy_versions', 'event_retention_policy'
  )
order by c.relname;

select
  has_table_privilege('anon', 'public.invitations', 'SELECT') as anon_can_read,
  has_table_privilege('authenticated', 'public.invitations', 'SELECT') as user_can_read,
  has_table_privilege('service_role', 'public.invitations', 'SELECT') as service_can_read_directly;
```

Las tres columnas de permisos deben ser `false`. Los RPC están autorizados
selectivamente para `service_role`; `PUBLIC`, `anon` y `authenticated` no
pueden ejecutarlos. `service_role` es una credencial de servidor de alto
privilegio, no un sustituto de Auth: cada Edge Function administrativa debe
validar el JWT de Supabase Auth, la fila activa por `auth_user_id` y `aal2`
antes de llamar al RPC. Debe comprobar además un factor TOTP verificado, y
derivar `p_actor_id` del `sub` del JWT validado (nunca del cuerpo de la
petición). Para `claim_admin_access`, `p_auth_user_id` debe ser ese mismo `sub`;
no aceptar un ID de usuario del cuerpo. El RPC vuelve a comprobar que el ID
corresponda a correo confirmado y allowlist activa; `p_actor_aal` no sustituye
la validación JWT/MFA en Edge.

La conexión PostgreSQL de estos RPC usa la credencial `service_role`: dentro de
ella PostgreSQL no puede demostrar que los parámetros de actor/AAL provengan
del JWT del navegador. Son afirmaciones del backend confiable, no prueba
criptográfica de identidad. El contrato obligatorio de 4C es verificar firma,
issuer, audience, expiración y `sub` del bearer token con Supabase Auth;
consultar el factor MFA verificado y exigir TOTP + AAL2 para operaciones
sensibles; comprobar correo confirmado y fila `admin_users` activa; derivar
los parámetros de actor/AAL de esos datos verificados, ignorando cualquier
campo homónimo del body. Para el enlace inicial debe verificar que el `sub`
presentado por Auth sea el usuario cuyo correo confirmado está en la allowlist.
También debe exigir TOTP verificado + AAL2 antes de ejecutar el enlace. No se
simula esa verificación dentro de PostgreSQL.

Los motivos de auditoría están limitados a 500 caracteres y el escritor rechaza
patrones de correo, teléfono, token y credenciales; `admin_audit_log` aplica
restricciones equivalentes al motivo y bloquea además correo, token y
credenciales en los detalles JSON. Los detalles están limitados a 2 KB y deben seguir
siendo metadatos operativos de una lista permitida, nunca copias de contactos
ni respuestas privadas. La detección por patrones no sustituye una revisión
de los campos que cada RPC agrega al registro.

## Secretos y configuración de Edge Functions

- El frontend usa `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` y
  `VITE_INVITATION_BACKEND=mock|supabase`. El modo predeterminado es `mock`;
  seleccionar `supabase` sin ambas variables públicas produce un error visible.
  Todo `VITE_*` termina en el bundle y no puede contener secretos.
- Para Edge Functions, configurar `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`, `RATE_LIMIT_HMAC_SECRET` y
  `EDGE_ALLOWED_ORIGINS` como variables del entorno local de funciones o como
  secretos de Edge. `RATE_LIMIT_HMAC_SECRET` debe ser aleatorio y tener al
  menos 32 caracteres; por ejemplo, generarlo con
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
  No guardar el resultado en Git.
- `EDGE_ALLOWED_ORIGINS` es una lista separada por comas de orígenes exactos,
  con esquema/puerto y sin comodines ni rutas (por ejemplo,
  `http://localhost:5173`). Debe configurarse con el dominio de producción
  antes de desplegar.
- La clave `SUPABASE_SERVICE_ROLE_KEY` se usa solo dentro de Edge Functions
  para ejecutar RPC con permisos explícitos. Nunca se envía al navegador ni se
  guarda en migraciones, logs, `src/` o variables `VITE_*`.
- Las funciones invitadas reciben el token en el cuerpo JSON, aceptan solo el
  formato base64url canónico de 43 caracteres, calculan SHA-256 sobre el texto
  UTF-8 y pasan únicamente sus 32 bytes al RPC. Token, hash, contacto y
  contenido de cartas no se escriben en logs.
- Cada función administrativa valida la firma del JWT mediante
  `auth.getClaims(token)` del SDK y confirma su vigencia/usuario con
  `auth.getUser(token)`. También valida `iss`, `aud`, `sub`, correo confirmado,
  allowlist, factor TOTP verificado y `aal2`. La identidad/aal enviada a los
  RPC se deriva de ese contexto; esos campos no se aceptan en el body.
  `admin_users.status = 'active'` se vuelve a comprobar dentro de cada RPC
  administrativo. `admin-claim` solo vincula el `sub` autenticado con el
  correo confirmado de la allowlist pendiente.
- `config.toml` usa `verify_jwt = false` para que las invitaciones públicas
  puedan llamar funciones sin una sesión Auth. Las operaciones administrativas
  hacen validación criptográfica propia dentro de Edge antes de cualquier RPC;
  esto es un control obligatorio, no una excepción para pruebas.
- El RPC `admin_create_invitation` y el de regeneración entregan el token
  original una sola vez al backend. La respuesta HTTP de Edge debe llevar
  `Cache-Control: no-store` y `Referrer-Policy: no-referrer`; el documento web
  también define `meta name="referrer"` y `public/_headers` lo envía como
  cabecera del hosting estático. Los RPC crean/regeneran el token una
  sola vez, y la respuesta administrativa no se cachea.
- El token debe aparecer en la ruta SPA por decisión funcional. El hosting/CDN
  podría registrar esa ruta aunque Edge no registre el cuerpo; configurar
  redacción del segmento `/invitacion/:token` y retención mínima de logs antes
  de producción.
- El RPC `consume_guest_rate_limit` y la tabla privada de 4C aplican 60
  solicitudes/IP/minuto y 30 solicitudes/token/minuto mediante HMAC-SHA-256,
  con ventana transaccional compartida entre isolates. La función usa los
  encabezados de IP inyectados por la plataforma; antes de producción hay que
  confirmar en staging cuál encabezado confiable entrega el gateway. Los
  cooldowns de 30 s por invitación/tipo siguen siendo transaccionales en SQL.
- `get_confirmed_playlist` no devuelve quién envió la canción. No hay RPC de
  lectura de cartas para invitados. Las cartas solo se leen mediante el RPC
  administrativo autorizado.

## Integridad, auditoría y retención

- RSVP bloquea la fila de invitación con `FOR UPDATE`, verifica `pending` y
  actualiza en la misma transacción. Un constraint también impide que
  `attending_seats` exceda `max_seats`.
- Cartas y canciones requieren estado `confirmed`; el registro de cooldown se
  bloquea y actualiza dentro de la misma transacción.
- Si no hay consentimiento activo, el RSVP ignora correo/teléfono. Si hay
  consentimiento y la respuesta es confirmada, conserva el texto/versionado,
  fecha y datos aportados. No se retienen contactos de quien declina. Retirar
  consentimiento vacía el contacto y conserva el estado de retirada.
- Correcciones RSVP y acciones de administración escriben una fila de auditoría
  con actor, motivo y metadatos saneados; nunca token, contacto o cuerpo de carta.
- La fecha del evento y el plazo de 90 días están en `event_retention_policy`.
  El contacto no tiene fecha automática: un administrador debe programarla
  después de los recordatorios y del evento. `admin_purge_expired_data` es
  manual y rechaza ejecutar antes de los plazos aplicables. No hay cron ni
  recordatorios automáticos.
- Las exportaciones CSV de canciones y contactos neutralizan celdas que
  comiencen (tras espacios/control) con `=`, `+`, `-`, `@`, tab o retorno de
  carro, además de entrecomillar y escapar los campos. El RPC de contactos
  solo devuelve contactos consentidos de invitaciones confirmadas y registra
  el motivo de acceso.

## Alcance de las pruebas y pendientes

`phase4_security.sql` comprueba los GRANT/RLS efectivos, las audiencias de las
políticas, propietarios y `search_path` de RPC, límites RSVP, privacidad,
cooldowns, rotación/revocación de tokens y auditoría. También verifica que las
operaciones RSVP/cartas/canciones contienen los bloqueos `FOR UPDATE` usados
para serializar concurrencia. Incluye una llamada real de RPC bajo
`SET ROLE service_role`, un intento de lectura directa y operaciones
administrativas no autorizadas. Las pruebas SQL no pueden demostrar que una
Edge Function vincule esos parámetros con un JWT/MFA real; las pruebas de Auth
requieren un stack local con usuarios de prueba y todavía no se han ejecutado.
`phase4c_edge_rate_limits.sql` verifica la tabla/ACL y ejecuta el RPC bajo
`SET ROLE service_role`. Las pruebas automatizadas Node de `functions/tests`
cubren validación de tokens/entradas, motivos de auditoría y CSV, pero no
reemplazan pruebas de integración. Esta inspección estructural no sustituye una
prueba de contención con dos conexiones concurrentes; debe ejecutarse con una
invitación desechable en una base local/staging antes de producción. Para el
límite de cupos, crear una invitación con dos plazas; en dos sesiones llamar
simultáneamente al mismo token confirmando 2 y 1 asistentes. Mantener A abierta
hasta que B espere y luego confirmar A: debe ganar una sola respuesta y el
resultado final debe permanecer dentro del máximo. Repetir la llamada con el
mismo token y otro conteo: debe recibir `response already recorded`. Para cartas
y canciones, lanzar dos envíos simultáneos del mismo tipo y token: una sesión
debe esperar y, tras el commit de la primera, recibir
`submission cooldown active`. No hacer estas pruebas con invitaciones reales.

## Fase 4C local

Las funciones están separadas por finalidad: `resolve-invitation`,
`submit-rsvp`, `submit-letter`, `submit-song`, `get-playlist`,
`withdraw-consent`, `admin-claim`, `admin-invitations`, `admin-letters`,
`admin-songs`, `admin-contacts`, `admin-audit` y `admin-retention`. No existe
un endpoint que acepte nombres RPC arbitrarios. El frontend conserva el modo
simulado como predeterminado; para la integración local, cambiar
`VITE_INVITATION_BACKEND=supabase` solo después de levantar y configurar el
stack local. No se creó interfaz administrativa ni se conectó el frontend a
Supabase automáticamente.

Desde la raíz, y solo después de disponer de Supabase CLI y Docker:

```powershell
supabase start
supabase db reset
supabase functions serve --env-file supabase/functions/.env
```

Configurar `supabase/functions/.env` localmente con las variables anteriores;
no copiar valores al README. La CLI/stack local no está disponible en el
entorno actual, por lo que estas instrucciones no se ejecutaron. La publicación
requiere primero revisar/aplicar migraciones en staging, verificar el
encabezado IP confiable, probar Auth/MFA, RLS/RPC, CORS y concurrencia, y
confirmar el origen web de producción. No ejecutar `supabase link`, `supabase
db push` ni despliegues como parte de esta fase.

Verificaciones locales disponibles:

```powershell
npm.cmd run typecheck
npm.cmd run typecheck:edge
npm.cmd run build
npm.cmd run test:edge
npm.cmd run test:admin
npm.cmd run verify:secrets
npm.cmd run verify:phase3
npm.cmd run verify:admin
npm.cmd audit --audit-level=low
```

El frontend usa `react-router-dom` 7.18.8. La verificación y los resultados
actuales de dependencias se registran en `PROJECT_STATUS.md` y se repiten en
CI; no se debe inferir que Auth/MFA o PostgreSQL han sido validados por un
build exitoso.

Siguen fuera de alcance los recordatorios automáticos, tareas programadas de
retención y el despliegue remoto. La Fase 4B no se declara aprobada.

## CI/CD manual de Fase 5

Los workflows manuales, sus GitHub Environments requeridos, secretos por
entorno y la secuencia de revisión de migraciones están documentados en
[`../DEPLOYMENT.md`](../DEPLOYMENT.md). La creación de esos workflows no ejecuta
operaciones remotas. La Fase 4B continúa pendiente de aprobación y las
migraciones no se aplicarán hasta contar con una base aislada validada y
aprobación explícita mediante el Environment de GitHub correspondiente.

