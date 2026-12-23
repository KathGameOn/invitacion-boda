-- Fase 4B, etapa 3: allowlist, gestión administrativa auditada y retención manual.
-- Las llamadas de servicio solo se harán desde Edge Functions tras verificar Auth.

CREATE FUNCTION public.claim_admin_access(p_auth_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text;
  v_updated_id uuid;
BEGIN
  IF p_auth_user_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'admin access denied';
  END IF;

  v_email := app_private.verified_auth_email(p_auth_user_id);

  IF v_email IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'admin access denied';
  END IF;

  UPDATE public.admin_users AS au
  SET auth_user_id = p_auth_user_id,
      status = 'active',
      linked_at = pg_catalog.clock_timestamp()
  WHERE au.authorized_email = v_email
    AND au.status = 'pending'
    AND au.auth_user_id IS NULL
  RETURNING au.id INTO v_updated_id;

  IF v_updated_id IS NULL AND NOT EXISTS (
    SELECT 1
    FROM public.admin_users AS au
    WHERE au.authorized_email = v_email
      AND au.auth_user_id = p_auth_user_id
      AND au.status = 'active'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'admin access denied';
  END IF;

  IF v_updated_id IS NOT NULL THEN
    PERFORM app_private.write_admin_audit(
      p_auth_user_id,
      'admin.claim',
      NULL,
      NULL,
      '{"status":"active"}'::jsonb
    );
  END IF;

  RETURN '{"authorized":true}'::jsonb;
END;
$$;

CREATE FUNCTION public.admin_create_invitation(
  p_actor_id uuid,
  p_actor_aal text,
  p_display_name text,
  p_max_seats integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_name text := pg_catalog.btrim(p_display_name);
  v_token text;
  v_token_hash bytea;
  v_invitation public.invitations%ROWTYPE;
BEGIN
  PERFORM app_private.assert_authorized_admin(p_actor_id, p_actor_aal);
  IF v_name IS NULL OR pg_catalog.char_length(v_name) NOT BETWEEN 2 AND 120
    OR p_max_seats IS NULL OR p_max_seats < 1 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid invitation';
  END IF;

  v_token := app_private.issue_invitation_token();
  v_token_hash := extensions.digest(
    pg_catalog.convert_to(v_token, 'UTF8'),
    'sha256'
  );

  INSERT INTO public.invitations (
    token_hash,
    display_name,
    max_seats,
    created_by,
    updated_by
  )
  VALUES (
    v_token_hash,
    v_name,
    p_max_seats,
    p_actor_id,
    p_actor_id
  )
  RETURNING * INTO v_invitation;

  PERFORM app_private.write_admin_audit(
    p_actor_id,
    'invitation.create',
    v_invitation.id,
    NULL,
    pg_catalog.jsonb_build_object('max_seats', p_max_seats)
  );

  -- El token original se entrega una sola vez y nunca se registra en auditoría.
  RETURN pg_catalog.jsonb_build_object(
    'invitation_id', v_invitation.id,
    'token', v_token,
    'display_name', v_invitation.display_name,
    'max_seats', v_invitation.max_seats
  );
END;
$$;

CREATE FUNCTION public.admin_update_invitation(
  p_actor_id uuid,
  p_actor_aal text,
  p_invitation_id uuid,
  p_display_name text,
  p_max_seats integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_name text := pg_catalog.btrim(p_display_name);
  v_invitation public.invitations%ROWTYPE;
BEGIN
  PERFORM app_private.assert_authorized_admin(p_actor_id, p_actor_aal);
  IF p_invitation_id IS NULL OR v_name IS NULL
    OR pg_catalog.char_length(v_name) NOT BETWEEN 2 AND 120
    OR p_max_seats IS NULL OR p_max_seats < 1 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid invitation';
  END IF;

  SELECT i.*
  INTO v_invitation
  FROM public.invitations AS i
  WHERE i.id = p_invitation_id
  FOR UPDATE;
  IF NOT FOUND OR v_invitation.archived_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'invitation unavailable';
  END IF;
  IF v_invitation.status = 'confirmed'
    AND p_max_seats < v_invitation.attending_seats THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'cupos below confirmed attendance';
  END IF;

  UPDATE public.invitations
  SET display_name = v_name,
      max_seats = p_max_seats,
      updated_by = p_actor_id
  WHERE id = p_invitation_id;

  PERFORM app_private.write_admin_audit(
    p_actor_id,
    'invitation.update',
    p_invitation_id,
    NULL,
    pg_catalog.jsonb_build_object(
      'fields', pg_catalog.jsonb_build_array('display_name', 'max_seats'),
      'max_seats', p_max_seats
    )
  );

  RETURN pg_catalog.jsonb_build_object('updated', true);
END;
$$;

CREATE FUNCTION public.admin_regenerate_invitation_token(
  p_actor_id uuid,
  p_actor_aal text,
  p_invitation_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_token text;
  v_token_hash bytea;
  v_generation integer;
BEGIN
  PERFORM app_private.assert_authorized_admin(p_actor_id, p_actor_aal);
  IF p_invitation_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid invitation';
  END IF;

  PERFORM 1
  FROM public.invitations AS i
  WHERE i.id = p_invitation_id
    AND i.archived_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'invitation unavailable';
  END IF;

  v_token := app_private.issue_invitation_token();
  v_token_hash := extensions.digest(pg_catalog.convert_to(v_token, 'UTF8'), 'sha256');

  UPDATE public.invitations
  SET token_hash = v_token_hash,
      token_generation = token_generation + 1,
      token_revoked_at = NULL,
      updated_by = p_actor_id
  WHERE id = p_invitation_id
  RETURNING token_generation INTO v_generation;

  PERFORM app_private.write_admin_audit(
    p_actor_id,
    'invitation.token.rotate',
    p_invitation_id,
    NULL,
    pg_catalog.jsonb_build_object('token_generation', v_generation)
  );

  RETURN pg_catalog.jsonb_build_object('token', v_token, 'token_generation', v_generation);
END;
$$;

CREATE FUNCTION public.admin_revoke_invitation_token(
  p_actor_id uuid,
  p_actor_aal text,
  p_invitation_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM app_private.assert_authorized_admin(p_actor_id, p_actor_aal);
  UPDATE public.invitations
  SET token_hash = NULL,
      token_revoked_at = pg_catalog.clock_timestamp(),
      updated_by = p_actor_id
  WHERE id = p_invitation_id
    AND archived_at IS NULL
    AND token_hash IS NOT NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'invitation unavailable';
  END IF;

  PERFORM app_private.write_admin_audit(
    p_actor_id,
    'invitation.token.revoke',
    p_invitation_id,
    NULL,
    '{}'::jsonb
  );
  RETURN '{"revoked":true}'::jsonb;
END;
$$;

CREATE FUNCTION public.admin_correct_invitation_rsvp(
  p_actor_id uuid,
  p_actor_aal text,
  p_invitation_id uuid,
  p_status public.invitation_status,
  p_attending_seats integer,
  p_rsvp_note text,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation public.invitations%ROWTYPE;
  v_note text := NULLIF(pg_catalog.btrim(p_rsvp_note), '');
  v_reason text := pg_catalog.btrim(p_reason);
BEGIN
  PERFORM app_private.assert_authorized_admin(p_actor_id, p_actor_aal);
  IF p_invitation_id IS NULL
    OR p_status IS NULL
    OR p_status NOT IN ('confirmed'::public.invitation_status, 'declined'::public.invitation_status)
    OR v_reason IS NULL OR pg_catalog.char_length(v_reason) NOT BETWEEN 8 AND 500
    OR (v_note IS NOT NULL AND pg_catalog.char_length(v_note) > 500) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid correction';
  END IF;

  SELECT i.*
  INTO v_invitation
  FROM public.invitations AS i
  WHERE i.id = p_invitation_id
    AND i.archived_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'invitation unavailable';
  END IF;
  IF p_status = 'confirmed' AND (
    p_attending_seats IS NULL
    OR p_attending_seats < 1
    OR p_attending_seats > v_invitation.max_seats
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid correction';
  END IF;

  UPDATE public.invitations
  SET status = p_status,
      attending_seats = CASE WHEN p_status = 'confirmed' THEN p_attending_seats ELSE 0 END,
      rsvp_note = v_note,
      responded_at = pg_catalog.clock_timestamp(),
      updated_by = p_actor_id
  WHERE id = p_invitation_id;

  IF p_status = 'declined' THEN
    DELETE FROM public.invitation_contacts
    WHERE invitation_id = p_invitation_id;
  END IF;

  PERFORM app_private.write_admin_audit(
    p_actor_id,
    'rsvp.correct',
    p_invitation_id,
    v_reason,
    pg_catalog.jsonb_build_object(
      'old_status', v_invitation.status,
      'new_status', p_status,
      'old_attending_seats', v_invitation.attending_seats,
      'new_attending_seats', CASE WHEN p_status = 'confirmed' THEN p_attending_seats ELSE 0 END
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'corrected', true,
    'status', p_status,
    'attending_seats', CASE WHEN p_status = 'confirmed' THEN p_attending_seats ELSE 0 END
  );
END;
$$;

CREATE FUNCTION public.admin_archive_invitation(
  p_actor_id uuid,
  p_actor_aal text,
  p_invitation_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reason text := pg_catalog.btrim(p_reason);
BEGIN
  PERFORM app_private.assert_authorized_admin(p_actor_id, p_actor_aal);
  IF v_reason IS NULL OR pg_catalog.char_length(v_reason) NOT BETWEEN 8 AND 500 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid archive reason';
  END IF;

  UPDATE public.invitations
  SET archived_at = pg_catalog.clock_timestamp(),
      token_hash = NULL,
      token_revoked_at = pg_catalog.clock_timestamp(),
      updated_by = p_actor_id
  WHERE id = p_invitation_id
    AND archived_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'invitation unavailable';
  END IF;

  DELETE FROM public.invitation_contacts
  WHERE invitation_id = p_invitation_id;

  PERFORM app_private.write_admin_audit(
    p_actor_id,
    'invitation.archive',
    p_invitation_id,
    v_reason,
    '{}'::jsonb
  );
  RETURN '{"archived":true}'::jsonb;
END;
$$;

CREATE FUNCTION public.admin_list_invitations(
  p_actor_id uuid,
  p_actor_aal text,
  p_status public.invitation_status,
  p_search text,
  p_limit integer,
  p_offset integer
)
RETURNS TABLE (
  invitation_id uuid,
  display_name text,
  status public.invitation_status,
  max_seats integer,
  attending_seats integer,
  responded_at timestamptz,
  token_active boolean,
  token_generation integer,
  archived_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM app_private.assert_authorized_admin(p_actor_id, p_actor_aal);
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
    OR p_offset IS NULL OR p_offset < 0 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid pagination';
  END IF;

  RETURN QUERY
  SELECT i.id, i.display_name, i.status, i.max_seats, i.attending_seats,
         i.responded_at, i.token_hash IS NOT NULL, i.token_generation, i.archived_at
  FROM public.invitations AS i
  WHERE (p_status IS NULL OR i.status = p_status)
    AND (
      p_search IS NULL
      OR i.display_name ILIKE '%' || pg_catalog.replace(
        pg_catalog.replace(p_search, '%', '\%'),
        '_',
        '\_'
      ) || '%'
    )
  ORDER BY i.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$$;

CREATE FUNCTION public.admin_list_letters(
  p_actor_id uuid,
  p_actor_aal text,
  p_invitation_id uuid
)
RETURNS TABLE (
  letter_id uuid,
  invitation_id uuid,
  author_name text,
  title text,
  message text,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM app_private.assert_authorized_admin(p_actor_id, p_actor_aal);
  PERFORM app_private.write_admin_audit(
    p_actor_id,
    'letters.read',
    p_invitation_id,
    NULL,
    '{}'::jsonb
  );

  RETURN QUERY
  SELECT l.id, l.invitation_id, l.author_name, l.title, l.message, l.created_at
  FROM public.letters AS l
  WHERE p_invitation_id IS NULL OR l.invitation_id = p_invitation_id
  ORDER BY l.created_at DESC;
END;
$$;

CREATE FUNCTION public.admin_list_songs(
  p_actor_id uuid,
  p_actor_aal text
)
RETURNS TABLE (
  song_id uuid,
  invitation_id uuid,
  submitted_by text,
  song_title text,
  artist text,
  spotify_url text,
  dedication text,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM app_private.assert_authorized_admin(p_actor_id, p_actor_aal);
  PERFORM app_private.write_admin_audit(
    p_actor_id,
    'songs.read',
    NULL,
    NULL,
    '{}'::jsonb
  );

  RETURN QUERY
  SELECT s.id, s.invitation_id, s.submitted_by, s.song_title, s.artist,
         s.spotify_url, s.dedication, s.created_at
  FROM public.songs AS s
  ORDER BY s.created_at DESC;
END;
$$;

CREATE FUNCTION public.admin_list_consented_contacts(
  p_actor_id uuid,
  p_actor_aal text,
  p_reason text
)
RETURNS TABLE (
  invitation_id uuid,
  display_name text,
  email text,
  phone text,
  consent_at timestamptz,
  consent_version text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reason text := pg_catalog.btrim(p_reason);
BEGIN
  PERFORM app_private.assert_authorized_admin(p_actor_id, p_actor_aal);
  IF v_reason IS NULL OR pg_catalog.char_length(v_reason) NOT BETWEEN 8 AND 500 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'reason required';
  END IF;

  PERFORM app_private.write_admin_audit(
    p_actor_id,
    'contacts.read',
    NULL,
    v_reason,
    '{"scope":"confirmed_with_active_consent"}'::jsonb
  );

  RETURN QUERY
  SELECT i.id, i.display_name, c.email, c.phone, c.consent_at, c.consent_version
  FROM public.invitation_contacts AS c
  JOIN public.invitations AS i ON i.id = c.invitation_id
  WHERE c.consent_status = 'granted'
    AND i.status = 'confirmed'
    AND i.archived_at IS NULL
  ORDER BY i.display_name;
END;
$$;

CREATE FUNCTION public.admin_list_audit_log(
  p_actor_id uuid,
  p_actor_aal text,
  p_limit integer
)
RETURNS TABLE (
  audit_id uuid,
  actor_user_id uuid,
  action public.admin_audit_action,
  invitation_id uuid,
  reason text,
  details jsonb,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM app_private.assert_authorized_admin(p_actor_id, p_actor_aal);
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid pagination';
  END IF;

  RETURN QUERY
  SELECT a.id, a.actor_user_id, a.action, a.invitation_id, a.reason, a.details, a.created_at
  FROM public.admin_audit_log AS a
  ORDER BY a.created_at DESC
  LIMIT p_limit;
END;
$$;

CREATE FUNCTION public.admin_set_contact_purge_after(
  p_actor_id uuid,
  p_actor_aal text,
  p_delete_after date,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reason text := pg_catalog.btrim(p_reason);
  v_event_date date;
BEGIN
  PERFORM app_private.assert_authorized_admin(p_actor_id, p_actor_aal);
  IF v_reason IS NULL OR pg_catalog.char_length(v_reason) NOT BETWEEN 8 AND 500 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'reason required';
  END IF;

  SELECT event_date INTO v_event_date
  FROM public.event_retention_policy
  WHERE singleton;

  IF p_delete_after IS NOT NULL AND p_delete_after <= v_event_date THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'contact purge must be after event';
  END IF;

  UPDATE public.event_retention_policy
  SET contacts_delete_after = p_delete_after,
      updated_at = pg_catalog.clock_timestamp()
  WHERE singleton;

  PERFORM app_private.write_admin_audit(
    p_actor_id,
    'retention.update',
    NULL,
    v_reason,
    pg_catalog.jsonb_build_object('contacts_delete_after', p_delete_after)
  );
  RETURN pg_catalog.jsonb_build_object('contacts_delete_after', p_delete_after);
END;
$$;

CREATE FUNCTION public.admin_purge_expired_data(
  p_actor_id uuid,
  p_actor_aal text,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reason text := pg_catalog.btrim(p_reason);
  v_policy public.event_retention_policy%ROWTYPE;
  v_contacts_deleted integer := 0;
  v_letters_deleted integer := 0;
  v_songs_deleted integer := 0;
  v_notes_cleared integer := 0;
  v_now timestamptz := pg_catalog.clock_timestamp();
BEGIN
  PERFORM app_private.assert_authorized_admin(p_actor_id, p_actor_aal);
  IF v_reason IS NULL OR pg_catalog.char_length(v_reason) NOT BETWEEN 8 AND 500 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'reason required';
  END IF;

  SELECT p.*
  INTO v_policy
  FROM public.event_retention_policy AS p
  WHERE p.singleton
  FOR UPDATE;

  IF v_policy.event_date + v_policy.post_event_retention_days > v_now::date
    AND (
      v_policy.contacts_delete_after IS NULL
      OR v_policy.contacts_delete_after > v_now::date
    ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'retention deadlines have not elapsed';
  END IF;

  IF v_policy.contacts_delete_after IS NOT NULL
    AND v_policy.contacts_delete_after <= v_now::date THEN
    DELETE FROM public.invitation_contacts AS c
    WHERE c.invitation_id IN (
      SELECT i.id FROM public.invitations AS i
      WHERE i.archived_at IS NOT NULL
         OR i.status IN ('confirmed', 'declined')
    );
    GET DIAGNOSTICS v_contacts_deleted = ROW_COUNT;
  END IF;

  IF v_policy.event_date + v_policy.post_event_retention_days <= v_now::date THEN
    UPDATE public.invitations
    SET rsvp_note = NULL
    WHERE rsvp_note IS NOT NULL;
    GET DIAGNOSTICS v_notes_cleared = ROW_COUNT;

    DELETE FROM public.letters;
    GET DIAGNOSTICS v_letters_deleted = ROW_COUNT;

    DELETE FROM public.songs;
    GET DIAGNOSTICS v_songs_deleted = ROW_COUNT;
  END IF;

  PERFORM app_private.write_admin_audit(
    p_actor_id,
    'retention.purge',
    NULL,
    v_reason,
    pg_catalog.jsonb_build_object(
      'contacts_deleted', v_contacts_deleted,
      'rsvp_notes_cleared', v_notes_cleared,
      'letters_deleted', v_letters_deleted,
      'songs_deleted', v_songs_deleted
    )
  );

  RETURN pg_catalog.jsonb_build_object(
    'contacts_deleted', v_contacts_deleted,
    'rsvp_notes_cleared', v_notes_cleared,
    'letters_deleted', v_letters_deleted,
    'songs_deleted', v_songs_deleted
  );
END;
$$;

-- Every PostgREST-exposed function is closed by default and selectively granted.
REVOKE ALL ON FUNCTION public.claim_admin_access(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_create_invitation(uuid, text, text, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_update_invitation(uuid, text, uuid, text, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_regenerate_invitation_token(uuid, text, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_revoke_invitation_token(uuid, text, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_correct_invitation_rsvp(
  uuid, text, uuid, public.invitation_status, integer, text, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_archive_invitation(uuid, text, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_list_invitations(
  uuid, text, public.invitation_status, text, integer, integer
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_list_letters(uuid, text, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_list_songs(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_list_consented_contacts(uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_list_audit_log(uuid, text, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_set_contact_purge_after(uuid, text, date, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_purge_expired_data(uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;

