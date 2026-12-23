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
  pg_catalog.has_table_privilege('guest_rpc_owner', 'public.edge_rate_limit_buckets', 'SELECT')
  AND pg_catalog.has_table_privilege('guest_rpc_owner', 'public.edge_rate_limit_buckets', 'INSERT')
  AND pg_catalog.has_table_privilege('guest_rpc_owner', 'public.edge_rate_limit_buckets', 'UPDATE')
  AND pg_catalog.has_table_privilege('guest_rpc_owner', 'public.edge_rate_limit_buckets', 'DELETE'),
  'only the restricted guest RPC owner receives table operations'
);

SELECT extensions.ok(
  (
    SELECT pg_catalog.pg_get_userbyid(p.proowner) = 'guest_rpc_owner'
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
    WHERE m.roleid = 'guest_rpc_owner'::regrole
       OR m.member = 'guest_rpc_owner'::regrole
  ),
  'guest_rpc_owner has no role memberships'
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
RESET ROLE;

SELECT extensions.pass('service_role executed the dedicated rate-limit RPC successfully');

SELECT * FROM extensions.finish();
ROLLBACK;
