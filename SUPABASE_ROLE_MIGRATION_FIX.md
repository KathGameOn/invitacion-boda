# Corrección de migración de roles de Supabase staging

Fecha: 2026-12-23
Proyecto referido por el reporte del operador: `ezbppahdronmbroiqmmj`

## Revisión adicional de PostgreSQL 17 y propuesta

El grant automático de Supabase/PostgreSQL queda registrado como
`roleid=owner, member=postgres, grantor=supabase_admin` con `ADMIN TRUE`,
`SET FALSE`, `INHERIT FALSE`. Es intocable desde la conexión no-superuser.
Eso no impide crear una segunda fila de membresía para el mismo par
owner/member: el catálogo distingue cada grant por `roleid/member/grantor`.
Como `postgres` posee `ADMIN` mediante el grant de bootstrap, puede otorgarse
a sí mismo otra membresía explícita con `SET TRUE`, `INHERIT FALSE`,
`ADMIN FALSE`; esa fila queda concedida por `postgres`. La membresía de
bootstrap permanece intacta.

La propuesta para migración 4 es crear los owners sin `ROLE postgres` y luego
ejecutar, para cada owner:

```sql
GRANT wedding_guest_rpc_owner TO postgres
  WITH SET TRUE, INHERIT FALSE, ADMIN FALSE;
GRANT wedding_admin_rpc_owner TO postgres
  WITH SET TRUE, INHERIT FALSE, ADMIN FALSE;
```

En Hosted, el preflight debe aceptar exactamente las dos filas esperadas por
owner: bootstrap de `supabase_admin` (`true/false/false` para
ADMIN/SET/INHERIT) y grant operativo de `postgres` (`false/true/false`), sin
otros miembros ni grants. En el stack local, si `postgres` es superusuario,
solo se espera la fila explícita. No debe revocar ni actualizar la fila de
`supabase_admin`. El grant
`ADMIN` todavía permite a `postgres` conceder esa membresía a otros; el SQL de
la migración no lo hará y las pruebas deben detectar miembros API, pero esa
capacidad no puede quedar bloqueada mientras sobreviva el grant bootstrap.
Por eso, las credenciales de `postgres` siguen siendo altamente sensibles.

La migración 4 actual no aplica este diseño: usa `ROLE postgres`, no fija el
preflight sobre las tres opciones y rechaza roles existentes. No la cambié
porque aún no se sabe si la versión está registrada en staging. Si está
pendiente, se corrige esa migración; si está aplicada, se preserva y se añade
un forward-fix después de consultar el estado/objetos. Los tests pgTAP se ajustaron para el caso Hosted y el stack local superuser,
pero no se ejecutaron: no hay
PostgreSQL, `psql`, Docker ni Podman disponibles.

### Recuperación de staging

La documentación actual del Supabase CLI permite `supabase db reset
--remote=<ref>`: elimina entidades/esquemas de usuario y vuelve a aplicar las
migraciones locales; requiere confirmación explícita y puede dejar el proyecto
parcialmente reseteado si debe dividir el borrado en transacciones. **No borra
roles personalizados**, porque son objetos globales del clúster. Por eso no
soluciona por sí solo restos de roles creados por el intento fallido, y la
migración debe reconocer solo un estado parcial seguro sin modificar roles
ajenos.

Dado que no hay datos importantes y el historial/estado de roles del proyecto
actual no se verificó, un **proyecto de staging nuevo es la opción más segura**
para la primera validación completa; el proyecto actual debe conservarse para
diagnóstico hasta decidir. El proyecto nuevo seguirá teniendo el mismo grant
bootstrap, así que también necesita el diseño anterior. Un reset remoto solo
sería razonable tras inspeccionar migraciones, roles, Auth y datos; no se
ejecutó.

### Archivos y pruebas propuestos

- `supabase/migrations/20261222234500_restricted_rpc_owners.sql`: cambiar la
  creación/membresía y aceptar roles preexistentes únicamente tras verificar
  atributos seguros, ownership y las dos filas exactas; jamás alterar roles o
  grants de `supabase_admin`.
- `supabase/tests/phase4_security.sql` y
  `supabase/tests/phase4c_edge_rate_limits.sql`: comprobar las dos filas
  permitidas, sus grantors/opciones, ningún miembro adicional ni membresía de
  `anon`, `authenticated` o `service_role`, y capacidad efectiva de `SET ROLE`.
- `SUPABASE_STAGING_AUDIT.md`, `SUPABASE_ROLE_MIGRATION_FIX.md` y
  `supabase/README.md`: documentar el bootstrap, el flujo de reset y la
  diferencia entre las pruebas estáticas y las ejecutadas.
- `supabase/migrations/20261223000100_edge_rate_limits.sql`: no requiere por
  ahora cambio estructural; confirmar su owner transfer en la prueba de
  integración con el grant explícito.

Pruebas necesarias antes de autorizar el despliegue: levantar localmente un
stack PostgreSQL 17 y ejecutar todas las pruebas pgTAP; además, en un proyecto
descartable de Supabase, verificar que el grant explícito produce la segunda
fila sin tocar la de `supabase_admin`, que `SET ROLE` y las transferencias de
owner funcionan, y que no aparecen miembros API. No se ejecutaron operaciones
remotas ni se simularon estos resultados.

Fuentes:

- [PostgreSQL 17 — CREATE ROLE](https://www.postgresql.org/docs/17/sql-createrole.html)
- [PostgreSQL 17 — Role Attributes](https://www.postgresql.org/docs/17/role-attributes.html)
- [PostgreSQL 17 — GRANT](https://www.postgresql.org/docs/17/sql-grant.html)
- [PostgreSQL 17 — pg_auth_members](https://www.postgresql.org/docs/17/catalog-pg-auth-members.html)
- [PostgreSQL 17 source — user.c](https://github.com/postgres/postgres/blob/REL_17_STABLE/src/backend/commands/user.c)
- [PostgreSQL 17 source — pg_auth_members.h](https://github.com/postgres/postgres/blob/REL_17_STABLE/src/include/catalog/pg_auth_members.h)
- [Supabase CLI — db reset](https://supabase.com/docs/reference/cli/supabase-db-reset)

## Diagnóstico

El error no indica un defecto de sintaxis en `ALTER ROLE`. El bloque original
creaba `guest_rpc_owner` solo si no existía; si ya existía, seguía con:

```sql
ALTER ROLE guest_rpc_owner NOSUPERUSER ...;
```

El error específico de PostgreSQL —solo roles `SUPERUSER` pueden alterar un
rol que actualmente tiene `SUPERUSER`— indica que el nombre ya resolvía a un
rol superusuario. Es una colisión con un rol preexistente o un rol creado fuera
de este bloque; el `CREATE ROLE` original no puede haberle asignado
`SUPERUSER`, pues no lo especificaba y la conexión Hosted no es superusuario.
El rol `postgres` administrado por Supabase no puede quitar `SUPERUSER` a ese
rol. No se debe intentar elevar privilegios para repararlo.

La corrección evita alterar o eliminar el rol preexistente. Usa nombres de
aplicación (`wedding_guest_rpc_owner`, `wedding_admin_rpc_owner`), crea cada
rol con `NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOLOGIN NOINHERIT
NOBYPASSRLS`, y aborta si alguno de esos nombres ya existe. No reutiliza ni
silencia una colisión y no incluye `ALTER ROLE`.

`postgres` necesita poder hacer `SET ROLE` al nuevo propietario para transferir
funciones `SECURITY DEFINER`. Sin embargo, la cláusula `ROLE postgres` no
garantiza por sí sola `INHERIT FALSE`; y al crear el rol desde la conexión
Hosted no-superuser, el grant automático de `ADMIN` tampoco se puede retirar.
El preflight actual solo rechaza otros nombres de miembros y no detecta este
caso. No concede membresía intencional a `anon`, `authenticated` ni
`service_role`, pero no alcanza el requisito de opción `ADMIN FALSE` para
`postgres`.

La migración 4 también eliminó un barrido `REVOKE` que intentaba revocar ACL
sobre todos los esquemas/tablas/funciones/tipos/bases/tablespaces del clúster.
Es innecesario para roles nuevos y puede chocar con objetos administrados por
Supabase que el usuario `postgres` no posee. Ante una colisión de los nombres
nuevos, ahora se detiene antes de aplicar concesiones y requiere inspección.

## Auditoría de operaciones de roles

| Operación | Resultado local |
| --- | --- |
| Crear roles | `CREATE ROLE` con todos los atributos restrictivos explícitos |
| Alterar roles | Eliminado por completo; no se ejecuta `ALTER ROLE` |
| Roles preexistentes | Se consulta `pg_roles`; cualquier nombre objetivo existente provoca error y no se modifica |
| Propiedad | `ALTER FUNCTION ... OWNER TO` conserva los owners separados de invitado y administración |
| Membresías | `ROLE postgres` no fija todas las opciones; el preflight actual no detecta grants inseguros. Los tests nuevos sí exigen opciones exactas |
| Permisos de esquema | `CREATE` temporal en `public` para transferir funciones y revocado después |
| Migración 5 | La propiedad requiere `SET ROLE` al owner y `CREATE` en `public`; bloqueada hasta establecer/verificar una membresía segura |

Los roles internos no reciben `SUPERUSER`, `CREATEDB`, `CREATEROLE`,
`REPLICATION`, `LOGIN`, `INHERIT` ni `BYPASSRLS`. La transferencia de propiedad
no cambia la seguridad de funciones, RLS ni la autorización Edge.

## Estado remoto y seguridad de editar migración 4

No se consultó el historial remoto en esta sesión y no se ejecutó SQL remoto.
La consulta anterior de `migration list` no pudo completarse por falta de
autenticación/URL de conexión compatible; por tanto no afirmo que la versión 4
esté o no registrada.

Según el error reportado en la versión anterior de la migración, el fallo
sucedió durante el `ALTER ROLE`. Si la herramienta no envolvió el archivo
completo en una transacción, pudo haber cambios parciales; no se puede inferir
atomicidad por el mensaje de error. El rol legado superusuario
`guest_rpc_owner` no debe modificarse. La atomicidad y cualquier resto parcial
se deben confirmar con el historial y las consultas de catálogo de abajo.

La migración 4 ya contiene cambios locales previos para evitar alterar el rol
legado, pero su versión remota no se verificó y su preflight de membresía
sigue siendo insuficiente. En esta continuación **no se modificó la migración
4**: antes de editar un archivo de migración fallido se debe confirmar si
`20261222234500` figura aplicada. Si está aplicada, no reescribirla; documentar
objetos parciales y diseñar un forward-fix versionado. Si está pendiente, un
cambio local no se debe desplegar hasta corregir el preflight y validar cómo
aprovisionar los roles sin el grant automático de Hosted. No se creó una
migración compensatoria. Las migraciones 1, 2 y 3 no se editaron.

## Cambios locales

- `supabase/migrations/20261222234500_restricted_rpc_owners.sql`: nombres de
  rol específicos; atributos seguros desde `CREATE ROLE`; rechazo cerrado de
  colisiones; membresía de despliegue limitada a `postgres`; retiro de
  `ALTER ROLE` y del barrido global de ACL.
- `supabase/migrations/20261223000100_edge_rate_limits.sql`: referencia al
  nuevo rol invitado y dependencia de propiedad compatible con migración 4.
- `supabase/tests/phase4_security.sql` y
  `supabase/tests/phase4c_edge_rate_limits.sql`: verifican atributos,
  propietarios, los dos grants esperados por owner (el bootstrap inmutable y
  el grant explícito de `postgres`) y que ningún otro rol, incluidos los roles
  API, sea miembro de los owners.
- `SUPABASE_STAGING_AUDIT.md`: complementado con este diagnóstico y los
  límites de validación remota.
- `SUPABASE_ROLE_MIGRATION_FIX.md`: este informe.

## Pruebas posibles y resultado

- Inspección estática de migraciones 4 y 5, referencias a owners y aserciones
  pgTAP: realizada. La migración 5 conserva tabla RLS privada, permisos mínimos
  y `SECURITY DEFINER SET search_path = ''`; sus `UPSERT` serializan
  actualizaciones concurrentes por clave. Las transferencias de owner
  necesitan `SET ROLE` al destino y `CREATE` en el esquema, por lo que no
  evaden el bloqueo de membresía.
- Las pruebas PostgreSQL pgTAP no se ejecutaron: en este entorno no están
  disponibles Docker/Podman ni `psql`. No se simularon resultados.
- No se ejecutó `supabase migration list` exitosamente, `db push`, `db reset`,
  SQL remoto ni despliegues Edge.

## Verificación remota requerida (solo lectura)

Después de autenticar el CLI desde una máquina autorizada y conectada, comprobar
primero la historia:

```powershell
npx.cmd --yes supabase@3.8.0 migration list --remote=ezbppahdronmbroiqmmj
```

Si la red requiere el pooler IPv4, usar una URI de conexión del pooler guardada
localmente en `SUPABASE_STAGING_DB_URL`:

```powershell
npx.cmd --yes supabase@3.8.0 migration list --remote="$env:SUPABASE_STAGING_DB_URL"
```

En SQL Editor del proyecto staging, consultar el estado de roles, miembros y
funciones antes de decidir si se puede aplicar el archivo pendiente:

```sql
SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolreplication,
       rolcanlogin, rolinherit, rolbypassrls
FROM pg_catalog.pg_roles
WHERE rolname IN (
  'guest_rpc_owner', 'admin_rpc_owner',
  'wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'
)
ORDER BY rolname;

SELECT pg_catalog.pg_get_userbyid(roleid) AS granted_role,
       pg_catalog.pg_get_userbyid(member) AS member_role,
       pg_catalog.pg_get_userbyid(grantor) AS grantor_role,
       set_option, inherit_option, admin_option
FROM pg_catalog.pg_auth_members
WHERE roleid IN (
  SELECT oid FROM pg_catalog.pg_roles
  WHERE rolname IN (
    'guest_rpc_owner', 'admin_rpc_owner',
    'wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'
  )
)
OR member IN (
  SELECT oid FROM pg_catalog.pg_roles
  WHERE rolname IN (
    'guest_rpc_owner', 'admin_rpc_owner',
    'wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'
  )
)
ORDER BY granted_role, member_role;

SELECT p.proname, pg_catalog.pg_get_userbyid(p.proowner) AS owner,
       p.prosecdef, p.proconfig
FROM pg_catalog.pg_proc AS p
JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND (p.proname LIKE 'admin_%'
       OR p.proname IN (
         'resolve_invitation', 'submit_invitation_rsvp',
         'get_confirmed_playlist', 'withdraw_invitation_reminder_consent',
         'submit_invitation_letter', 'submit_invitation_song',
         'consume_guest_rate_limit'
       ))
ORDER BY p.proname;
```

En PostgreSQL 16 o posterior, las columnas `set_option`, `inherit_option` y
`admin_option` muestran las tres opciones efectivas; confirmar exactamente dos
filas por owner hacia `postgres`: `supabase_admin` con
`admin/set/inherit=true/false/false` y `postgres` con
`false/true/false`, sin ningún miembro adicional. En versiones anteriores,
detenerse: esta verificación y la sintaxis de opciones de membresía no están
disponibles. Las funciones de las migraciones 1–3 deben seguir con sus owners
previos hasta que migración 4 se aplique correctamente.

## Próximo paso seguro

1. Obtener `migration list` y el resultado de las consultas anteriores sin
   modificar la base.
2. Confirmar que migración 4 no está marcada aplicada y determinar si quedó
   únicamente algún rol legado o si existe algún objeto parcial.
3. Si está pendiente y no hay restos con los nuevos nombres, probar las
   migraciones en una base PostgreSQL local/aislada.
4. Revisar la salida de `db push --dry-run`; no ejecutar `db push` hasta tener
   autorización explícita y aprobación del estado remoto.

**No ejecutar aún `db push`.** Este informe no autoriza operaciones remotas.
