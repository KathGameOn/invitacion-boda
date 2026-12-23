-- Fase 4B, etapa 2: operaciones limitadas para el futuro backend.
-- Solo service_role puede ejecutar estas funciones; las Edge Functions 4C
-- deberán autenticar y validar el token antes de invocarlas.

CREATE FUNCTION app_private.assert_authorized_admin(
  p_actor_id uuid,
  p_actor_aal text
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF p_actor_id IS NULL OR p_actor_aal IS DISTINCT FROM 'aal2' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'admin access denied';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.admin_users AS au
    WHERE au.auth_user_id = p_actor_id
      AND au.status = 'active'
      AND au.authorized_email = app_private.verified_auth_email(p_actor_id)
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'admin access denied';
  END IF;
END;
$$;

CREATE FUNCTION app_private.issue_invitation_token()
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_token text;
BEGIN
  v_token := pg_catalog.rtrim(
    pg_catalog.replace(
      pg_catalog.replace(
        pg_catalog.encode(extensions.gen_random_bytes(32), 'base64'),
        '+',
        '-'
      ),
      '/',
      '_'
    ),
    '='
  );

  IF pg_catalog.char_length(v_token) <> 43 THEN
    RAISE EXCEPTION USING ERRCODE = '22000', MESSAGE = 'token generation failed';
  END IF;

  RETURN v_token;
END;
$$;

CREATE FUNCTION app_private.write_admin_audit(
  p_actor_id uuid,
  p_action public.admin_audit_action,
  p_invitation_id uuid,
  p_reason text,
  p_details jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_reason text := NULLIF(pg_catalog.btrim(p_reason), '');
  v_details jsonb := COALESCE(p_details, '{}'::jsonb);
  v_audit_text text;
BEGIN
  v_audit_text := COALESCE(v_reason, '') || ' ' || v_details::text;
  IF (v_reason IS NOT NULL AND pg_catalog.char_length(v_reason) NOT BETWEEN 8 AND 500)
    OR pg_catalog.jsonb_typeof(v_details) <> 'object'
    OR pg_catalog.char_length(v_details::text) > 2000
    OR COALESCE(v_reason, '') ~* '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}'
    OR COALESCE(v_reason, '') ~ '(^|[^0-9])[+]?[0-9]{10,}([^0-9]|$)|(^|[^0-9])[+]?[0-9][0-9 ().-]{10,}[0-9]([^0-9]|$)'
    OR v_details::text ~ '(^|[^0-9])[+]?[0-9]{10,}([^0-9]|$)|(^|[^0-9])[+]?[0-9][0-9 ().-]{10,}[0-9]([^0-9]|$)'
    OR v_audit_text ~ '[A-Za-z0-9_-]{43}'
    OR v_audit_text ~* '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}'
    OR v_audit_text ~* '(password|passwd|secret|api[_ -]?key|authorization)[[:space:]]*[:=]|bearer[[:space:]]+[A-Za-z0-9._~-]+' THEN
    RAISE EXCEPTION USING
      ERRCODE = '22023',
      MESSAGE = 'audit metadata must not contain personal or secret data';
  END IF;

  INSERT INTO public.admin_audit_log (
    actor_user_id,
    action,
    invitation_id,
    reason,
    details
  )
  VALUES (
    p_actor_id,
    p_action,
    p_invitation_id,
    v_reason,
    v_details
  );
END;
$$;

ALTER FUNCTION app_private.assert_authorized_admin(uuid, text) OWNER TO postgres;
ALTER FUNCTION app_private.issue_invitation_token() OWNER TO postgres;
ALTER FUNCTION app_private.write_admin_audit(
  uuid, public.admin_audit_action, uuid, text, jsonb
) OWNER TO postgres;

CREATE FUNCTION public.resolve_invitation(p_token_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation public.invitations%ROWTYPE;
BEGIN
  IF p_token_hash IS NULL OR pg_catalog.octet_length(p_token_hash) <> 32 THEN
    RETURN '{"valid":false}'::jsonb;
  END IF;

  PERFORM pg_catalog.set_config(
    'app.invitation_token_hash',
    pg_catalog.encode(p_token_hash, 'hex'),
    true
  );

  SELECT i.*
  INTO v_invitation
  FROM public.invitations AS i
  WHERE i.token_hash = p_token_hash
    AND i.token_revoked_at IS NULL
    AND i.archived_at IS NULL;

  IF NOT FOUND THEN
    RETURN '{"valid":false}'::jsonb;
  END IF;

  IF v_invitation.status = 'declined' THEN
    RETURN pg_catalog.jsonb_build_object(
      'valid', true,
      'status', v_invitation.status,
      'display_name', v_invitation.display_name
    );
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'valid', true,
    'status', v_invitation.status,
    'display_name', v_invitation.display_name,
    'max_seats', v_invitation.max_seats,
    'attending_seats', v_invitation.attending_seats,
    'responded_at', v_invitation.responded_at
  );
END;
$$;

CREATE FUNCTION public.submit_invitation_rsvp(
  p_token_hash bytea,
  p_status public.invitation_status,
  p_attending_seats integer,
  p_rsvp_note text,
  p_email text,
  p_phone text,
  p_reminder_consent boolean,
  p_consent_version text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation public.invitations%ROWTYPE;
  v_email text;
  v_phone text;
  v_note text;
  v_now timestamptz;
BEGIN
  IF p_token_hash IS NULL OR pg_catalog.octet_length(p_token_hash) <> 32 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'invitation unavailable';
  END IF;

  IF p_status IS NULL
    OR p_status NOT IN ('confirmed'::public.invitation_status, 'declined'::public.invitation_status) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid response';
  END IF;

  v_note := NULLIF(pg_catalog.btrim(p_rsvp_note), '');
  IF v_note IS NOT NULL AND pg_catalog.char_length(v_note) > 500 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid response';
  END IF;

  IF p_reminder_consent THEN
    v_email := NULLIF(pg_catalog.lower(pg_catalog.btrim(p_email)), '');
    v_phone := NULLIF(pg_catalog.btrim(p_phone), '');

    IF v_email IS NULL AND v_phone IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid response';
    END IF;
    IF v_email IS NOT NULL AND (
      pg_catalog.char_length(v_email) > 254
      OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$'
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid response';
    END IF;
    IF v_phone IS NOT NULL AND (
      pg_catalog.char_length(v_phone) > 32
      OR v_phone !~ '^[+0-9][0-9 ()-]{6,20}$'
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid response';
    END IF;
    IF p_consent_version IS NULL OR NOT EXISTS (
      SELECT 1
      FROM public.consent_policy_versions AS cp
      WHERE cp.version = p_consent_version
        AND cp.active
    ) THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid response';
    END IF;
  ELSE
    -- Datos sin consentimiento no se conservan ni se reflejan en la respuesta.
    v_email := NULL;
    v_phone := NULL;
  END IF;

  PERFORM pg_catalog.set_config(
    'app.invitation_token_hash',
    pg_catalog.encode(p_token_hash, 'hex'),
    true
  );

  SELECT i.*
  INTO v_invitation
  FROM public.invitations AS i
  WHERE i.token_hash = p_token_hash
    AND i.token_revoked_at IS NULL
    AND i.archived_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'invitation unavailable';
  END IF;
  IF v_invitation.status <> 'pending' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'response already recorded';
  END IF;
  PERFORM pg_catalog.set_config(
    'app.invitation_id',
    v_invitation.id::text,
    true
  );
  v_now := pg_catalog.clock_timestamp();
  IF p_status = 'confirmed' AND (
    p_attending_seats IS NULL
    OR p_attending_seats < 1
    OR p_attending_seats > v_invitation.max_seats
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid response';
  END IF;

  UPDATE public.invitations
  SET status = p_status,
      attending_seats = CASE WHEN p_status = 'confirmed' THEN p_attending_seats ELSE 0 END,
      rsvp_note = v_note,
      responded_at = v_now
  WHERE id = v_invitation.id
  RETURNING * INTO v_invitation;

  IF p_reminder_consent AND p_status = 'confirmed' THEN
    INSERT INTO public.invitation_contacts (
      invitation_id,
      email,
      phone,
      consent_status,
      consent_at,
      consent_version
    )
    VALUES (
      v_invitation.id,
      v_email,
      v_phone,
      'granted',
      v_now,
      p_consent_version
    );
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'valid', true,
    'status', v_invitation.status,
    'display_name', v_invitation.display_name,
    'max_seats', v_invitation.max_seats,
    'attending_seats', v_invitation.attending_seats,
    'responded_at', v_invitation.responded_at
  );
END;
$$;

CREATE FUNCTION public.get_confirmed_playlist(p_token_hash bytea)
RETURNS TABLE (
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
DECLARE
  v_invitation_id uuid;
BEGIN
  IF p_token_hash IS NULL OR pg_catalog.octet_length(p_token_hash) <> 32 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'invitation unavailable';
  END IF;

  PERFORM pg_catalog.set_config(
    'app.invitation_token_hash',
    pg_catalog.encode(p_token_hash, 'hex'),
    true
  );

  SELECT i.id
  INTO v_invitation_id
  FROM public.invitations AS i
  WHERE i.token_hash = p_token_hash
    AND i.token_revoked_at IS NULL
    AND i.archived_at IS NULL
    AND i.status = 'confirmed';

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'invitation unavailable';
  END IF;
  PERFORM pg_catalog.set_config('app.invitation_id', v_invitation_id::text, true);

  RETURN QUERY
  SELECT p.song_title, p.artist, p.spotify_url, p.dedication, p.created_at
  FROM app_private.list_confirmed_playlist() AS p;
END;
$$;

CREATE FUNCTION public.withdraw_invitation_reminder_consent(p_token_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation_id uuid;
BEGIN
  IF p_token_hash IS NULL OR pg_catalog.octet_length(p_token_hash) <> 32 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'invitation unavailable';
  END IF;

  PERFORM pg_catalog.set_config(
    'app.invitation_token_hash',
    pg_catalog.encode(p_token_hash, 'hex'),
    true
  );

  SELECT i.id
  INTO v_invitation_id
  FROM public.invitations AS i
  WHERE i.token_hash = p_token_hash
    AND i.token_revoked_at IS NULL
    AND i.archived_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'invitation unavailable';
  END IF;
  PERFORM pg_catalog.set_config('app.invitation_id', v_invitation_id::text, true);

  UPDATE public.invitation_contacts
  SET email = NULL,
      phone = NULL,
      consent_status = 'withdrawn',
      withdrawn_at = pg_catalog.clock_timestamp()
  WHERE invitation_id = v_invitation_id
    AND consent_status = 'granted';

  RETURN '{"withdrawn":true}'::jsonb;
END;
$$;

CREATE FUNCTION public.submit_invitation_letter(
  p_token_hash bytea,
  p_author_name text,
  p_title text,
  p_message text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation public.invitations%ROWTYPE;
  v_author text := pg_catalog.btrim(p_author_name);
  v_title text := NULLIF(pg_catalog.btrim(p_title), '');
  v_message text := pg_catalog.btrim(p_message);
  v_now timestamptz;
  v_last_submitted_at timestamptz;
BEGIN
  IF p_token_hash IS NULL OR pg_catalog.octet_length(p_token_hash) <> 32 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'invitation unavailable';
  END IF;
  IF v_author IS NULL OR pg_catalog.char_length(v_author) NOT BETWEEN 2 AND 80
    OR (v_title IS NOT NULL AND pg_catalog.char_length(v_title) > 100)
    OR v_message IS NULL OR pg_catalog.char_length(v_message) NOT BETWEEN 5 AND 1500 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid letter';
  END IF;

  PERFORM pg_catalog.set_config(
    'app.invitation_token_hash',
    pg_catalog.encode(p_token_hash, 'hex'),
    true
  );

  SELECT i.*
  INTO v_invitation
  FROM public.invitations AS i
  WHERE i.token_hash = p_token_hash
    AND i.token_revoked_at IS NULL
    AND i.archived_at IS NULL
  FOR UPDATE;
  IF NOT FOUND OR v_invitation.status <> 'confirmed' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'invitation unavailable';
  END IF;
  PERFORM pg_catalog.set_config('app.invitation_id', v_invitation.id::text, true);
  v_now := pg_catalog.clock_timestamp();

  INSERT INTO public.invitation_submission_limits (invitation_id, kind)
  VALUES (v_invitation.id, 'letter')
  ON CONFLICT (invitation_id, kind) DO NOTHING;

  SELECT lim.last_submitted_at
  INTO v_last_submitted_at
  FROM public.invitation_submission_limits AS lim
  WHERE lim.invitation_id = v_invitation.id AND lim.kind = 'letter'
  FOR UPDATE;

  IF v_last_submitted_at IS NOT NULL
    AND v_now < v_last_submitted_at + INTERVAL '30 seconds' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'submission cooldown active';
  END IF;

  INSERT INTO public.letters (invitation_id, author_name, title, message)
  VALUES (v_invitation.id, v_author, v_title, v_message);

  UPDATE public.invitation_submission_limits
  SET last_submitted_at = v_now
  WHERE invitation_id = v_invitation.id AND kind = 'letter';

  -- Cartas y remitentes nunca se devuelven al invitado.
  RETURN pg_catalog.jsonb_build_object('submitted', true, 'created_at', v_now);
END;
$$;

CREATE FUNCTION public.submit_invitation_song(
  p_token_hash bytea,
  p_submitted_by text,
  p_song_title text,
  p_artist text,
  p_spotify_url text,
  p_dedication text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation public.invitations%ROWTYPE;
  v_submitted_by text := pg_catalog.btrim(p_submitted_by);
  v_song_title text := pg_catalog.btrim(p_song_title);
  v_artist text := pg_catalog.btrim(p_artist);
  v_spotify_url text := NULLIF(pg_catalog.btrim(p_spotify_url), '');
  v_dedication text := NULLIF(pg_catalog.btrim(p_dedication), '');
  v_now timestamptz;
  v_last_submitted_at timestamptz;
BEGIN
  IF p_token_hash IS NULL OR pg_catalog.octet_length(p_token_hash) <> 32 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'invitation unavailable';
  END IF;
  IF v_submitted_by IS NULL OR pg_catalog.char_length(v_submitted_by) NOT BETWEEN 2 AND 80
    OR v_song_title IS NULL OR pg_catalog.char_length(v_song_title) NOT BETWEEN 1 AND 120
    OR v_artist IS NULL OR pg_catalog.char_length(v_artist) NOT BETWEEN 1 AND 120
    OR (v_dedication IS NOT NULL AND pg_catalog.char_length(v_dedication) > 300) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid song';
  END IF;
  IF v_spotify_url IS NOT NULL AND (
    pg_catalog.char_length(v_spotify_url) > 2048
    OR v_spotify_url !~ '^https://(open\.spotify\.com|spotify\.link)(/[^[:space:]]*)?$'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid song';
  END IF;

  PERFORM pg_catalog.set_config(
    'app.invitation_token_hash',
    pg_catalog.encode(p_token_hash, 'hex'),
    true
  );

  SELECT i.*
  INTO v_invitation
  FROM public.invitations AS i
  WHERE i.token_hash = p_token_hash
    AND i.token_revoked_at IS NULL
    AND i.archived_at IS NULL
  FOR UPDATE;
  IF NOT FOUND OR v_invitation.status <> 'confirmed' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'invitation unavailable';
  END IF;
  PERFORM pg_catalog.set_config('app.invitation_id', v_invitation.id::text, true);
  v_now := pg_catalog.clock_timestamp();

  INSERT INTO public.invitation_submission_limits (invitation_id, kind)
  VALUES (v_invitation.id, 'song')
  ON CONFLICT (invitation_id, kind) DO NOTHING;

  SELECT lim.last_submitted_at
  INTO v_last_submitted_at
  FROM public.invitation_submission_limits AS lim
  WHERE lim.invitation_id = v_invitation.id AND lim.kind = 'song'
  FOR UPDATE;

  IF v_last_submitted_at IS NOT NULL
    AND v_now < v_last_submitted_at + INTERVAL '30 seconds' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'submission cooldown active';
  END IF;

  INSERT INTO public.songs (
    invitation_id,
    submitted_by,
    song_title,
    artist,
    spotify_url,
    dedication
  )
  VALUES (
    v_invitation.id,
    v_submitted_by,
    v_song_title,
    v_artist,
    v_spotify_url,
    v_dedication
  );

  UPDATE public.invitation_submission_limits
  SET last_submitted_at = v_now
  WHERE invitation_id = v_invitation.id AND kind = 'song';

  -- El justificante no expone el nombre del remitente.
  RETURN pg_catalog.jsonb_build_object('submitted', true, 'created_at', v_now);
END;
$$;

REVOKE ALL ON FUNCTION app_private.assert_authorized_admin(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION app_private.issue_invitation_token()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION app_private.write_admin_audit(
  uuid, public.admin_audit_action, uuid, text, jsonb
) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.resolve_invitation(bytea)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.submit_invitation_rsvp(
  bytea, public.invitation_status, integer, text, text, text, boolean, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_confirmed_playlist(bytea)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.withdraw_invitation_reminder_consent(bytea)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.submit_invitation_letter(bytea, text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.submit_invitation_song(bytea, text, text, text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;

