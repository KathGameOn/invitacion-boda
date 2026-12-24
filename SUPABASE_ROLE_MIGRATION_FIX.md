# Corrección de migración de roles de Supabase staging

Fecha: 2026-12-23
Proyecto referido por el reporte del operador: `ezbppahdronmbroiqmmj`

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
funciones `SECURITY DEFINER`. La cláusula `ROLE postgres` al crear cada rol
establece ese camino únicamente desde el rol de despliegue confiable. La
migración comprueba que no existan miembros adicionales. No concede membresía
a `anon`, `authenticated` ni `service_role`. La pertenencia de `postgres` es
intencional y permanece para que migración 5 también pueda transferir la
propiedad de `consume_guest_rate_limit`; las funciones continúan siendo
propiedad de los roles internos con atributos no privilegiados.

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
| Membresías | `ROLE postgres` solo para habilitar `SET ROLE` del ejecutor; preflight/test rechaza otros miembros |
| Permisos de esquema | `CREATE` temporal en `public` para transferir funciones y revocado después |
| Migración 5 | Mantiene el rol invitado nuevo; usa la membresía de despliegue creada por migración 4 para la propiedad de la RPC |

Los roles internos no reciben `SUPERUSER`, `CREATEDB`, `CREATEROLE`,
`REPLICATION`, `LOGIN`, `INHERIT` ni `BYPASSRLS`. La transferencia de propiedad
no cambia la seguridad de funciones, RLS ni la autorización Edge.

## Estado remoto y seguridad de editar migración 4

No se consultó el historial remoto en esta sesión y no se ejecutó SQL remoto.
La consulta anterior de `migration list` no pudo completarse por falta de
autenticación/URL de conexión compatible; por tanto no afirmo que la versión 4
esté o no registrada.

Según el error reportado, el fallo sucedió inmediatamente después del bloque
`DO $roles$`, en el primer `ALTER ROLE`. Si la herramienta no envolvió la
migración completa en una transacción, ese bloque pudo haber creado
`admin_rpc_owner` antes del fallo; no alcanzó los `GRANT`, políticas RLS,
transferencias de propiedad ni la migración 5. El rol superusuario
`guest_rpc_owner` preexistente no debe modificarse. La atomicidad y cualquier
resto parcial se deben confirmar con el historial y las consultas de catálogo
de abajo.

La migración 4 se modificó localmente porque la corrección cambia el contenido
que se aplicaría cuando su versión siga pendiente. **No es seguro desplegar ese
archivo hasta confirmar que `20261222234500` no figura aplicada** y revisar el
estado de los roles/objetos. Si la versión aparece aplicada, no se debe
reescribir una migración aplicada: primero hay que documentar el estado real y
preparar un forward-fix versionado. No se creó una migración compensatoria.
Las migraciones 1, 2 y 3 no se editaron.

## Cambios locales

- `supabase/migrations/20261222234500_restricted_rpc_owners.sql`: nombres de
  rol específicos; atributos seguros desde `CREATE ROLE`; rechazo cerrado de
  colisiones; membresía de despliegue limitada a `postgres`; retiro de
  `ALTER ROLE` y del barrido global de ACL.
- `supabase/migrations/20261223000100_edge_rate_limits.sql`: referencia al
  nuevo rol invitado y dependencia de propiedad compatible con migración 4.
- `supabase/tests/phase4_security.sql` y
  `supabase/tests/phase4c_edge_rate_limits.sql`: verifican atributos,
  propietarios y que ningún rol API sea miembro de los roles internos; permiten
  únicamente la ruta del rol de despliegue `postgres`.
- `SUPABASE_STAGING_AUDIT.md`: complementado con este diagnóstico y los
  límites de validación remota.
- `SUPABASE_ROLE_MIGRATION_FIX.md`: este informe.

## Pruebas posibles y resultado

- Inspección estática de las dos migraciones, las referencias a owners y las
  aserciones pgTAP: realizada.
- `git diff --check`: ejecutar en la validación final local.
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
       admin_option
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

La columna `admin_option` de `pg_auth_members` verifica la opción de
administración; según la versión PostgreSQL también se pueden inspeccionar
`set_option` e `inherit_option`. Las funciones de las migraciones 1–3 deben
seguir con sus owners previos hasta que migración 4 se aplique correctamente.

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
