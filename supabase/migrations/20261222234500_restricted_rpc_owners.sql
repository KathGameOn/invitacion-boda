-- Fase 4B, etapa 4: roles internos sin login y permisos mínimos para RPC.
-- Ninguno de estos roles se concede a anon, authenticated ni service_role.

DO $roles$
DECLARE
  v_role name;
  v_attributes record;
BEGIN
  FOREACH v_role IN ARRAY ARRAY[
    'wedding_guest_rpc_owner'::name,
    'wedding_admin_rpc_owner'::name
  ] LOOP
    SELECT r.rolsuper, r.rolcreatedb, r.rolcreaterole, r.rolreplication,
           r.rolcanlogin, r.rolinherit, r.rolbypassrls
    INTO v_attributes
    FROM pg_catalog.pg_roles AS r
    WHERE r.rolname = v_role;

    IF NOT FOUND THEN
      EXECUTE pg_catalog.format(
        'CREATE ROLE %I NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOLOGIN NOINHERIT NOBYPASSRLS ROLE postgres',
        v_role
      );
    ELSIF v_attributes.rolsuper
      OR v_attributes.rolcreatedb
      OR v_attributes.rolcreaterole
      OR v_attributes.rolreplication
      OR v_attributes.rolcanlogin
      OR v_attributes.rolinherit
      OR v_attributes.rolbypassrls THEN
      RAISE EXCEPTION
        'Existing RPC owner role % has unsafe attributes; inspect and remediate it outside this migration',
        v_role;
    ELSE
      RAISE EXCEPTION
        'RPC owner role % already exists; inspect its ownership, ACLs, and memberships before continuing',
        v_role;
    END IF;
  END LOOP;
END;
$roles$;

-- Supabase Hosted creates a protected bootstrap membership while postgres
-- creates roles. Preserve it and add a separate grant used only for SET ROLE.
GRANT wedding_guest_rpc_owner TO postgres
  WITH SET TRUE, INHERIT FALSE, ADMIN FALSE;
GRANT wedding_admin_rpc_owner TO postgres
  WITH SET TRUE, INHERIT FALSE, ADMIN FALSE;

DO $rpc_owner_preflight$
DECLARE
  v_guest_oid oid;
  v_admin_oid oid;
  v_postgres_oid oid;
  v_postgres_is_superuser boolean;
  v_expected_memberships integer;
BEGIN
  SELECT oid INTO v_guest_oid
  FROM pg_catalog.pg_roles
  WHERE rolname = 'wedding_guest_rpc_owner';
  SELECT oid INTO v_admin_oid
  FROM pg_catalog.pg_roles
  WHERE rolname = 'wedding_admin_rpc_owner';
  SELECT oid, rolsuper
  INTO v_postgres_oid, v_postgres_is_superuser
  FROM pg_catalog.pg_roles
  WHERE rolname = 'postgres';

  v_expected_memberships := CASE
    WHEN v_postgres_is_superuser THEN 1
    ELSE 2
  END;

  IF v_guest_oid IS NULL OR v_admin_oid IS NULL OR v_postgres_oid IS NULL THEN
    RAISE EXCEPTION 'Expected RPC owner roles and postgres role must exist';
  END IF;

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

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_auth_members AS m
    WHERE (
      m.roleid IN (v_guest_oid, v_admin_oid)
      AND NOT (
        m.member = v_postgres_oid
        AND (
          (
            m.grantor = v_postgres_oid
            AND NOT m.admin_option
            AND m.set_option
            AND NOT m.inherit_option
          )
          OR (
            NOT v_postgres_is_superuser
            AND m.grantor = (
              SELECT r.oid
              FROM pg_catalog.pg_roles AS r
              WHERE r.rolname = 'supabase_admin'
            )
            AND m.admin_option
            AND NOT m.set_option
            AND NOT m.inherit_option
          )
        )
      )
    )
    OR m.member IN (v_guest_oid, v_admin_oid)
  ) THEN
    RAISE EXCEPTION
      'RPC owner roles have unexpected membership grants; inspect them before continuing';
  END IF;

  IF (
    SELECT pg_catalog.count(*)
    FROM pg_catalog.pg_auth_members
    WHERE roleid = v_guest_oid AND member = v_postgres_oid
  ) <> v_expected_memberships
  OR (
    SELECT pg_catalog.count(*)
    FROM pg_catalog.pg_auth_members
    WHERE roleid = v_admin_oid AND member = v_postgres_oid
  ) <> v_expected_memberships
  OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_auth_members
    WHERE roleid = v_guest_oid
      AND member = v_postgres_oid
      AND grantor = v_postgres_oid
      AND set_option
      AND NOT inherit_option
      AND NOT admin_option
  )
  OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_auth_members
    WHERE roleid = v_admin_oid
      AND member = v_postgres_oid
      AND grantor = v_postgres_oid
      AND set_option
      AND NOT inherit_option
      AND NOT admin_option
  ) THEN
    RAISE EXCEPTION
      'RPC owner roles must have only the expected Hosted bootstrap grant and a separate SET-only postgres grant';
  END IF;
END;
$rpc_owner_preflight$;

GRANT USAGE ON SCHEMA public, app_private, extensions
  TO wedding_guest_rpc_owner, wedding_admin_rpc_owner;
GRANT USAGE ON TYPE
  public.invitation_status,
  public.admin_user_status,
  public.contact_consent_status,
  public.submission_kind,
  public.admin_audit_action
  TO wedding_guest_rpc_owner, wedding_admin_rpc_owner;

-- The postgres membership created with ROLE postgres permits SECURITY DEFINER
-- ownership transfers; schema CREATE is granted only for the transfer window.
GRANT CREATE ON SCHEMA public TO wedding_guest_rpc_owner, wedding_admin_rpc_owner;

-- Guest RPCs can only see the invitation whose validated token is in local
-- transaction context, and its related rows. They cannot read private letters
-- or contact values, nor the identity of playlist contributors.
GRANT SELECT ON public.invitations TO wedding_guest_rpc_owner;
GRANT UPDATE (status, attending_seats, rsvp_note, responded_at)
  ON public.invitations TO wedding_guest_rpc_owner;
GRANT SELECT (invitation_id, consent_status)
  ON public.invitation_contacts TO wedding_guest_rpc_owner;
GRANT INSERT (
  invitation_id, email, phone, consent_status, consent_at, consent_version
) ON public.invitation_contacts TO wedding_guest_rpc_owner;
GRANT UPDATE (email, phone, consent_status, withdrawn_at)
  ON public.invitation_contacts TO wedding_guest_rpc_owner;
GRANT SELECT, INSERT ON public.invitation_submission_limits TO wedding_guest_rpc_owner;
GRANT UPDATE (last_submitted_at)
  ON public.invitation_submission_limits TO wedding_guest_rpc_owner;
GRANT INSERT (invitation_id, author_name, title, message)
  ON public.letters TO wedding_guest_rpc_owner;
GRANT INSERT (
  invitation_id, submitted_by, song_title, artist, spotify_url, dedication
) ON public.songs TO wedding_guest_rpc_owner;
GRANT SELECT ON public.consent_policy_versions TO wedding_guest_rpc_owner;
GRANT EXECUTE ON FUNCTION app_private.list_confirmed_playlist()
  TO wedding_guest_rpc_owner;

CREATE POLICY guest_invitation_select
  ON public.invitations FOR SELECT TO wedding_guest_rpc_owner
  USING (
    token_hash = pg_catalog.decode(
      NULLIF(pg_catalog.current_setting('app.invitation_token_hash', true), ''),
      'hex'
    )
  );
CREATE POLICY guest_invitation_update
  ON public.invitations FOR UPDATE TO wedding_guest_rpc_owner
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
  ON public.invitation_contacts FOR SELECT TO wedding_guest_rpc_owner
  USING (
    invitation_id = NULLIF(
      pg_catalog.current_setting('app.invitation_id', true),
      ''
    )::uuid
  );
CREATE POLICY guest_contact_insert
  ON public.invitation_contacts FOR INSERT TO wedding_guest_rpc_owner
  WITH CHECK (
    invitation_id = NULLIF(
      pg_catalog.current_setting('app.invitation_id', true),
      ''
    )::uuid
  );
CREATE POLICY guest_contact_update
  ON public.invitation_contacts FOR UPDATE TO wedding_guest_rpc_owner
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
  ON public.invitation_submission_limits FOR ALL TO wedding_guest_rpc_owner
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
  ON public.letters FOR INSERT TO wedding_guest_rpc_owner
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
GRANT SELECT, INSERT, UPDATE ON public.invitations TO wedding_admin_rpc_owner;
GRANT SELECT, UPDATE, DELETE ON public.invitation_contacts TO wedding_admin_rpc_owner;
GRANT SELECT, DELETE ON public.letters, public.songs TO wedding_admin_rpc_owner;
GRANT SELECT ON public.invitation_submission_limits TO wedding_admin_rpc_owner;
GRANT SELECT, UPDATE (auth_user_id, status, linked_at)
  ON public.admin_users TO wedding_admin_rpc_owner;
GRANT SELECT, INSERT ON public.admin_audit_log TO wedding_admin_rpc_owner;
GRANT SELECT ON public.consent_policy_versions TO wedding_admin_rpc_owner;
GRANT SELECT, UPDATE ON public.event_retention_policy TO wedding_admin_rpc_owner;

CREATE POLICY admin_invitations_all
  ON public.invitations FOR ALL TO wedding_admin_rpc_owner
  USING (true) WITH CHECK (true);
CREATE POLICY admin_invitation_contacts_all
  ON public.invitation_contacts FOR ALL TO wedding_admin_rpc_owner
  USING (true) WITH CHECK (true);
CREATE POLICY admin_letters_all
  ON public.letters FOR ALL TO wedding_admin_rpc_owner
  USING (true) WITH CHECK (true);
CREATE POLICY admin_songs_all
  ON public.songs FOR ALL TO wedding_admin_rpc_owner
  USING (true) WITH CHECK (true);
CREATE POLICY admin_submission_limits_all
  ON public.invitation_submission_limits FOR ALL TO wedding_admin_rpc_owner
  USING (true) WITH CHECK (true);
CREATE POLICY admin_users_all
  ON public.admin_users FOR ALL TO wedding_admin_rpc_owner
  USING (true) WITH CHECK (true);
CREATE POLICY admin_audit_log_all
  ON public.admin_audit_log FOR ALL TO wedding_admin_rpc_owner
  USING (true) WITH CHECK (true);
CREATE POLICY admin_consent_versions_all
  ON public.consent_policy_versions FOR ALL TO wedding_admin_rpc_owner
  USING (true) WITH CHECK (true);
CREATE POLICY admin_retention_policy_all
  ON public.event_retention_policy FOR ALL TO wedding_admin_rpc_owner
  USING (true) WITH CHECK (true);

GRANT EXECUTE ON FUNCTION app_private.assert_authorized_admin(uuid, text)
  TO wedding_admin_rpc_owner;
GRANT EXECUTE ON FUNCTION app_private.issue_invitation_token()
  TO wedding_admin_rpc_owner;
GRANT EXECUTE ON FUNCTION app_private.write_admin_audit(
  uuid, public.admin_audit_action, uuid, text, jsonb
) TO wedding_admin_rpc_owner;
GRANT EXECUTE ON FUNCTION app_private.verified_auth_email(uuid)
  TO wedding_admin_rpc_owner;
GRANT EXECUTE ON FUNCTION extensions.gen_random_bytes(integer)
  TO wedding_admin_rpc_owner;
GRANT EXECUTE ON FUNCTION extensions.digest(bytea, text)
  TO wedding_admin_rpc_owner;

-- Apply service execution grants while postgres still owns these functions.
-- Ownership changes below are committed atomically with these grants.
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

ALTER FUNCTION public.resolve_invitation(bytea) OWNER TO wedding_guest_rpc_owner;
ALTER FUNCTION public.submit_invitation_rsvp(
  bytea, public.invitation_status, integer, text, text, text, boolean, text
) OWNER TO wedding_guest_rpc_owner;
ALTER FUNCTION public.get_confirmed_playlist(bytea) OWNER TO wedding_guest_rpc_owner;
ALTER FUNCTION public.withdraw_invitation_reminder_consent(bytea)
  OWNER TO wedding_guest_rpc_owner;
ALTER FUNCTION public.submit_invitation_letter(bytea, text, text, text)
  OWNER TO wedding_guest_rpc_owner;
ALTER FUNCTION public.submit_invitation_song(bytea, text, text, text, text, text)
  OWNER TO wedding_guest_rpc_owner;

ALTER FUNCTION public.claim_admin_access(uuid) OWNER TO wedding_admin_rpc_owner;
ALTER FUNCTION public.admin_create_invitation(uuid, text, text, integer)
  OWNER TO wedding_admin_rpc_owner;
ALTER FUNCTION public.admin_update_invitation(uuid, text, uuid, text, integer)
  OWNER TO wedding_admin_rpc_owner;
ALTER FUNCTION public.admin_regenerate_invitation_token(uuid, text, uuid)
  OWNER TO wedding_admin_rpc_owner;
ALTER FUNCTION public.admin_revoke_invitation_token(uuid, text, uuid)
  OWNER TO wedding_admin_rpc_owner;
ALTER FUNCTION public.admin_correct_invitation_rsvp(
  uuid, text, uuid, public.invitation_status, integer, text, text
) OWNER TO wedding_admin_rpc_owner;
ALTER FUNCTION public.admin_archive_invitation(uuid, text, uuid, text)
  OWNER TO wedding_admin_rpc_owner;
ALTER FUNCTION public.admin_list_invitations(
  uuid, text, public.invitation_status, text, integer, integer
) OWNER TO wedding_admin_rpc_owner;
ALTER FUNCTION public.admin_list_letters(uuid, text, uuid)
  OWNER TO wedding_admin_rpc_owner;
ALTER FUNCTION public.admin_list_songs(uuid, text) OWNER TO wedding_admin_rpc_owner;
ALTER FUNCTION public.admin_list_consented_contacts(uuid, text, text)
  OWNER TO wedding_admin_rpc_owner;
ALTER FUNCTION public.admin_list_audit_log(uuid, text, integer)
  OWNER TO wedding_admin_rpc_owner;
ALTER FUNCTION public.admin_set_contact_purge_after(uuid, text, date, text)
  OWNER TO wedding_admin_rpc_owner;
ALTER FUNCTION public.admin_purge_expired_data(uuid, text, text)
  OWNER TO wedding_admin_rpc_owner;

REVOKE CREATE ON SCHEMA public FROM wedding_guest_rpc_owner, wedding_admin_rpc_owner;
REVOKE ALL ON FUNCTION app_private.verified_auth_email(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION app_private.list_confirmed_playlist()
  FROM PUBLIC, anon, authenticated, service_role;

