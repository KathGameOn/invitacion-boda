-- Fase 4B, etapa 4: roles internos sin login y permisos mínimos para RPC.
-- Ninguno de estos roles se concede a anon, authenticated ni service_role.

DO $roles$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'guest_rpc_owner'
  ) THEN
    EXECUTE 'CREATE ROLE guest_rpc_owner NOLOGIN NOINHERIT NOBYPASSRLS';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'admin_rpc_owner'
  ) THEN
    EXECUTE 'CREATE ROLE admin_rpc_owner NOLOGIN NOINHERIT NOBYPASSRLS';
  END IF;
END;
$roles$;

ALTER ROLE guest_rpc_owner
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION
  NOLOGIN NOINHERIT NOBYPASSRLS PASSWORD NULL;
ALTER ROLE admin_rpc_owner
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION
  NOLOGIN NOINHERIT NOBYPASSRLS PASSWORD NULL;

DO $rpc_owner_preflight$
DECLARE
  v_guest_oid oid;
  v_admin_oid oid;
  v_membership record;
BEGIN
  SELECT oid INTO v_guest_oid
  FROM pg_catalog.pg_roles
  WHERE rolname = 'guest_rpc_owner';
  SELECT oid INTO v_admin_oid
  FROM pg_catalog.pg_roles
  WHERE rolname = 'admin_rpc_owner';

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    WHERE c.relowner IN (v_guest_oid, v_admin_oid)
      AND pg_catalog.left(n.nspname, 3) <> 'pg_'
      AND n.nspname <> 'information_schema'
  )
  OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE p.proowner IN (v_guest_oid, v_admin_oid)
      AND pg_catalog.left(n.nspname, 3) <> 'pg_'
      AND n.nspname <> 'information_schema'
  )
  OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_namespace AS n
    WHERE n.nspowner IN (v_guest_oid, v_admin_oid)
      AND pg_catalog.left(n.nspname, 3) <> 'pg_'
      AND n.nspname <> 'information_schema'
  )
  OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_type AS t
    JOIN pg_catalog.pg_namespace AS n ON n.oid = t.typnamespace
    WHERE t.typowner IN (v_guest_oid, v_admin_oid)
      AND pg_catalog.left(n.nspname, 3) <> 'pg_'
      AND n.nspname <> 'information_schema'
  )
  OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_database AS d
    WHERE d.datdba IN (v_guest_oid, v_admin_oid)
  )
  OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_tablespace AS t
    WHERE t.spcowner IN (v_guest_oid, v_admin_oid)
  )
  OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_largeobject_metadata AS lom
    WHERE lom.lomowner IN (v_guest_oid, v_admin_oid)
  )
  OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_extension AS e
    WHERE e.extowner IN (v_guest_oid, v_admin_oid)
  )
  OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_language AS l
    WHERE l.lanowner IN (v_guest_oid, v_admin_oid)
  )
  OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_foreign_data_wrapper AS f
    WHERE f.fdwowner IN (v_guest_oid, v_admin_oid)
  )
  OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_foreign_server AS s
    WHERE s.srvowner IN (v_guest_oid, v_admin_oid)
  )
  OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_default_acl AS da
    WHERE da.defaclrole IN (v_guest_oid, v_admin_oid)
  ) THEN
    RAISE EXCEPTION
      'RPC owner roles have unexpected ownership/default ACLs; inspect them before applying this migration';
  END IF;

  FOR v_membership IN
    SELECT
      pg_catalog.pg_get_userbyid(m.roleid) AS granted_role,
      pg_catalog.pg_get_userbyid(m.member) AS member_role
    FROM pg_catalog.pg_auth_members AS m
    WHERE m.roleid IN (v_guest_oid, v_admin_oid)
       OR m.member IN (v_guest_oid, v_admin_oid)
  LOOP
    EXECUTE pg_catalog.format(
      'REVOKE %I FROM %I',
      v_membership.granted_role,
      v_membership.member_role
    );
  END LOOP;
END;
$rpc_owner_preflight$;

-- Clear preexisting ACL grants in user schemas before applying the allowlist.
DO $rpc_owner_acl_reset$
DECLARE
  v_schema record;
  v_type record;
  v_column record;
  v_database record;
  v_tablespace record;
  v_large_object record;
BEGIN
  FOR v_schema IN
    SELECT n.nspname
    FROM pg_catalog.pg_namespace AS n
    WHERE pg_catalog.left(n.nspname, 3) <> 'pg_'
      AND n.nspname <> 'information_schema'
  LOOP
    EXECUTE pg_catalog.format(
      'REVOKE ALL ON SCHEMA %I FROM guest_rpc_owner, admin_rpc_owner',
      v_schema.nspname
    );
    EXECUTE pg_catalog.format(
      'REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA %I FROM guest_rpc_owner, admin_rpc_owner',
      v_schema.nspname
    );
    FOR v_column IN
      SELECT n.nspname, c.relname, a.attname
      FROM pg_catalog.pg_attribute AS a
      JOIN pg_catalog.pg_class AS c ON c.oid = a.attrelid
      JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
      CROSS JOIN LATERAL pg_catalog.aclexplode(a.attacl) AS acl
      WHERE n.nspname = v_schema.nspname
        AND a.attnum > 0
        AND NOT a.attisdropped
        AND a.attacl IS NOT NULL
        AND acl.grantee IN (
          SELECT r.oid FROM pg_catalog.pg_roles AS r
          WHERE r.rolname = ANY (ARRAY['guest_rpc_owner', 'admin_rpc_owner'])
        )
    LOOP
      EXECUTE pg_catalog.format(
        'REVOKE ALL (%I) ON TABLE %I.%I FROM guest_rpc_owner, admin_rpc_owner',
        v_column.attname,
        v_column.nspname,
        v_column.relname
      );
    END LOOP;
    EXECUTE pg_catalog.format(
      'REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA %I FROM guest_rpc_owner, admin_rpc_owner',
      v_schema.nspname
    );
    EXECUTE pg_catalog.format(
      'REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA %I FROM guest_rpc_owner, admin_rpc_owner',
      v_schema.nspname
    );

    FOR v_type IN
      SELECT t.typname
      FROM pg_catalog.pg_type AS t
      WHERE t.typnamespace = pg_catalog.to_regnamespace(v_schema.nspname)
        AND t.typelem = 0
        AND t.typtype IN ('b', 'd', 'e', 'm', 'r')
    LOOP
      EXECUTE pg_catalog.format(
        'REVOKE USAGE ON TYPE %I.%I FROM guest_rpc_owner, admin_rpc_owner',
        v_schema.nspname,
        v_type.typname
      );
    END LOOP;
  END LOOP;

  FOR v_database IN
    SELECT d.datname FROM pg_catalog.pg_database AS d
  LOOP
    EXECUTE pg_catalog.format(
      'REVOKE ALL PRIVILEGES ON DATABASE %I FROM guest_rpc_owner, admin_rpc_owner',
      v_database.datname
    );
  END LOOP;

  FOR v_tablespace IN
    SELECT t.spcname FROM pg_catalog.pg_tablespace AS t
  LOOP
    EXECUTE pg_catalog.format(
      'REVOKE CREATE ON TABLESPACE %I FROM guest_rpc_owner, admin_rpc_owner',
      v_tablespace.spcname
    );
  END LOOP;

  FOR v_large_object IN
    SELECT DISTINCT lom.oid
    FROM pg_catalog.pg_largeobject_metadata AS lom
    CROSS JOIN LATERAL pg_catalog.aclexplode(lom.lomacl) AS acl
    WHERE lom.lomacl IS NOT NULL
      AND acl.grantee IN (
        SELECT r.oid FROM pg_catalog.pg_roles AS r
        WHERE r.rolname = ANY (ARRAY['guest_rpc_owner', 'admin_rpc_owner'])
      )
  LOOP
    EXECUTE pg_catalog.format(
      'REVOKE ALL ON LARGE OBJECT %s FROM guest_rpc_owner, admin_rpc_owner',
      v_large_object.oid
    );
  END LOOP;
END;
$rpc_owner_acl_reset$;

GRANT USAGE ON SCHEMA public, app_private, extensions
  TO guest_rpc_owner, admin_rpc_owner;
GRANT USAGE ON TYPE
  public.invitation_status,
  public.admin_user_status,
  public.contact_consent_status,
  public.submission_kind,
  public.admin_audit_action
  TO guest_rpc_owner, admin_rpc_owner;

-- Public function ownership transfer requires CREATE temporarily.
GRANT CREATE ON SCHEMA public TO guest_rpc_owner, admin_rpc_owner;

-- Guest RPCs can only see the invitation whose validated token is in local
-- transaction context, and its related rows. They cannot read private letters
-- or contact values, nor the identity of playlist contributors.
GRANT SELECT ON public.invitations TO guest_rpc_owner;
GRANT UPDATE (status, attending_seats, rsvp_note, responded_at)
  ON public.invitations TO guest_rpc_owner;
GRANT SELECT (invitation_id, consent_status)
  ON public.invitation_contacts TO guest_rpc_owner;
GRANT INSERT (
  invitation_id, email, phone, consent_status, consent_at, consent_version
) ON public.invitation_contacts TO guest_rpc_owner;
GRANT UPDATE (email, phone, consent_status, withdrawn_at)
  ON public.invitation_contacts TO guest_rpc_owner;
GRANT SELECT, INSERT ON public.invitation_submission_limits TO guest_rpc_owner;
GRANT UPDATE (last_submitted_at)
  ON public.invitation_submission_limits TO guest_rpc_owner;
GRANT INSERT (invitation_id, author_name, title, message)
  ON public.letters TO guest_rpc_owner;
GRANT INSERT (
  invitation_id, submitted_by, song_title, artist, spotify_url, dedication
) ON public.songs TO guest_rpc_owner;
GRANT SELECT ON public.consent_policy_versions TO guest_rpc_owner;
GRANT EXECUTE ON FUNCTION app_private.list_confirmed_playlist()
  TO guest_rpc_owner;

CREATE POLICY guest_invitation_select
  ON public.invitations FOR SELECT TO guest_rpc_owner
  USING (
    token_hash = pg_catalog.decode(
      NULLIF(pg_catalog.current_setting('app.invitation_token_hash', true), ''),
      'hex'
    )
  );
CREATE POLICY guest_invitation_update
  ON public.invitations FOR UPDATE TO guest_rpc_owner
  USING (
    token_hash = pg_catalog.decode(
      NULLIF(pg_catalog.current_setting('app.invitation_token_hash', true), ''),
      'hex'
    )
  )
  WITH CHECK (
    token_hash = pg_catalog.decode(
      NULLIF(pg_catalog.current_setting('app.invitation_token_hash', true), ''),
      'hex'
    )
  );
CREATE POLICY guest_contact_select
  ON public.invitation_contacts FOR SELECT TO guest_rpc_owner
  USING (
    invitation_id = NULLIF(
      pg_catalog.current_setting('app.invitation_id', true),
      ''
    )::uuid
  );
CREATE POLICY guest_contact_insert
  ON public.invitation_contacts FOR INSERT TO guest_rpc_owner
  WITH CHECK (
    invitation_id = NULLIF(
      pg_catalog.current_setting('app.invitation_id', true),
      ''
    )::uuid
  );
CREATE POLICY guest_contact_update
  ON public.invitation_contacts FOR UPDATE TO guest_rpc_owner
  USING (
    invitation_id = NULLIF(
      pg_catalog.current_setting('app.invitation_id', true),
      ''
    )::uuid
  )
  WITH CHECK (
    invitation_id = NULLIF(
      pg_catalog.current_setting('app.invitation_id', true),
      ''
    )::uuid
  );
CREATE POLICY guest_submission_limit
  ON public.invitation_submission_limits FOR ALL TO guest_rpc_owner
  USING (
    invitation_id = NULLIF(
      pg_catalog.current_setting('app.invitation_id', true),
      ''
    )::uuid
  )
  WITH CHECK (
    invitation_id = NULLIF(
      pg_catalog.current_setting('app.invitation_id', true),
      ''
    )::uuid
  );
CREATE POLICY guest_letter_insert
  ON public.letters FOR INSERT TO guest_rpc_owner
  WITH CHECK (
    invitation_id = NULLIF(
      pg_catalog.current_setting('app.invitation_id', true),
      ''
    )::uuid
  );

-- The guest role deliberately has no songs SELECT grant; playlist access goes
-- through a narrow helper that omits submitted_by and invitation_id.

-- Administrative RPCs need broader data access, but only after the RPC checks
-- the allowlist, verified email, and AAL2 supplied by the trusted Edge layer.
GRANT SELECT, INSERT, UPDATE ON public.invitations TO admin_rpc_owner;
GRANT SELECT, UPDATE, DELETE ON public.invitation_contacts TO admin_rpc_owner;
GRANT SELECT, DELETE ON public.letters, public.songs TO admin_rpc_owner;
GRANT SELECT ON public.invitation_submission_limits TO admin_rpc_owner;
GRANT SELECT, UPDATE (auth_user_id, status, linked_at)
  ON public.admin_users TO admin_rpc_owner;
GRANT SELECT, INSERT ON public.admin_audit_log TO admin_rpc_owner;
GRANT SELECT ON public.consent_policy_versions TO admin_rpc_owner;
GRANT SELECT, UPDATE ON public.event_retention_policy TO admin_rpc_owner;

CREATE POLICY admin_invitations_all
  ON public.invitations FOR ALL TO admin_rpc_owner
  USING (true) WITH CHECK (true);
CREATE POLICY admin_invitation_contacts_all
  ON public.invitation_contacts FOR ALL TO admin_rpc_owner
  USING (true) WITH CHECK (true);
CREATE POLICY admin_letters_all
  ON public.letters FOR ALL TO admin_rpc_owner
  USING (true) WITH CHECK (true);
CREATE POLICY admin_songs_all
  ON public.songs FOR ALL TO admin_rpc_owner
  USING (true) WITH CHECK (true);
CREATE POLICY admin_submission_limits_all
  ON public.invitation_submission_limits FOR ALL TO admin_rpc_owner
  USING (true) WITH CHECK (true);
CREATE POLICY admin_users_all
  ON public.admin_users FOR ALL TO admin_rpc_owner
  USING (true) WITH CHECK (true);
CREATE POLICY admin_audit_log_all
  ON public.admin_audit_log FOR ALL TO admin_rpc_owner
  USING (true) WITH CHECK (true);
CREATE POLICY admin_consent_versions_all
  ON public.consent_policy_versions FOR ALL TO admin_rpc_owner
  USING (true) WITH CHECK (true);
CREATE POLICY admin_retention_policy_all
  ON public.event_retention_policy FOR ALL TO admin_rpc_owner
  USING (true) WITH CHECK (true);

GRANT EXECUTE ON FUNCTION app_private.assert_authorized_admin(uuid, text)
  TO admin_rpc_owner;
GRANT EXECUTE ON FUNCTION app_private.issue_invitation_token()
  TO admin_rpc_owner;
GRANT EXECUTE ON FUNCTION app_private.write_admin_audit(
  uuid, public.admin_audit_action, uuid, text, jsonb
) TO admin_rpc_owner;
GRANT EXECUTE ON FUNCTION app_private.verified_auth_email(uuid)
  TO admin_rpc_owner;
GRANT EXECUTE ON FUNCTION extensions.gen_random_bytes(integer)
  TO admin_rpc_owner;
GRANT EXECUTE ON FUNCTION extensions.digest(bytea, text)
  TO admin_rpc_owner;

ALTER FUNCTION public.resolve_invitation(bytea) OWNER TO guest_rpc_owner;
ALTER FUNCTION public.submit_invitation_rsvp(
  bytea, public.invitation_status, integer, text, text, text, boolean, text
) OWNER TO guest_rpc_owner;
ALTER FUNCTION public.get_confirmed_playlist(bytea) OWNER TO guest_rpc_owner;
ALTER FUNCTION public.withdraw_invitation_reminder_consent(bytea)
  OWNER TO guest_rpc_owner;
ALTER FUNCTION public.submit_invitation_letter(bytea, text, text, text)
  OWNER TO guest_rpc_owner;
ALTER FUNCTION public.submit_invitation_song(bytea, text, text, text, text, text)
  OWNER TO guest_rpc_owner;

ALTER FUNCTION public.claim_admin_access(uuid) OWNER TO admin_rpc_owner;
ALTER FUNCTION public.admin_create_invitation(uuid, text, text, integer)
  OWNER TO admin_rpc_owner;
ALTER FUNCTION public.admin_update_invitation(uuid, text, uuid, text, integer)
  OWNER TO admin_rpc_owner;
ALTER FUNCTION public.admin_regenerate_invitation_token(uuid, text, uuid)
  OWNER TO admin_rpc_owner;
ALTER FUNCTION public.admin_revoke_invitation_token(uuid, text, uuid)
  OWNER TO admin_rpc_owner;
ALTER FUNCTION public.admin_correct_invitation_rsvp(
  uuid, text, uuid, public.invitation_status, integer, text, text
) OWNER TO admin_rpc_owner;
ALTER FUNCTION public.admin_archive_invitation(uuid, text, uuid, text)
  OWNER TO admin_rpc_owner;
ALTER FUNCTION public.admin_list_invitations(
  uuid, text, public.invitation_status, text, integer, integer
) OWNER TO admin_rpc_owner;
ALTER FUNCTION public.admin_list_letters(uuid, text, uuid)
  OWNER TO admin_rpc_owner;
ALTER FUNCTION public.admin_list_songs(uuid, text) OWNER TO admin_rpc_owner;
ALTER FUNCTION public.admin_list_consented_contacts(uuid, text, text)
  OWNER TO admin_rpc_owner;
ALTER FUNCTION public.admin_list_audit_log(uuid, text, integer)
  OWNER TO admin_rpc_owner;
ALTER FUNCTION public.admin_set_contact_purge_after(uuid, text, date, text)
  OWNER TO admin_rpc_owner;
ALTER FUNCTION public.admin_purge_expired_data(uuid, text, text)
  OWNER TO admin_rpc_owner;

-- Expose RPC execution only after ownership and internal RLS are in place.
GRANT EXECUTE ON FUNCTION public.resolve_invitation(bytea) TO service_role;
GRANT EXECUTE ON FUNCTION public.submit_invitation_rsvp(
  bytea, public.invitation_status, integer, text, text, text, boolean, text
) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_confirmed_playlist(bytea) TO service_role;
GRANT EXECUTE ON FUNCTION public.withdraw_invitation_reminder_consent(bytea)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.submit_invitation_letter(bytea, text, text, text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_create_invitation(uuid, text, text, integer)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_invitation(uuid, text, uuid, text, integer)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_regenerate_invitation_token(uuid, text, uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_revoke_invitation_token(uuid, text, uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_correct_invitation_rsvp(
  uuid, text, uuid, public.invitation_status, integer, text, text
) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_archive_invitation(uuid, text, uuid, text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_invitations(
  uuid, text, public.invitation_status, text, integer, integer
) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_letters(uuid, text, uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_songs(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_consented_contacts(uuid, text, text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_audit_log(uuid, text, integer)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_contact_purge_after(uuid, text, date, text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_purge_expired_data(uuid, text, text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_admin_access(uuid) TO service_role;

REVOKE CREATE ON SCHEMA public FROM guest_rpc_owner, admin_rpc_owner;
REVOKE ALL ON FUNCTION app_private.verified_auth_email(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION app_private.list_confirmed_playlist()
  FROM PUBLIC, anon, authenticated, service_role;

