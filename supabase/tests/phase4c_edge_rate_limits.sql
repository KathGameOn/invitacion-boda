BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT extensions.no_plan();

SELECT extensions.ok(
  (
    SELECT c.relrowsecurity
    FROM pg_catalog.pg_class AS c
    WHERE c.oid = 'public.edge_rate_limit_buckets'::regclass
  ),
  'the edge rate-limit table has RLS enabled'
);

SELECT extensions.ok(
  NOT pg_catalog.has_table_privilege('anon', 'public.edge_rate_limit_buckets', 'SELECT')
  AND NOT pg_catalog.has_table_privilege('anon', 'public.edge_rate_limit_buckets', 'INSERT')
  AND NOT pg_catalog.has_table_privilege('authenticated', 'public.edge_rate_limit_buckets', 'SELECT')
  AND NOT pg_catalog.has_table_privilege('authenticated', 'public.edge_rate_limit_buckets', 'UPDATE')
  AND NOT pg_catalog.has_table_privilege('service_role', 'public.edge_rate_limit_buckets', 'SELECT')
  AND NOT pg_catalog.has_table_privilege('service_role', 'public.edge_rate_limit_buckets', 'DELETE'),
  'client and service roles have no direct rate-limit table privileges'
);

SELECT extensions.ok(
  pg_catalog.has_table_privilege('wedding_guest_rpc_owner', 'public.edge_rate_limit_buckets', 'SELECT')
  AND pg_catalog.has_table_privilege('wedding_guest_rpc_owner', 'public.edge_rate_limit_buckets', 'INSERT')
  AND pg_catalog.has_table_privilege('wedding_guest_rpc_owner', 'public.edge_rate_limit_buckets', 'UPDATE')
  AND pg_catalog.has_table_privilege('wedding_guest_rpc_owner', 'public.edge_rate_limit_buckets', 'DELETE'),
  'only the restricted guest RPC owner receives table operations'
);

SELECT extensions.ok(
  (
    SELECT pg_catalog.pg_get_userbyid(p.proowner) = 'wedding_guest_rpc_owner'
      AND p.prosecdef
      AND p.proconfig @> ARRAY['search_path=""']
    FROM pg_catalog.pg_proc AS p
    WHERE p.oid = 'public.consume_guest_rate_limit(bytea,bytea)'::regprocedure
  ),
  'rate-limit RPC is a guest-owned SECURITY DEFINER function with fixed search_path'
);

SELECT extensions.ok(
  pg_catalog.has_function_privilege(
    'service_role',
    'public.consume_guest_rate_limit(bytea,bytea)',
    'EXECUTE'
  )
  AND NOT pg_catalog.has_function_privilege(
    'anon',
    'public.consume_guest_rate_limit(bytea,bytea)',
    'EXECUTE'
  )
  AND NOT pg_catalog.has_function_privilege(
    'authenticated',
    'public.consume_guest_rate_limit(bytea,bytea)',
    'EXECUTE'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS p
    CROSS JOIN LATERAL pg_catalog.aclexplode(p.proacl) AS acl
    WHERE p.oid = 'public.consume_guest_rate_limit(bytea,bytea)'::regprocedure
      AND acl.grantee = 0
      AND acl.privilege_type = 'EXECUTE'
  ),
  'only service_role and the function owner can execute the rate-limit RPC'
);

SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_auth_members AS m
    WHERE (m.roleid = 'wedding_guest_rpc_owner'::regrole
       OR m.member = 'wedding_guest_rpc_owner'::regrole)
      AND NOT (
        m.roleid = 'wedding_guest_rpc_owner'::regrole
        AND m.member = 'postgres'::regrole
        AND (
          (
            m.grantor = (
              SELECT r.oid FROM pg_catalog.pg_roles AS r
              WHERE r.rolname = 'supabase_admin'
            )
            AND NOT (
              SELECT r.rolsuper FROM pg_catalog.pg_roles AS r
              WHERE r.rolname = 'postgres'
            )
            AND m.admin_option
            AND NOT m.set_option
            AND NOT m.inherit_option
          )
          OR (
            m.grantor = 'postgres'::regrole
            AND NOT m.admin_option
            AND m.set_option
            AND NOT m.inherit_option
          )
        )
      )
  )
  AND EXISTS (
    SELECT 1 FROM pg_catalog.pg_auth_members
    WHERE roleid = 'wedding_guest_rpc_owner'::regrole
      AND member = 'postgres'::regrole
      AND grantor = 'postgres'::regrole
      AND set_option
      AND NOT inherit_option
      AND NOT admin_option
  ),
  'the immutable bootstrap grant remains unchanged and postgres has a separate SET-only grant'
);
SELECT extensions.is(
  (
    SELECT pg_catalog.count(*)::integer
    FROM pg_catalog.pg_auth_members
    WHERE roleid = 'wedding_guest_rpc_owner'::regrole
      AND member = 'postgres'::regrole
  ),
  CASE WHEN (
    SELECT r.rolsuper FROM pg_catalog.pg_roles AS r
    WHERE r.rolname = 'postgres'
  ) THEN 1 ELSE 2 END,
  'the guest RPC owner has only the explicit grant, plus bootstrap on Hosted'
);
SELECT extensions.ok(
  (
    SELECT r.rolsuper FROM pg_catalog.pg_roles AS r
    WHERE r.rolname = 'postgres'
  )
  OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_auth_members AS m
    WHERE m.roleid = 'wedding_guest_rpc_owner'::regrole
      AND m.member = 'postgres'::regrole
      AND m.grantor = (
        SELECT r.oid FROM pg_catalog.pg_roles AS r
        WHERE r.rolname = 'supabase_admin'
      )
      AND m.admin_option
      AND NOT m.set_option
      AND NOT m.inherit_option
  ),
  'non-superuser Hosted retains the bootstrap row and local superuser setup needs none'
);

SELECT extensions.throws_ok(
  $$SELECT public.consume_guest_rate_limit(pg_catalog.decode(pg_catalog.repeat('ab', 31), 'hex'), NULL)$$,
  '22023',
  'invalid rate limit key',
  'rate limiter rejects key material that is not 32 bytes'
);

SET LOCAL ROLE service_role;
SELECT public.consume_guest_rate_limit(
  pg_catalog.decode(pg_catalog.repeat('cd', 32), 'hex'),
  NULL
);
SELECT extensions.lives_ok(
  $$SELECT public.consume_guest_rate_limit(
      extensions.digest(pg_catalog.convert_to('phase4c-ip-boundary', 'UTF8'), 'sha256'),
      NULL
    )
    FROM pg_catalog.generate_series(1, 60)$$,
  'the IP limit allows 60 requests in a minute'
);
SELECT extensions.throws_ok(
  $$SELECT public.consume_guest_rate_limit(
      extensions.digest(pg_catalog.convert_to('phase4c-ip-boundary', 'UTF8'), 'sha256'),
      NULL
    )$$,
  'P0001',
  'rate limit exceeded',
  'the IP limit rejects request 61 with the expected error'
);
SELECT extensions.lives_ok(
  $$SELECT public.consume_guest_rate_limit(
      NULL,
      extensions.digest(pg_catalog.convert_to('phase4c-token-boundary', 'UTF8'), 'sha256')
    )
    FROM pg_catalog.generate_series(1, 30)$$,
  'the token limit allows 30 requests in a minute'
);
SELECT extensions.throws_ok(
  $$SELECT public.consume_guest_rate_limit(
      NULL,
      extensions.digest(pg_catalog.convert_to('phase4c-token-boundary', 'UTF8'), 'sha256')
    )$$,
  'P0001',
  'rate limit exceeded',
  'the token limit rejects request 31 with the expected error'
);
RESET ROLE;

SELECT extensions.pass('service_role executed the dedicated rate-limit RPC successfully');
SELECT extensions.is(
  (
    SELECT b.request_count
    FROM public.edge_rate_limit_buckets AS b
    WHERE b.scope = 'ip'
      AND b.key_hash = extensions.digest(
        pg_catalog.convert_to('phase4c-ip-boundary', 'UTF8'),
        'sha256'
      )
  ),
  60,
  'rejected IP request does not persist a count above the configured limit'
);
SELECT extensions.is(
  (
    SELECT b.request_count
    FROM public.edge_rate_limit_buckets AS b
    WHERE b.scope = 'token'
      AND b.key_hash = extensions.digest(
        pg_catalog.convert_to('phase4c-token-boundary', 'UTF8'),
        'sha256'
      )
  ),
  30,
  'rejected token request does not persist a count above the configured limit'
);

SELECT * FROM extensions.finish();
ROLLBACK;
