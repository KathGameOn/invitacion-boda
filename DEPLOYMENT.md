# Preparación de CI/CD y publicación

Esta guía describe la configuración local de GitHub Actions, Cloudflare Pages y
los workflows manuales de Supabase. Crear los archivos no enlaza cuentas ni
ejecuta operaciones remotas. No se han aplicado migraciones ni desplegado
frontend o Edge Functions.

## CI

`.github/workflows/ci.yml` se ejecuta en pull requests hacia `master` y al
integrar cambios en `master`. Utiliza `npm ci`, Node.js `22.16.0`, Deno
`2.9.10` y acciones fijadas por SHA. Comprueba tipos, build, pruebas Edge y
administrativas, los verificadores Playwright, auditoría npm, `deno check` de
las trece funciones y valores parecidos a secretos en archivos versionados o
no ignorados. Los forks ejecutan CI, pero no reciben secretos ni despliegues
preview.

El escaneo local revisa el contenido actual del árbol de trabajo; no reemplaza
la rotación de credenciales que alguna vez se hayan filtrado ni un escaneo
histórico del repositorio.

## Cloudflare Pages

El workflow construye `dist` con `npm run build` y solo publica después de que
todo el job `validate` termine correctamente. Una integración a `master`
publica producción; un pull request del mismo repositorio genera un deployment
preview. La compilación de ambos entornos exige
`VITE_INVITATION_BACKEND=supabase` y falla si faltan el URL o la clave pública.
El modo mock local permanece sin cambios.

Configuración manual:

1. Crear en Cloudflare un proyecto Pages de carga directa y guardar su nombre.
   El workflow no crea proyectos ni dominios. Desactivar builds automáticos
   duplicados de Cloudflare; GitHub Actions será la única vía de publicación.
2. Crear los GitHub Environments `cloudflare-preview` y
   `cloudflare-production`, en **Settings → Environments**.
3. En cada Environment, configurar las variables `CF_PAGES_PROJECT_NAME`,
   `CLOUDFLARE_ACCOUNT_ID`, `VITE_SUPABASE_URL` y
   `VITE_SUPABASE_ANON_KEY`. Las variables `VITE_*` se incorporan al bundle y
   son públicas; usar el proyecto Supabase de staging en preview y el de
   producción en producción.
4. Agregar `CLOUDFLARE_API_TOKEN` como secreto separado por Environment.
   Crear tokens de API con el menor permiso Pages que Wrangler requiera para
   esa cuenta y proyecto. Limitar `cloudflare-production` a la rama `master`.
   Se recomienda aprobación para los previews; no exigirla en producción si
   se desea mantener el despliegue automático después del merge.
5. Añadir el dominio personalizado y validar HTTPS/DNS desde Cloudflare antes
   de compartir la invitación. No hay dominio de producción configurado en el
   repositorio.

El workflow no usa `service_role`, ni coloca credenciales privadas en `VITE_*`.
La clave anon/publishable y el URL de Supabase son configuración pública, no
controles de autorización. Los checks y escritura del token Cloudflare ocurren
en el paso de despliegue; no se pasan al proceso de build.

`public/_redirects` conserva el fallback SPA para `/`,
`/invitacion/:token` y `/admin`. `public/_headers` evita almacenar documentos y
rutas de invitación, cachea los recursos Vite con hash por un año, el audio por
un día y configura CSP, HSTS, `no-referrer`, `nosniff`, restricción de frames y
Permissions Policy. La CSP permite los estilos/fuentes de Google Fonts y las
conexiones HTTPS/WSS al dominio Supabase; si se cambian esos proveedores o se
usa un host Supabase personalizado, hay que actualizarla y volver a probarla.

Cloudflare puede registrar la ruta de petición que contiene el token aunque el
documento envíe `Referrer-Policy` y `Cache-Control: no-store`. Configurar y
verificar la retención/redacción de URL en logs y herramientas de observabilidad
del plan elegido; `_headers` no redacta logs. No publicar invitaciones reales
hasta cerrar este punto.

Las páginas de preview usan Supabase de staging, pero las Edge Functions solo
aceptan orígenes exactos mediante `EDGE_ALLOWED_ORIGINS`. Cada host preview
dinámico necesita una allowlist compatible; no abrir CORS con `*`. Hasta definir
un origen de staging estable y permitido, la vista puede cargarse pero las
operaciones conectadas al backend pueden ser rechazadas.

En el inventario actual no hay imágenes raster que convertir. El MP3 de
ambiente pesa aproximadamente 3.1 MB y ya se solicita con `preload="metadata"`
(o `none` en la pantalla de declinación); no se recomprime para evitar una
pérdida innecesaria. Las fuentes conservan preconnect y `display=swap`. Revisar
los tamaños de chunks que informa `vite build` tras cambios de dependencias.

## GitHub Environments para Supabase

Crear los Environments `supabase-staging` y `supabase-production`. Ambos deben
tener revisores requeridos; limitar producción a `master`. Configurar valores
separados en cada uno:

- Variable `SUPABASE_PROJECT_REF`.
- Secreto `SUPABASE_ACCESS_TOKEN`, limitado al mínimo acceso del proyecto.
- Secreto `SUPABASE_DB_PASSWORD` solo para `supabase-migrations.yml`.

El token de acceso de Supabase es una credencial de cuenta/proyecto; restringir
quién puede ejecutar y aprobar estos workflows. No sustituirlo por
`SUPABASE_SERVICE_ROLE_KEY`. El workflow de funciones usa `--use-api`, no
necesita Docker ni recibe la contraseña de la base.

Los secretos runtime de Edge se configuran por separado en el entorno seguro de
Supabase: `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `RATE_LIMIT_HMAC_SECRET` y
`EDGE_ALLOWED_ORIGINS`. No guardarlos en GitHub Pages, en el frontend, en
artefactos ni en logs.

## Migraciones y Edge Functions

Los workflows `supabase-migrations.yml` y `supabase-functions.yml` solo aceptan
`workflow_dispatch`; no se ejecutan al hacer push. Seleccionar staging o
producción activa la aprobación del GitHub Environment antes de acceder a sus
secretos.

El gate del Environment protege el job completo: antes de aprobarlo, revisar
el diff SQL y confirmar la prueba en staging. Después de la aprobación, el job
apunta directamente al `SUPABASE_PROJECT_REF` (no ejecuta `supabase link`),
lista la historia remota, muestra `supabase db push --dry-run` y aplica las
migraciones versionadas con `supabase db push --remote=<ref> --yes`. No hay una
pausa de aprobación entre el dry-run y la aplicación. Nunca usa `db reset`,
seed, `--include-all` ni se ejecuta al integrar código. El gate de GitHub no
sustituye la revisión técnica. El estado actual de Fase 4B sigue pendiente de
aprobación y las cinco migraciones existentes no han sido probadas/aplicadas
contra una base.

El workflow de Edge Functions es independiente, manual y protegido por el
mismo Environment; usa `supabase functions deploy --use-api`. No sobrescribe
`verify_jwt` en CLI: conserva `supabase/config.toml`, donde todas las funciones
delegan la validación JWT a sus controles existentes de Edge. Verificar Auth,
MFA/AAL2, CORS, secretos y funciones en staging antes de autorizar producción.

## Bloqueos antes de publicar

- Configurar y probar los cuatro GitHub Environments, tokens API y valores
  públicos/backend correspondientes.
- Crear un staging Supabase aislado; ejecutar allí las cinco migraciones,
  pgTAP, permisos RLS/GRANT, concurrencia, Auth/MFA y Edge Runtime. Docker no
  está disponible en el entorno de desarrollo actual.
- Revisar formalmente y aprobar la Fase 4B; esta fase solo prepara workflows.
- Definir un origen de preview compatible con la allowlist CORS exacta.
- Verificar redacción y retención de rutas con tokens en logs del hosting.
- Configurar dominio/DNS/HTTPS y validar las rutas públicas y `/admin` en
  Cloudflare.

Ninguno de estos pasos manuales se ejecutó durante esta fase.
