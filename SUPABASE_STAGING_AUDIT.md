# Auditoría previa de Supabase staging

Fecha: 2026-12-23
Proyecto objetivo: `ezbppahdronmbroiqmmj` (`us-east-2`)
Alcance: cinco migraciones versionadas, pruebas pgTAP y controles de
autenticación de Edge revisados como dependencia de autorización.

## Conclusión

No ejecutar aún `db push`. La lectura estática encontró y corrigió un defecto
en la respuesta del limitador de solicitudes y una omisión en el rechazo de
teléfonos dentro de metadatos de auditoría. Las pruebas PostgreSQL de esos
cambios se añadieron, pero no pudieron ejecutarse: Docker/Podman y `psql` no
están disponibles. Tampoco se pudo consultar la historia remota ni completar
`supabase link`; el acceso CLI requiere autenticación y la conexión PostgreSQL
directa falla por la restricción IPv6 de esta red.

No se ejecutaron migraciones, no se desplegaron Edge Functions, no se crearon
usuarios ni invitaciones, y no se cambió ningún dato remoto.

## Orden y dependencias revisados

1. `20261222234200_core_private_schema.sql`: instala/prepara `pgcrypto`,
   esquemas y tipos, crea las tablas privadas, restricciones e índices, activa
   RLS, revoca ACL y crea helpers/triggers y la configuración inicial de
   consentimiento/retención.
2. `20261222234300_guest_operations.sql`: añade RPC de invitados y helpers de
   auditoría. Depende de las tablas, tipos y helpers de la migración 1.
3. `20261222234400_admin_operations_and_retention.sql`: añade el enlace de
   administrador, operaciones CRUD, consultas privadas y retención manual.
   Depende de los helpers y tablas anteriores.
4. `20261222234500_restricted_rpc_owners.sql`: crea roles internos sin login,
   aplica permisos mínimos, políticas RLS por rol, transfiere propiedad de RPC
   y concede ejecución solo a `service_role`. Depende de todas las funciones
   anteriores. Tras el error Hosted se actualizó localmente; revisar
   `SUPABASE_ROLE_MIGRATION_FIX.md` antes de aplicar.
5. `20261223000100_edge_rate_limits.sql`: añade buckets y RPC de cuota, usando
   el rol `wedding_guest_rpc_owner` creado en la migración 4.

El orden cronológico corresponde al grafo de dependencias. Las funciones
`SECURITY DEFINER` revisadas fijan `search_path = ''`; los objetos de tablas,
tipos y extensiones se referencian con esquema explícito. La instalación espera
el esquema `auth` de Supabase y que `pgcrypto` esté accesible en `extensions`;
si el proyecto ya tuviera `pgcrypto` instalado en otro esquema, hay que
confirmar su ubicación antes de aplicar las referencias `extensions.digest`
y `extensions.gen_random_bytes`.

## Hallazgos de seguridad

- **Tablas privadas:** RLS está habilitado para invitaciones, contactos,
  cartas, canciones, límites, allowlist, auditoría y política de retención.
  Las migraciones revocan permisos directos a `PUBLIC`, `anon`,
  `authenticated` y `service_role`; las pruebas contienen aserciones de ACL y
  acceso directo.
- **Invitados:** las RPC reciben el hash SHA-256 del token, comparan contra la
  invitación activa y establecen contexto transaccional antes de acceder a
  filas. La política del rol invitado limita invitaciones/contactos/límites a
  ese contexto. Los tokens originales no se guardan en la tabla.
- **Cartas, contactos y canciones:** el rol invitado no tiene lectura de cartas
  ni de canciones/remitentes; tampoco puede seleccionar columnas `email` o
  `phone`. La playlist devuelve título, artista, URL, dedicatoria y fecha, no
  el remitente ni el ID de invitación. Contactos consentidos solo se leen por
  RPC administrativa.
- **Administración:** el SQL no puede autenticar por sí mismo a una persona:
  los RPC privilegiados solo son ejecutables por `service_role` y reciben
  identidad/AAL como parámetros del backend confiable. La capa Edge revisada
  valida claims y usuario, issuer/audience/rol, correo confirmado, allowlist,
  TOTP verificado y `aal2` antes de llamar esos RPC. Es obligatorio mantener
  `SUPABASE_SERVICE_ROLE_KEY` solo en Edge y nunca exponerla al navegador.
- **Propietarios/RLS:** la versión local corregida crea
  `wedding_guest_rpc_owner` y `wedding_admin_rpc_owner` como `NOLOGIN`,
  `NOINHERIT`, `NOBYPASSRLS`, y rechaza si ya existen para evitar colisiones.
  El único miembro permitido es el rol confiable `postgres` para transferir y
  conservar la propiedad de funciones; no se concede membresía a roles API.
  El rol administrativo accede a cartas, contactos y auditoría solo a través
  de funciones que verifican al administrador.
- **Riesgo de datos iniciales:** la migración 1 inserta dos correos en la
  allowlist como filas `pending`; no crea cuentas Auth ni invitaciones. Son
  identificadores personales reales ya presentes en el código. No se
  insertaron en el proyecto remoto durante esta auditoría. Confirmar que se
  desea conservarlos en staging antes de la primera aplicación; las pruebas
  también asumen esas dos filas.

## Errores corregidos

1. `20261223000100_edge_rate_limits.sql`: el `CHECK` admitía como máximo 60
   solicitudes IP y 30 por token, pero la RPC incrementaba a 61/31 antes de
   lanzar `rate limit exceeded`. El `CHECK` fallaba primero con `23514`, por lo
   que Edge no reconocía su error y no podía responder con el HTTP 429
   previsto. Se permiten temporalmente los valores centinela 61/31; la RPC
   lanza su error esperado y la excepción revierte el incremento. Se añadieron
   pruebas de límites 60/61 y 30/31 y de que los contadores persistidos no
   exceden el límite.
2. `20261222234200_core_private_schema.sql` y
   `20261222234300_guest_operations.sql`: el control de PII rechazaba teléfonos
   en `reason`, pero no en `details` JSON. Se añadió la validación del mismo
   patrón al constraint de la tabla y al helper de escritura. Se añadieron
   pruebas de rechazo tanto en el helper como al insertar directamente.

Estos cambios solo afectan archivos locales. No se aplicaron a staging.

## Seguimiento del fallo de `ALTER ROLE` en Hosted

El operador reportó que las migraciones 1–3 terminaron y la migración 4 falló
en `ALTER ROLE guest_rpc_owner ... NOSUPERUSER`. Ese mensaje indica que el rol
existente tiene `SUPERUSER`; el usuario `postgres` de Supabase Hosted no puede
quitar ese atributo. La corrección local no altera ni elimina ese rol, usa
nombres específicos nuevos y crea atributos seguros desde el inicio.

El historial remoto no pudo verificarse en esta sesión. El error fue antes de
GRANT/policies/owner transfer de la migración 4; si el runner no usó una
transacción atómica, el bloque inicial pudo dejar un rol legacy creado. No se
debe reintentar hasta revisar `supabase migration list` y los catálogos
remotos usando las consultas de solo lectura en
[`SUPABASE_ROLE_MIGRATION_FIX.md`](SUPABASE_ROLE_MIGRATION_FIX.md). No se
modificaron migraciones 1–3 ni se creó una migración compensatoria.

## Pruebas y verificaciones reales

- Revisión manual de sintaxis/orden/funciones/RLS/GRANT/REVOKE/propietarios y
  lectura de `phase4_security.sql` y `phase4c_edge_rate_limits.sql`: completada.
  No equivale a ejecutar PostgreSQL ni a un análisis de parser.
- `npx supabase@3.8.0 link --project-ref ezbppahdronmbroiqmmj --yes`:
  **falló sin modificar el enlace local**; falta iniciar sesión o configurar
  `SUPABASE_ACCESS_TOKEN`.
- `npx supabase@3.8.0 migration list --remote=ezbppahdronmbroiqmmj`:
  **falló** con `DbConfigIpv6Error`; la CLI recomienda pasar una URL del pooler
  IPv4. No se obtuvo la historia remota, así que el estado de migraciones sigue
  sin verificar.
- `npx supabase@3.8.0 start`: **falló** porque no se encontró Docker ni Podman.
- `psql`: no está instalado/en `PATH`.
- Las pruebas SQL pgTAP existentes y las pruebas añadidas **no se ejecutaron**.
  No se simulan resultados.
- `git diff --check`: aprobado antes de crear este informe.

## Riesgos y bloqueos pendientes

- Obtener autenticación Supabase CLI y una URL de conexión de pooler IPv4 para
  staging. Guardar credenciales localmente fuera de Git y no compartirlas en
  chat/logs.
- Consultar `migration list` desde un entorno con acceso DB y confirmar que las
  cinco migraciones aparecen como pendientes antes de cualquier aplicación.
- Ejecutar `supabase start` y ambas pruebas pgTAP en un entorno local con Docker
  o Podman, o usar una base aislada de staging después de revisar el SQL.
- Las pruebas actuales inspeccionan `FOR UPDATE`, pero no sustituyen pruebas
  concurrentes con dos conexiones reales para cupos RSVP y cooldowns.
- Confirmar que `pgcrypto` esté instalado en el esquema esperado.
- Aprobar explícitamente los dos correos de allowlist que quedarían guardados
  como `pending` en staging, o cambiar la estrategia antes del push.

## Preparación de vínculo y comandos pendientes

El intento de vínculo no se completó porque no hay sesión/token de Supabase
disponible en este entorno. Después de autenticar el CLI localmente, el comando
es:

```powershell
npx.cmd --yes supabase@3.8.0 link --project-ref ezbppahdronmbroiqmmj --yes
```

Debido al bloqueo IPv6 actual, configurar localmente
`SUPABASE_STAGING_DB_URL` con la URI del pooler IPv4 de staging (incluyendo la
contraseña dentro del almacén seguro del entorno, nunca en el repositorio). La
consulta y el plan previos serían:

```powershell
npx.cmd --yes supabase@3.8.0 migration list --remote="$env:SUPABASE_STAGING_DB_URL"
npx.cmd --yes supabase@3.8.0 db push --remote="$env:SUPABASE_STAGING_DB_URL" --dry-run
```

**Comando de aplicación, no ejecutar sin autorización explícita y revisión
exitosa del estado/plan:**

```powershell
npx.cmd --yes supabase@3.8.0 db push --remote="$env:SUPABASE_STAGING_DB_URL" --yes
```

No usar `db reset` en remoto. Este informe no autoriza el comando de aplicación.
