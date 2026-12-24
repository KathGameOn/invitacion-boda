BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT extensions.no_plan();

-- Fixtures transaccionales: no son cuentas/invitaciones de producción.
INSERT INTO auth.users (
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
VALUES
  (
    '00000000-0000-0000-0000-000000000041',
    'authenticated',
    'authenticated',
    'andresgvelasquezdev@gmail.com',
    '',
    pg_catalog.clock_timestamp(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    pg_catalog.clock_timestamp(),
    pg_catalog.clock_timestamp()
  ),
  (
    '00000000-0000-0000-0000-000000000042',
    'authenticated',
    'authenticated',
    'kathalina.unad@gmail.com',
    '',
    pg_catalog.clock_timestamp(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    pg_catalog.clock_timestamp(),
    pg_catalog.clock_timestamp()
  ),
  (
    '00000000-0000-0000-0000-000000000099',
    'authenticated',
    'authenticated',
    'unauthorized@example.test',
    '',
    pg_catalog.clock_timestamp(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    pg_catalog.clock_timestamp(),
    pg_catalog.clock_timestamp()
  );

SELECT extensions.is(
  (SELECT pg_catalog.count(*)::integer FROM public.admin_users),
  2,
  'allowlist has exactly the two approved emails'
);
SELECT extensions.is(
  (SELECT pg_catalog.count(*)::integer
   FROM public.admin_users
   WHERE status = 'pending' AND auth_user_id IS NULL),
  2,
  'allowlist migration creates pending rows without Auth links'
);
SELECT extensions.is(
  (SELECT pg_catalog.count(*)::integer
   FROM public.admin_users
   WHERE authorized_email IN (
     'andresgvelasquezdev@gmail.com',
     'kathalina.unad@gmail.com'
   )),
  2,
  'only approved email addresses are seeded'
);

SELECT extensions.ok(
  (
    SELECT pg_catalog.bool_and(c.relrowsecurity)
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = ANY (ARRAY[
        'invitations',
        'invitation_contacts',
        'letters',
        'songs',
        'invitation_submission_limits',
        'admin_users',
        'admin_audit_log',
        'consent_policy_versions',
        'event_retention_policy'
      ])
  ),
  'RLS is enabled on every private table'
);
SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    CROSS JOIN pg_catalog.unnest(
      ARRAY['anon', 'authenticated', 'service_role']::text[]
    ) AS roles(role_name)
    CROSS JOIN pg_catalog.unnest(
      ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']::text[]
    ) AS privs(privilege_name)
    WHERE n.nspname = 'public'
      AND c.relname = ANY (ARRAY[
        'invitations',
        'invitation_contacts',
        'letters',
        'songs',
        'invitation_submission_limits',
        'admin_users',
        'admin_audit_log',
        'consent_policy_versions',
        'event_retention_policy'
      ])
      AND pg_catalog.has_table_privilege(role_name, c.oid, privilege_name)
  ),
  'anon, authenticated, and service_role have no direct privileges on private tables'
);
SELECT extensions.ok(
  NOT pg_catalog.has_table_privilege('anon', 'public.invitations', 'INSERT')
  AND NOT pg_catalog.has_table_privilege('anon', 'public.invitations', 'UPDATE')
  AND NOT pg_catalog.has_table_privilege('authenticated', 'public.invitations', 'INSERT')
  AND NOT pg_catalog.has_table_privilege('authenticated', 'public.invitations', 'UPDATE'),
  'anon and authenticated have no direct invitation write privileges'
);
SELECT extensions.ok(
  NOT pg_catalog.has_table_privilege('authenticated', 'public.admin_users', 'UPDATE')
  AND NOT pg_catalog.has_table_privilege('authenticated', 'public.admin_users', 'INSERT'),
  'authenticated users cannot elevate themselves in admin_users'
);
SELECT extensions.ok(
  NOT pg_catalog.has_schema_privilege('anon', 'public', 'CREATE')
  AND NOT pg_catalog.has_schema_privilege('authenticated', 'public', 'CREATE')
  AND NOT pg_catalog.has_schema_privilege('service_role', 'public', 'CREATE'),
  'client and server API roles cannot create objects in the exposed schema'
);

SELECT extensions.ok(
  NOT pg_catalog.has_function_privilege('anon', 'public.resolve_invitation(bytea)', 'EXECUTE')
  AND NOT pg_catalog.has_function_privilege('authenticated', 'public.resolve_invitation(bytea)', 'EXECUTE')
  AND pg_catalog.has_function_privilege('service_role', 'public.resolve_invitation(bytea)', 'EXECUTE'),
  'only service_role can execute the token-resolution RPC'
);
SELECT extensions.ok(
  NOT pg_catalog.has_function_privilege('anon', 'public.claim_admin_access(uuid)', 'EXECUTE')
  AND NOT pg_catalog.has_function_privilege('authenticated', 'public.claim_admin_access(uuid)', 'EXECUTE')
  AND pg_catalog.has_function_privilege('service_role', 'public.claim_admin_access(uuid)', 'EXECUTE'),
  'only the trusted server role can execute initial admin linking'
);
SELECT extensions.ok(
  NOT pg_catalog.has_function_privilege(
    'anon',
    'public.admin_correct_invitation_rsvp(uuid,text,uuid,public.invitation_status,integer,text,text)',
    'EXECUTE'
  )
  AND NOT pg_catalog.has_function_privilege(
    'authenticated',
    'public.admin_correct_invitation_rsvp(uuid,text,uuid,public.invitation_status,integer,text,text)',
    'EXECUTE'
  )
  AND pg_catalog.has_function_privilege(
    'service_role',
    'public.admin_correct_invitation_rsvp(uuid,text,uuid,public.invitation_status,integer,text,text)',
    'EXECUTE'
  ),
  'only server role can execute privileged admin functions'
);
SELECT extensions.ok(
  NOT pg_catalog.has_function_privilege(
    'anon',
    'public.admin_list_letters(uuid,text,uuid)',
    'EXECUTE'
  )
  AND NOT pg_catalog.has_function_privilege(
    'authenticated',
    'public.admin_list_letters(uuid,text,uuid)',
    'EXECUTE'
  ),
  'letters have no guest-facing read function'
);
SELECT extensions.ok(
  NOT pg_catalog.has_function_privilege(
    'anon',
    'app_private.assert_authorized_admin(uuid,text)',
    'EXECUTE'
  )
  AND NOT pg_catalog.has_function_privilege(
    'service_role',
    'app_private.assert_authorized_admin(uuid,text)',
    'EXECUTE'
  )
  AND NOT pg_catalog.has_function_privilege(
    'service_role',
    'app_private.issue_invitation_token()',
    'EXECUTE'
  )
  AND NOT pg_catalog.has_function_privilege(
    'service_role',
    'app_private.write_admin_audit(uuid,public.admin_audit_action,uuid,text,jsonb)',
    'EXECUTE'
  ),
  'internal authorization, token and audit helpers are not directly executable'
);
SELECT extensions.ok(
  pg_catalog.pg_get_functiondef(
    'public.submit_invitation_rsvp(bytea,public.invitation_status,integer,text,text,text,boolean,text)'::regprocedure
  ) LIKE '%FOR UPDATE%'
  AND pg_catalog.pg_get_functiondef(
    'public.submit_invitation_letter(bytea,text,text,text)'::regprocedure
  ) LIKE '%FOR UPDATE%'
  AND pg_catalog.pg_get_functiondef(
    'public.submit_invitation_song(bytea,text,text,text,text,text)'::regprocedure
  ) LIKE '%FOR UPDATE%',
  'RSVP and submission RPCs lock invitation rows to serialize concurrent requests'
);
SELECT extensions.ok(
  (
    SELECT p.prosecdef
      AND p.proconfig @> ARRAY['search_path=""']
    FROM pg_catalog.pg_proc AS p
    WHERE p.oid = 'public.submit_invitation_rsvp(bytea,public.invitation_status,integer,text,text,text,boolean,text)'::regprocedure
  )
  AND (
    SELECT p.prosecdef
      AND p.proconfig @> ARRAY['search_path=""']
    FROM pg_catalog.pg_proc AS p
    WHERE p.oid = 'public.admin_correct_invitation_rsvp(uuid,text,uuid,public.invitation_status,integer,text,text)'::regprocedure
  ),
  'privileged functions are SECURITY DEFINER with an empty fixed search_path'
);
SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND NOT COALESCE(p.proconfig @> ARRAY['search_path=""'], false)
  ),
  'every public SECURITY DEFINER function pins search_path'
);
SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policies AS pol
    WHERE pol.schemaname = 'public'
      AND pol.tablename = ANY (ARRAY[
        'invitations',
        'invitation_contacts',
        'letters',
        'songs',
        'invitation_submission_limits',
        'admin_users',
        'admin_audit_log',
        'consent_policy_versions',
        'event_retention_policy'
      ])
      AND pol.roles && ARRAY[
        'anon'::name, 'authenticated'::name, 'service_role'::name, 'public'::name
      ]
  ),
  'private RLS policies never target client roles, service_role, or PUBLIC'
);
SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'invitations'
      AND roles @> ARRAY['wedding_guest_rpc_owner'::name]
  )
  AND EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'invitations'
      AND roles @> ARRAY['wedding_admin_rpc_owner'::name]
  ),
  'RLS grants internal row access only to the corresponding no-login RPC owners'
);
SELECT extensions.ok(
  (
    SELECT pg_catalog.bool_and(
      NOT r.rolsuper
      AND NOT r.rolcreatedb
      AND NOT r.rolcreaterole
      AND NOT r.rolreplication
      AND NOT r.rolcanlogin
      AND NOT r.rolinherit
      AND NOT r.rolbypassrls
    )
    FROM pg_catalog.pg_roles AS r
    WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
  ) AND (
    SELECT pg_catalog.count(*) = 2
    FROM pg_catalog.pg_roles AS r
    WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
  ),
  'RPC owners have all required NOLOGIN, NOINHERIT, NOBYPASSRLS and non-admin attributes'
);
SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_auth_members AS m
    WHERE (
      m.roleid IN (
        SELECT r.oid FROM pg_catalog.pg_roles AS r
        WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
      )
      OR m.member IN (
        SELECT r.oid FROM pg_catalog.pg_roles AS r
        WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
      )
    )
    AND NOT (
      m.roleid IN (
        SELECT r.oid FROM pg_catalog.pg_roles AS r
        WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
      )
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
  AND (
    (
      (SELECT r.rolsuper FROM pg_catalog.pg_roles AS r WHERE r.rolname = 'postgres')
      AND (
        SELECT pg_catalog.count(*) = 1
        FROM pg_catalog.pg_auth_members
        WHERE roleid = 'wedding_guest_rpc_owner'::regrole
          AND member = 'postgres'::regrole
      )
    )
    OR (
      NOT (SELECT r.rolsuper FROM pg_catalog.pg_roles AS r WHERE r.rolname = 'postgres')
      AND (
        SELECT pg_catalog.count(*) = 2
        FROM pg_catalog.pg_auth_members
        WHERE roleid = 'wedding_guest_rpc_owner'::regrole
          AND member = 'postgres'::regrole
      )
      AND EXISTS (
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
  )
  AND (
    (
      (SELECT r.rolsuper FROM pg_catalog.pg_roles AS r WHERE r.rolname = 'postgres')
      AND (
        SELECT pg_catalog.count(*) = 1
        FROM pg_catalog.pg_auth_members
        WHERE roleid = 'wedding_admin_rpc_owner'::regrole
          AND member = 'postgres'::regrole
      )
    )
    OR (
      NOT (SELECT r.rolsuper FROM pg_catalog.pg_roles AS r WHERE r.rolname = 'postgres')
      AND (
        SELECT pg_catalog.count(*) = 2
        FROM pg_catalog.pg_auth_members
        WHERE roleid = 'wedding_admin_rpc_owner'::regrole
          AND member = 'postgres'::regrole
      )
      AND EXISTS (
        SELECT 1 FROM pg_catalog.pg_auth_members AS m
        WHERE m.roleid = 'wedding_admin_rpc_owner'::regrole
          AND m.member = 'postgres'::regrole
          AND m.grantor = (
            SELECT r.oid FROM pg_catalog.pg_roles AS r
            WHERE r.rolname = 'supabase_admin'
          )
          AND m.admin_option
          AND NOT m.set_option
          AND NOT m.inherit_option
      )
    )
  )
  AND EXISTS (
    SELECT 1 FROM pg_catalog.pg_auth_members
    WHERE roleid = 'wedding_admin_rpc_owner'::regrole
      AND member = 'postgres'::regrole
      AND grantor = 'postgres'::regrole
      AND set_option
      AND NOT inherit_option
      AND NOT admin_option
  ),
  'owners have a SET-only postgres grant and any Hosted bootstrap grant remains unchanged'
);
SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_default_acl AS da
    WHERE da.defaclrole IN (
      SELECT r.oid FROM pg_catalog.pg_roles AS r
      WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
    )
  ),
  'RPC owners have no unexpected default ACLs'
);
SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_database AS d
    CROSS JOIN LATERAL pg_catalog.aclexplode(
      COALESCE(d.datacl, pg_catalog.acldefault('d', d.datdba))
    ) AS acl
    WHERE acl.grantee IN (
      SELECT r.oid FROM pg_catalog.pg_roles AS r
      WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
    )
  )
  AND NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_tablespace AS t
    CROSS JOIN LATERAL pg_catalog.aclexplode(
      COALESCE(t.spcacl, pg_catalog.acldefault('t', t.spcowner))
    ) AS acl
    WHERE acl.grantee IN (
      SELECT r.oid FROM pg_catalog.pg_roles AS r
      WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
    )
  )
  AND NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_largeobject_metadata AS lom
    CROSS JOIN LATERAL pg_catalog.aclexplode(lom.lomacl) AS acl
    WHERE lom.lomacl IS NOT NULL
      AND acl.grantee IN (
        SELECT r.oid FROM pg_catalog.pg_roles AS r
        WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
      )
  ),
  'RPC owners have no direct database, tablespace or large-object grants'
);
SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_namespace AS n
    WHERE pg_catalog.left(n.nspname, 3) <> 'pg_'
      AND n.nspname <> 'information_schema'
      AND n.nspowner IN (
        SELECT r.oid FROM pg_catalog.pg_roles AS r
        WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
      )
  )
  AND NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    WHERE pg_catalog.left(n.nspname, 3) <> 'pg_'
      AND n.nspname <> 'information_schema'
      AND c.relowner IN (
        SELECT r.oid FROM pg_catalog.pg_roles AS r
        WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
      )
  )
  AND NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_type AS t
    JOIN pg_catalog.pg_namespace AS n ON n.oid = t.typnamespace
    WHERE pg_catalog.left(n.nspname, 3) <> 'pg_'
      AND n.nspname <> 'information_schema'
      AND t.typowner IN (
        SELECT r.oid FROM pg_catalog.pg_roles AS r
        WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
      )
  )
  AND NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE pg_catalog.left(n.nspname, 3) <> 'pg_'
      AND n.nspname <> 'information_schema'
      AND p.proowner IN (
        SELECT r.oid FROM pg_catalog.pg_roles AS r
        WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
      )
      AND NOT (
        (n.nspname = 'public'
          AND p.prosecdef
          AND (
            (p.proname = ANY (ARRAY[
              'resolve_invitation',
              'submit_invitation_rsvp',
              'get_confirmed_playlist',
              'withdraw_invitation_reminder_consent',
              'submit_invitation_letter',
              'submit_invitation_song'
            ]) AND pg_catalog.pg_get_userbyid(p.proowner) = 'wedding_guest_rpc_owner')
            OR (p.proname LIKE 'admin_%'
              AND pg_catalog.pg_get_userbyid(p.proowner) = 'wedding_admin_rpc_owner')
            OR (p.proname = 'claim_admin_access'
              AND pg_catalog.pg_get_userbyid(p.proowner) = 'wedding_admin_rpc_owner')
          ))
      )
  ),
  'RPC owners own no schema, table, type or unexpected function'
);
SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_database AS d
    WHERE d.datdba IN (
      SELECT r.oid FROM pg_catalog.pg_roles AS r
      WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
    )
  )
  AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_tablespace AS t
    WHERE t.spcowner IN (
      SELECT r.oid FROM pg_catalog.pg_roles AS r
      WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
    )
  )
  AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_largeobject_metadata AS lom
    WHERE lom.lomowner IN (
      SELECT r.oid FROM pg_catalog.pg_roles AS r
      WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
    )
  )
  AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_extension AS e
    WHERE e.extowner IN (
      SELECT r.oid FROM pg_catalog.pg_roles AS r
      WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
    )
  )
  AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_language AS l
    WHERE l.lanowner IN (
      SELECT r.oid FROM pg_catalog.pg_roles AS r
      WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
    )
  )
  AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_foreign_data_wrapper AS f
    WHERE f.fdwowner IN (
      SELECT r.oid FROM pg_catalog.pg_roles AS r
      WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
    )
  )
  AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_foreign_server AS s
    WHERE s.srvowner IN (
      SELECT r.oid FROM pg_catalog.pg_roles AS r
      WHERE r.rolname = ANY (ARRAY['wedding_guest_rpc_owner', 'wedding_admin_rpc_owner'])
    )
  ),
  'RPC owners do not own databases, tablespaces, large objects, extensions or server objects'
);
SELECT extensions.ok(
  pg_catalog.pg_get_userbyid(
    (SELECT n.nspowner FROM pg_catalog.pg_namespace AS n WHERE n.nspname = 'app_private')
  ) = 'postgres'
  AND NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = ANY (ARRAY[
        'invitations',
        'invitation_contacts',
        'letters',
        'songs',
        'invitation_submission_limits',
        'admin_users',
        'admin_audit_log',
        'consent_policy_versions',
        'event_retention_policy'
      ])
      AND pg_catalog.pg_get_userbyid(c.relowner) <> 'postgres'
  ),
  'private schema and tables have the expected postgres owner'
);
SELECT extensions.ok(
  NOT pg_catalog.has_table_privilege('wedding_guest_rpc_owner', 'public.letters', 'SELECT')
  AND NOT pg_catalog.has_table_privilege('wedding_guest_rpc_owner', 'public.songs', 'SELECT')
  AND NOT pg_catalog.has_column_privilege(
    'wedding_guest_rpc_owner', 'public.invitation_contacts', 'email', 'SELECT'
  )
  AND NOT pg_catalog.has_column_privilege(
    'wedding_guest_rpc_owner', 'public.invitation_contacts', 'phone', 'SELECT'
  ),
  'guest RPC owner cannot read letters, song submitter identities, or contact values'
);
SELECT extensions.ok(
  NOT pg_catalog.has_schema_privilege('wedding_guest_rpc_owner', 'auth', 'USAGE')
  AND NOT pg_catalog.has_schema_privilege('wedding_admin_rpc_owner', 'auth', 'USAGE')
  AND NOT pg_catalog.has_table_privilege('wedding_guest_rpc_owner', 'auth.users', 'SELECT')
  AND NOT pg_catalog.has_table_privilege('wedding_admin_rpc_owner', 'auth.users', 'SELECT'),
  'internal RPC owners cannot directly inspect Auth users'
);
SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND (p.proname LIKE 'admin_%' OR p.proname = ANY (ARRAY[
        'resolve_invitation',
        'submit_invitation_rsvp',
        'get_confirmed_playlist',
        'withdraw_invitation_reminder_consent',
        'submit_invitation_letter',
        'submit_invitation_song'
      ]))
      AND (
        pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE')
        OR pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
        OR NOT pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE')
      )
  ),
  'only service_role can execute the complete approved RPC surface'
);
SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND (
        (p.proname = ANY (ARRAY[
          'resolve_invitation',
          'submit_invitation_rsvp',
          'get_confirmed_playlist',
          'withdraw_invitation_reminder_consent',
          'submit_invitation_letter',
          'submit_invitation_song'
        ]) AND pg_catalog.pg_get_userbyid(p.proowner) <> 'wedding_guest_rpc_owner')
        OR (p.proname LIKE 'admin_%'
          AND pg_catalog.pg_get_userbyid(p.proowner) <> 'wedding_admin_rpc_owner')
      )
  ),
  'public SECURITY DEFINER RPCs are owned by their restricted NOLOGIN role'
);
SELECT extensions.ok(
  pg_catalog.pg_get_userbyid(
    (
      SELECT p.proowner FROM pg_catalog.pg_proc AS p
      WHERE p.oid = 'public.claim_admin_access(uuid)'::regprocedure
    )
  ) = 'wedding_admin_rpc_owner'
  AND (
    SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=""']
    FROM pg_catalog.pg_proc AS p
    WHERE p.oid = 'public.claim_admin_access(uuid)'::regprocedure
  ),
  'initial admin linking is owned by wedding_admin_rpc_owner and pins search_path'
);
SELECT extensions.ok(
  pg_catalog.pg_get_userbyid(
    (
      SELECT p.proowner FROM pg_catalog.pg_proc AS p
      WHERE p.oid = 'app_private.verified_auth_email(uuid)'::regprocedure
    )
  ) = 'postgres'
  AND pg_catalog.pg_get_userbyid(
    (
      SELECT p.proowner FROM pg_catalog.pg_proc AS p
      WHERE p.oid = 'app_private.list_confirmed_playlist()'::regprocedure
    )
  ) = 'postgres'
  AND NOT pg_catalog.has_function_privilege(
    'service_role', 'app_private.verified_auth_email(uuid)', 'EXECUTE'
  )
  AND NOT pg_catalog.has_function_privilege(
    'service_role', 'app_private.list_confirmed_playlist()', 'EXECUTE'
  )
  AND (
    SELECT p.prosecdef
      AND p.proconfig @> ARRAY['search_path=""']
    FROM pg_catalog.pg_proc AS p
    WHERE p.oid = 'app_private.verified_auth_email(uuid)'::regprocedure
  )
  AND (
    SELECT p.prosecdef
      AND p.proconfig @> ARRAY['search_path=""']
    FROM pg_catalog.pg_proc AS p
    WHERE p.oid = 'app_private.list_confirmed_playlist()'::regprocedure
  )
  AND pg_catalog.has_function_privilege(
    'wedding_admin_rpc_owner', 'app_private.verified_auth_email(uuid)', 'EXECUTE'
  )
  AND pg_catalog.has_function_privilege(
    'wedding_guest_rpc_owner', 'app_private.list_confirmed_playlist()', 'EXECUTE'
  ),
  'elevated helpers stay postgres-owned and are executable only by their RPC owner'
);
SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'app_private'
      AND p.prosecdef
      AND NOT COALESCE(p.proconfig @> ARRAY['search_path=""'], false)
  )
  AND NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'app_private'
      AND p.proname = ANY (ARRAY[
        'touch_updated_at',
        'verified_auth_email',
        'list_confirmed_playlist',
        'assert_authorized_admin',
        'issue_invitation_token',
        'write_admin_audit'
      ])
      AND pg_catalog.pg_get_userbyid(p.proowner) <> 'postgres'
  )
  AND NOT pg_catalog.has_function_privilege(
    'anon', 'app_private.verified_auth_email(uuid)', 'EXECUTE'
  )
  AND NOT pg_catalog.has_function_privilege(
    'authenticated', 'app_private.verified_auth_email(uuid)', 'EXECUTE'
  )
  AND NOT pg_catalog.has_function_privilege(
    'service_role', 'app_private.verified_auth_email(uuid)', 'EXECUTE'
  ),
  'all private helpers have expected owners, fixed paths and no API execution grants'
);
CREATE TEMP TABLE phase4_service_rpc_probe (
  probe text PRIMARY KEY,
  payload jsonb
) ON COMMIT DROP;
GRANT INSERT ON phase4_service_rpc_probe TO service_role;
CREATE FUNCTION pg_temp.phase4_try_private_select() RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  PERFORM 1 FROM public.invitations LIMIT 1;
  RETURN false;
EXCEPTION WHEN SQLSTATE '42501' THEN
  RETURN true;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.phase4_try_private_select() TO service_role;
CREATE FUNCTION pg_temp.phase4_try_unauthorized_admin() RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.admin_create_invitation(
    '00000000-0000-0000-0000-000000000099',
    'aal2',
    'Unauthorized probe',
    1
  );
  RETURN false;
EXCEPTION WHEN SQLSTATE '42501' THEN
  BEGIN
    PERFORM public.claim_admin_access(
      '00000000-0000-0000-0000-000000000099'
    );
    RETURN false;
  EXCEPTION WHEN SQLSTATE '42501' THEN
    RETURN true;
  END;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.phase4_try_unauthorized_admin() TO service_role;
DO $grant_test_temp_schema$
DECLARE
  v_temp_schema name;
BEGIN
  SELECT n.nspname INTO v_temp_schema
  FROM pg_catalog.pg_namespace AS n
  WHERE n.oid = pg_catalog.pg_my_temp_schema();

  IF v_temp_schema IS NULL THEN
    RAISE EXCEPTION 'temporary test schema was not created';
  END IF;

  EXECUTE pg_catalog.format(
    'GRANT USAGE ON SCHEMA %I TO service_role',
    v_temp_schema
  );
END;
$grant_test_temp_schema$;

SET LOCAL ROLE service_role;
INSERT INTO pg_temp.phase4_service_rpc_probe (probe, payload)
VALUES (
  'guest_rpc',
  public.resolve_invitation(pg_catalog.decode(pg_catalog.repeat('00', 32), 'hex'))
);
INSERT INTO pg_temp.phase4_service_rpc_probe (probe, payload)
VALUES (
  'unauthorized_admin',
  pg_catalog.jsonb_build_object(
    'denied',
    pg_temp.phase4_try_unauthorized_admin()
  )
);
INSERT INTO pg_temp.phase4_service_rpc_probe (probe, payload)
VALUES (
  'direct_table_denied',
  pg_catalog.jsonb_build_object(
    'denied',
    pg_temp.phase4_try_private_select()
  )
);
RESET ROLE;

SELECT extensions.is(
  (SELECT payload FROM phase4_service_rpc_probe WHERE probe = 'guest_rpc'),
  '{"valid":false}'::jsonb,
  'SET ROLE service_role can execute an approved RPC without direct table access'
);
SELECT extensions.is(
  (SELECT payload ->> 'denied'
   FROM phase4_service_rpc_probe
   WHERE probe = 'unauthorized_admin'),
  'true',
  'service_role cannot execute admin operations or claim access for an unallowlisted identity'
);
SELECT extensions.is(
  (SELECT payload ->> 'denied'
   FROM phase4_service_rpc_probe
   WHERE probe = 'direct_table_denied'),
  'true',
  'service_role can call the RPC but cannot directly read private tables'
);

SELECT extensions.is(
  public.resolve_invitation(
    extensions.digest(pg_catalog.convert_to('not-a-token', 'UTF8'), 'sha256')
  ),
  '{"valid":false}'::jsonb,
  'invalid token hash returns a non-enumerating result'
);

SELECT public.claim_admin_access('00000000-0000-0000-0000-000000000041');
SELECT public.claim_admin_access('00000000-0000-0000-0000-000000000042');
SELECT extensions.throws_ok(
  $$SELECT public.claim_admin_access('00000000-0000-0000-0000-000000000099')$$,
  '42501',
  'admin access denied',
  'unallowlisted Auth identity cannot claim admin access'
);
SELECT extensions.is(
  (SELECT pg_catalog.count(*)::integer FROM public.admin_users WHERE status = 'active'),
  2,
  'only the two verified allowlist identities become active'
);

CREATE TEMP TABLE phase4_test_invitations (
  kind text PRIMARY KEY,
  invitation_id uuid NOT NULL,
  raw_token text NOT NULL,
  token_hash bytea NOT NULL,
  original_token_hash bytea
) ON COMMIT DROP;

INSERT INTO phase4_test_invitations (kind, invitation_id, raw_token, token_hash)
SELECT 'pending',
       (result ->> 'invitation_id')::uuid,
       result ->> 'token',
       extensions.digest(pg_catalog.convert_to(result ->> 'token', 'UTF8'), 'sha256')
FROM (
  SELECT public.admin_create_invitation(
    '00000000-0000-0000-0000-000000000041',
    'aal2',
    'Test Family Pending',
    3
  ) AS result
) AS created;

INSERT INTO phase4_test_invitations (kind, invitation_id, raw_token, token_hash)
SELECT 'confirmed-a',
       (result ->> 'invitation_id')::uuid,
       result ->> 'token',
       extensions.digest(pg_catalog.convert_to(result ->> 'token', 'UTF8'), 'sha256')
FROM (
  SELECT public.admin_create_invitation(
    '00000000-0000-0000-0000-000000000041',
    'aal2',
    'Test Family A',
    3
  ) AS result
) AS created;

INSERT INTO phase4_test_invitations (kind, invitation_id, raw_token, token_hash)
SELECT 'confirmed-b',
       (result ->> 'invitation_id')::uuid,
       result ->> 'token',
       extensions.digest(pg_catalog.convert_to(result ->> 'token', 'UTF8'), 'sha256')
FROM (
  SELECT public.admin_create_invitation(
    '00000000-0000-0000-0000-000000000041',
    'aal2',
    'Test Family B',
    2
  ) AS result
) AS created;

INSERT INTO phase4_test_invitations (kind, invitation_id, raw_token, token_hash)
SELECT 'contact',
       (result ->> 'invitation_id')::uuid,
       result ->> 'token',
       extensions.digest(pg_catalog.convert_to(result ->> 'token', 'UTF8'), 'sha256')
FROM (
  SELECT public.admin_create_invitation(
    '00000000-0000-0000-0000-000000000041',
    'aal2',
    'Test Family Contact',
    2
  ) AS result
) AS created;

INSERT INTO phase4_test_invitations (kind, invitation_id, raw_token, token_hash)
SELECT 'withdrawn-contact',
       (result ->> 'invitation_id')::uuid,
       result ->> 'token',
       extensions.digest(pg_catalog.convert_to(result ->> 'token', 'UTF8'), 'sha256')
FROM (
  SELECT public.admin_create_invitation(
    '00000000-0000-0000-0000-000000000041',
    'aal2',
    'Test Family Withdrawn',
    2
  ) AS result
) AS created;

INSERT INTO phase4_test_invitations (kind, invitation_id, raw_token, token_hash)
SELECT 'invalid-consent',
       (result ->> 'invitation_id')::uuid,
       result ->> 'token',
       extensions.digest(pg_catalog.convert_to(result ->> 'token', 'UTF8'), 'sha256')
FROM (
  SELECT public.admin_create_invitation(
    '00000000-0000-0000-0000-000000000041',
    'aal2',
    'Test Family Invalid Consent',
    2
  ) AS result
) AS created;

INSERT INTO phase4_test_invitations (kind, invitation_id, raw_token, token_hash)
SELECT 'declined',
       (result ->> 'invitation_id')::uuid,
       result ->> 'token',
       extensions.digest(pg_catalog.convert_to(result ->> 'token', 'UTF8'), 'sha256')
FROM (
  SELECT public.admin_create_invitation(
    '00000000-0000-0000-0000-000000000041',
    'aal2',
    'Test Family Declined',
    2
  ) AS result
) AS created;

DO $clear_guest_context$
BEGIN
  PERFORM pg_catalog.set_config('app.invitation_token_hash', '', true);
  PERFORM pg_catalog.set_config('app.invitation_id', '', true);
END;
$clear_guest_context$;
SET LOCAL ROLE wedding_guest_rpc_owner;
DO $guest_scope$
BEGIN
  IF EXISTS (SELECT 1 FROM public.invitations) THEN
    RAISE EXCEPTION 'guest RPC owner enumerated invitations without token context';
  END IF;
END;
$guest_scope$;
RESET ROLE;
DO $set_guest_test_context$
DECLARE
  v_hash text;
BEGIN
  SELECT pg_catalog.encode(token_hash, 'hex')
  INTO v_hash
  FROM phase4_test_invitations
  WHERE kind = 'pending';
  PERFORM pg_catalog.set_config('app.invitation_token_hash', v_hash, true);
END;
$set_guest_test_context$;
SET LOCAL ROLE wedding_guest_rpc_owner;
DO $guest_single_invitation$
DECLARE
  v_count integer;
BEGIN
  SELECT pg_catalog.count(*)::integer INTO v_count
  FROM public.invitations;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'guest RLS context exposed % invitations instead of one', v_count;
  END IF;
END;
$guest_single_invitation$;
RESET ROLE;
DO $clear_test_hash$
BEGIN
  PERFORM pg_catalog.set_config('app.invitation_token_hash', '', true);
END;
$clear_test_hash$;

SELECT extensions.ok(
  (SELECT pg_catalog.char_length(raw_token) = 43
      AND raw_token ~ '^[A-Za-z0-9_-]{43}$'
      AND token_hash = extensions.digest(pg_catalog.convert_to(raw_token, 'UTF8'), 'sha256')
   FROM phase4_test_invitations WHERE kind = 'pending'),
  'issued token is 256-bit base64url material and only its SHA-256 is stored'
);
SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1
    FROM public.admin_audit_log AS a
    JOIN phase4_test_invitations AS t ON a.details::text LIKE '%' || t.raw_token || '%'
  ),
  'raw invitation tokens are absent from audit details'
);
SELECT extensions.is(
  public.resolve_invitation(
    (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'pending')
  ) ->> 'status',
  'pending',
  'valid pending token resolves only its invitation state'
);

SELECT extensions.throws_ok(
  $$SELECT public.submit_invitation_rsvp(
    (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'pending'),
    'confirmed', 4, NULL, 'discard@example.test', NULL, false, NULL
  )$$,
  '22023',
  'invalid response',
  'RSVP rejects attendance above the assigned seats'
);
SELECT extensions.throws_ok(
  $$UPDATE public.invitations
    SET attending_seats = 4
    WHERE id = (
      SELECT invitation_id FROM phase4_test_invitations WHERE kind = 'confirmed-a'
    )$$,
  '23514',
  'database constraint rejects attendance above max_seats'
);
SELECT extensions.throws_ok(
  $$UPDATE public.invitations
    SET attending_seats = NULL
    WHERE id = (
      SELECT invitation_id FROM phase4_test_invitations WHERE kind = 'confirmed-a'
    )$$,
  '23514',
  'database constraint rejects a confirmed RSVP with NULL attendees'
);

SELECT public.submit_invitation_rsvp(
  (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'pending'),
  'confirmed',
  2,
  'Private test note',
  'discard@example.test',
  '+1 202 555 0101',
  false,
  NULL
);
SELECT extensions.is(
  (SELECT pg_catalog.count(*)::integer
   FROM public.invitation_contacts AS c
   JOIN phase4_test_invitations AS t ON t.invitation_id = c.invitation_id
   WHERE t.kind = 'pending'),
  0,
  'contact submitted without explicit consent is discarded'
);
SELECT extensions.throws_ok(
  $$SELECT public.submit_invitation_rsvp(
    (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'pending'),
    'declined', 0, NULL, NULL, NULL, false, NULL
  )$$,
  'P0001',
  'response already recorded',
  'guest token cannot change an already recorded RSVP'
);

SELECT public.submit_invitation_rsvp(
  (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'confirmed-a'),
  'confirmed',
  2,
  NULL,
  NULL,
  NULL,
  false,
  NULL
);
SELECT public.submit_invitation_rsvp(
  (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'confirmed-b'),
  'confirmed',
  1,
  NULL,
  NULL,
  NULL,
  false,
  NULL
);
SELECT public.submit_invitation_rsvp(
  (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'contact'),
  'confirmed',
  1,
  NULL,
  'contact@example.test',
  NULL,
  true,
  'reminders-v1'
);
SELECT public.submit_invitation_rsvp(
  (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'withdrawn-contact'),
  'confirmed',
  1,
  NULL,
  'withdraw@example.test',
  NULL,
  true,
  'reminders-v1'
);
SELECT public.submit_invitation_rsvp(
  (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'declined'),
  'declined',
  2,
  NULL,
  'decliner@example.test',
  NULL,
  true,
  'reminders-v1'
);
SELECT extensions.is(
  (SELECT i.attending_seats
   FROM public.invitations AS i
   JOIN phase4_test_invitations AS t ON t.invitation_id = i.id
   WHERE t.kind = 'declined'),
  0,
  'declined RSVP always records zero attendees'
);
SELECT extensions.is(
  (SELECT pg_catalog.count(*)::integer
   FROM public.invitation_contacts AS c
   JOIN phase4_test_invitations AS t ON t.invitation_id = c.invitation_id
   WHERE t.kind = 'declined'),
  0,
  'decliner contact details are not retained even if reminder consent was checked'
);
SELECT extensions.ok(
  public.resolve_invitation(
    (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'declined')
  ) ->> 'status' = 'declined'
  AND NOT (
    public.resolve_invitation(
      (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'declined')
    ) ? 'max_seats'
  ),
  'declined token resolves only to the final decline state'
);
SELECT extensions.throws_ok(
  $$SELECT public.get_confirmed_playlist(
    (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'declined')
  )$$,
  'P0002',
  'invitation unavailable',
  'declined invitation cannot access the collaborative playlist'
);
SELECT extensions.throws_ok(
  $$SELECT public.submit_invitation_rsvp(
    (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'invalid-consent'),
    'confirmed', 1, NULL, 'bad-version@example.test', NULL, true, 'unknown-version'
  )$$,
  '22023',
  'invalid response',
  'RSVP rejects consent versions that are not currently active'
);
SELECT extensions.is(
  (SELECT pg_catalog.count(*)::integer
   FROM public.invitation_contacts AS c
   JOIN phase4_test_invitations AS t ON t.invitation_id = c.invitation_id
   WHERE t.kind = 'contact'
     AND c.consent_status = 'granted'
     AND c.email = 'contact@example.test'
     AND c.consent_at IS NOT NULL
     AND c.consent_version = 'reminders-v1'),
  1,
  'consented contact, timestamp, and text version are retained'
);
SELECT extensions.ok(
  NOT (
    public.resolve_invitation(
      (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'contact')
    ) ? 'email'
  ),
  'public invitation response never contains contact information'
);
SELECT public.withdraw_invitation_reminder_consent(
  (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'withdrawn-contact')
);
SELECT extensions.is(
  (SELECT pg_catalog.count(*)::integer
   FROM public.invitation_contacts AS c
   JOIN phase4_test_invitations AS t ON t.invitation_id = c.invitation_id
   WHERE t.kind = 'withdrawn-contact'
     AND c.consent_status = 'withdrawn'
     AND c.email IS NULL
     AND c.phone IS NULL
     AND c.withdrawn_at IS NOT NULL),
  1,
  'withdrawing reminder consent immediately removes contact values'
);

SELECT extensions.throws_ok(
  $$SELECT public.submit_invitation_letter(
    (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'pending'),
    'Test Author', NULL, 'A private letter before confirmation'
  )$$,
  'P0002',
  'invitation unavailable',
  'unconfirmed invitations cannot submit letters'
);
SELECT public.submit_invitation_letter(
  (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'confirmed-a'),
  'Test Author',
  'First letter',
  'A private letter for the couple.'
);
SELECT extensions.throws_ok(
  $$SELECT public.submit_invitation_letter(
    (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'confirmed-a'),
    'Test Author', NULL, 'A second private letter too soon.'
  )$$,
  'P0001',
  'submission cooldown active',
  'letter cooldown rejects a repeat within 30 seconds'
);
UPDATE public.invitation_submission_limits
SET last_submitted_at = pg_catalog.clock_timestamp() - INTERVAL '31 seconds'
WHERE invitation_id = (
  SELECT invitation_id FROM phase4_test_invitations WHERE kind = 'confirmed-a'
)
AND kind = 'letter';
SELECT public.submit_invitation_letter(
  (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'confirmed-a'),
  'Test Author',
  'Second letter',
  'Another private letter after the cooldown.'
);
SELECT extensions.is(
  (SELECT pg_catalog.count(*)::integer
   FROM public.letters AS l
   JOIN phase4_test_invitations AS t ON t.invitation_id = l.invitation_id
   WHERE t.kind = 'confirmed-a'),
  2,
  'multiple letters are allowed after the server cooldown'
);

SELECT public.submit_invitation_song(
  (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'confirmed-a'),
  'Private sender A',
  'First song',
  'Test artist A',
  'https://open.spotify.com/track/abc123',
  'A public dedication'
);
SELECT extensions.throws_ok(
  $$SELECT public.submit_invitation_song(
    (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'confirmed-a'),
    'Private sender A', 'Repeat song', 'Test artist A', NULL, NULL
  )$$,
  'P0001',
  'submission cooldown active',
  'song cooldown rejects a repeat within 30 seconds'
);
SELECT public.submit_invitation_song(
  (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'confirmed-b'),
  'Private sender B',
  'Second song',
  'Test artist B',
  NULL,
  NULL
);
SELECT extensions.throws_ok(
  $$SELECT public.get_confirmed_playlist(
    (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'pending')
  )$$,
  'P0002',
  'invitation unavailable',
  'pending invitation cannot read the shared playlist'
);
SELECT extensions.is(
  (SELECT pg_catalog.count(*)::integer
   FROM public.get_confirmed_playlist(
     (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'confirmed-a')
   )),
  2,
  'confirmed invitation can read songs from all confirmed invitees'
);
SELECT extensions.ok(
  pg_catalog.pg_get_function_result('public.get_confirmed_playlist(bytea)'::regprocedure)
    NOT LIKE '%submitted_by%',
  'collaborative playlist result does not expose submitter identity'
);
SELECT extensions.ok(
  NOT pg_catalog.has_table_privilege('anon', 'public.songs', 'SELECT')
  AND NOT pg_catalog.has_table_privilege('authenticated', 'public.songs', 'SELECT'),
  'playlist data is available only through its confirmed-token RPC'
);

SELECT extensions.is(
  (SELECT pg_catalog.count(*)::integer
   FROM public.admin_list_letters(
     '00000000-0000-0000-0000-000000000041',
     'aal2',
     (SELECT invitation_id FROM phase4_test_invitations WHERE kind = 'confirmed-a')
   )),
  2,
  'authorized admin can read private letters'
);
SELECT extensions.is(
  (SELECT pg_catalog.count(*)::integer
   FROM public.admin_list_consented_contacts(
     '00000000-0000-0000-0000-000000000041',
     'aal2',
     'Security test of consented contact access'
   )),
  1,
  'admin contact query returns only confirmed contacts with consent'
);
SELECT extensions.throws_ok(
  $$SELECT public.admin_list_consented_contacts(
    '00000000-0000-0000-0000-000000000099',
    'aal2',
    'Unauthorized access attempt'
  )$$,
  '42501',
  'admin access denied',
  'unallowlisted user cannot access private contacts'
);
SELECT extensions.throws_ok(
  $$SELECT public.admin_list_consented_contacts(
    '00000000-0000-0000-0000-000000000041',
    'aal1',
    'AAL1 should not authorize contact access'
  )$$,
  '42501',
  'admin access denied',
  'admin operations reject sessions without AAL2'
);
SELECT extensions.throws_ok(
  $$SELECT public.admin_list_consented_contacts(
    '00000000-0000-0000-0000-000000000041',
    'aal2',
    'Contact alice@example.test needs a callback'
  )$$,
  '22023',
  'audit metadata must not contain personal or secret data',
  'contact-query audit reason rejects email addresses before returning contacts'
);

SELECT extensions.throws_ok(
  $$SELECT public.admin_correct_invitation_rsvp(
    '00000000-0000-0000-0000-000000000041',
    'aal2',
    (SELECT invitation_id FROM phase4_test_invitations WHERE kind = 'confirmed-a'),
    'confirmed',
    4,
    NULL,
    'Invalid seat count test'
  )$$,
  '22023',
  'invalid correction',
  'admin corrections also cannot exceed max_seats'
);
SELECT public.admin_correct_invitation_rsvp(
  '00000000-0000-0000-0000-000000000041',
  'aal2',
  (SELECT invitation_id FROM phase4_test_invitations WHERE kind = 'confirmed-a'),
  'declined',
  0,
  NULL,
  'Corrected after guest contacted the hosts'
);
SELECT extensions.is(
  (SELECT pg_catalog.count(*)::integer
   FROM public.admin_audit_log
   WHERE action = 'rsvp.correct'
     AND invitation_id = (
       SELECT invitation_id FROM phase4_test_invitations WHERE kind = 'confirmed-a'
     )
     AND reason = 'Corrected after guest contacted the hosts'),
  1,
  'admin RSVP correction requires and records an audit reason'
);
SELECT extensions.throws_ok(
  $$INSERT INTO public.admin_audit_log (action, reason, details)
    VALUES ('invitation.update', 'token=' || repeat('a', 43), '{}'::jsonb)$$,
  '23514',
  'audit table rejects raw-token-shaped values'
);
SELECT extensions.throws_ok(
  $$SELECT app_private.write_admin_audit(
    NULL,
    'contacts.read',
    NULL,
    'Contact alice@example.test needs follow-up',
    '{}'::jsonb
  )$$,
  '22023',
  'audit metadata must not contain personal or secret data',
  'audit writer rejects email addresses'
);
SELECT extensions.throws_ok(
  $$SELECT app_private.write_admin_audit(
    NULL,
    'contacts.read',
    NULL,
    'Call +1 (555) 555-0101 about the RSVP',
    '{}'::jsonb
  )$$,
  '22023',
  'audit metadata must not contain personal or secret data',
  'audit writer rejects phone numbers'
);
SELECT extensions.throws_ok(
  $$SELECT app_private.write_admin_audit(
    NULL,
    'contacts.read',
    NULL,
    'Review consented contacts',
    '{"phone":"+1 (555) 555-0101"}'::jsonb
  )$$,
  '22023',
  'audit metadata must not contain personal or secret data',
  'audit writer rejects phone numbers in JSON metadata'
);
SELECT extensions.throws_ok(
  $$SELECT app_private.write_admin_audit(
    NULL,
    'contacts.read',
    NULL,
    'Authorization secret=server-key',
    '{}'::jsonb
  )$$,
  '22023',
  'audit metadata must not contain personal or secret data',
  'audit writer rejects credential material'
);
SELECT extensions.throws_ok(
  $$SELECT app_private.write_admin_audit(
    NULL,
    'contacts.read',
    NULL,
    'Review contact access after incident',
    '{"email":"alice@example.test"}'::jsonb
  )$$,
  '22023',
  'audit metadata must not contain personal or secret data',
  'audit writer rejects personal data in metadata details'
);
SELECT extensions.throws_ok(
  $$INSERT INTO public.admin_audit_log (action, reason, details)
    VALUES ('contacts.read', 'Contact alice@example.test needs follow-up', '{}'::jsonb)$$,
  '23514',
  NULL,
  'audit table constraint rejects email addresses even if the writer is bypassed'
);
SELECT extensions.throws_ok(
  $$INSERT INTO public.admin_audit_log (action, reason, details)
    VALUES ('contacts.read', NULL, '{"email":"alice@example.test"}'::jsonb)$$,
  '23514',
  NULL,
  'audit table constraint rejects personal data in JSON metadata'
);
SELECT extensions.throws_ok(
  $$INSERT INTO public.admin_audit_log (action, reason, details)
    VALUES ('contacts.read', 'Review consented contacts', '{"phone":"+1 (555) 555-0101"}'::jsonb)$$,
  '23514',
  NULL,
  'audit table constraint rejects phone numbers in JSON metadata even if the writer is bypassed'
);
SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1
    FROM public.admin_audit_log AS a
    WHERE a.action = 'contacts.read'
      AND (
        COALESCE(a.reason, '') ~* '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}'
        OR COALESCE(a.reason, '') ~ '(^|[^0-9])[+]?[0-9]{10,}([^0-9]|$)|(^|[^0-9])[+]?[0-9][0-9 ().-]{10,}[0-9]([^0-9]|$)'
        OR a.details::text ~* '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}'
        OR a.details::text ~ '[A-Za-z0-9_-]{43}'
      )
  ),
  'contact-query audit records do not copy the returned contact data'
);
SELECT extensions.is(
  (SELECT pg_catalog.count(*)::integer
   FROM public.get_confirmed_playlist(
     (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'confirmed-b')
   )),
  1,
  'playlist hides songs from an invitation later corrected to declined'
);

SELECT extensions.throws_ok(
  $$SELECT public.admin_create_invitation(
    '00000000-0000-0000-0000-000000000099',
    'aal2',
    'Unauthorized admin creation',
    2
  )$$,
  '42501',
  'admin access denied',
  'service-side admin RPC still checks allowlist membership'
);
SELECT extensions.throws_ok(
  $$SELECT public.admin_create_invitation(
    '00000000-0000-0000-0000-000000000041',
    'aal1',
    'MFA required',
    2
  )$$,
  '42501',
  'admin access denied',
  'admin create operation requires verified AAL2'
);

UPDATE phase4_test_invitations
SET original_token_hash = token_hash
WHERE kind = 'pending';
WITH rotated AS (
  SELECT t.invitation_id,
         public.admin_regenerate_invitation_token(
           '00000000-0000-0000-0000-000000000041',
           'aal2',
           t.invitation_id
         ) ->> 'token' AS new_token
  FROM phase4_test_invitations AS t
  WHERE t.kind = 'pending'
)
UPDATE phase4_test_invitations AS t
SET raw_token = r.new_token,
    token_hash = extensions.digest(pg_catalog.convert_to(r.new_token, 'UTF8'), 'sha256')
FROM rotated AS r
WHERE t.invitation_id = r.invitation_id
  AND t.kind = 'pending';

SELECT extensions.ok(
  (SELECT token_hash = (
      SELECT i.token_hash
      FROM public.invitations AS i
      WHERE i.id = t.invitation_id
    )
   FROM phase4_test_invitations AS t
   WHERE t.kind = 'pending'),
  'regenerated token is stored only as its SHA-256 digest'
);
SELECT extensions.is(
  public.resolve_invitation(
    (SELECT original_token_hash FROM phase4_test_invitations WHERE kind = 'pending')
  ),
  '{"valid":false}'::jsonb,
  'old token stops resolving after regeneration'
);

SELECT extensions.is(
  public.resolve_invitation(
    (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'pending')
  ) ->> 'status',
  'pending',
  'regenerated token resolves to the same invitation'
);
SELECT public.admin_revoke_invitation_token(
  '00000000-0000-0000-0000-000000000041',
  'aal2',
  (SELECT invitation_id FROM phase4_test_invitations WHERE kind = 'pending')
);
SELECT extensions.is(
  public.resolve_invitation(
    (SELECT token_hash FROM phase4_test_invitations WHERE kind = 'pending')
  ),
  '{"valid":false}'::jsonb,
  'revoked token no longer resolves'
);

SELECT extensions.throws_ok(
  $$SELECT public.admin_purge_expired_data(
    '00000000-0000-0000-0000-000000000041',
    'aal2',
    'Premature retention test'
  )$$,
  '22023',
  'retention deadlines have not elapsed',
  'retention purge is rejected before approved deadlines'
);
UPDATE public.event_retention_policy
SET event_date = CURRENT_DATE - 100,
    contacts_delete_after = CURRENT_DATE - 1
WHERE singleton;
SELECT public.admin_purge_expired_data(
  '00000000-0000-0000-0000-000000000041',
  'aal2',
  'Expired local test fixtures'
);
SELECT extensions.is(
  (SELECT pg_catalog.count(*)::integer
   FROM public.letters AS l
   JOIN phase4_test_invitations AS t ON t.invitation_id = l.invitation_id),
  0,
  'manual retention operation deletes letters after event plus retention window'
);
SELECT extensions.is(
  (SELECT pg_catalog.count(*)::integer
   FROM public.songs AS s
   JOIN phase4_test_invitations AS t ON t.invitation_id = s.invitation_id),
  0,
  'manual retention operation deletes songs after event plus retention window'
);
SELECT extensions.is(
  (SELECT pg_catalog.count(*)::integer FROM public.invitation_contacts),
  0,
  'manual retention operation deletes contacts only after configured date'
);
SELECT extensions.is(
  (SELECT pg_catalog.count(*)::integer
   FROM public.invitations
   WHERE rsvp_note IS NOT NULL),
  0,
  'manual retention operation clears RSVP notes after event plus 90 days'
);

SELECT * FROM extensions.finish();
ROLLBACK;
