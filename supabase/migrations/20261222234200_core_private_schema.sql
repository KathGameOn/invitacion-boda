-- Fase 4B, etapa 1: esquema privado, restricciones y datos de autorización inicial.
-- Esta migración solo se aplica en un proyecto local/staging hasta aprobación expresa.

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE SCHEMA IF NOT EXISTS app_private;
ALTER SCHEMA app_private OWNER TO postgres;

REVOKE ALL ON SCHEMA app_private FROM PUBLIC, anon, authenticated, service_role;
REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated, service_role;

CREATE TYPE public.invitation_status AS ENUM ('pending', 'confirmed', 'declined');
CREATE TYPE public.admin_user_status AS ENUM ('pending', 'active', 'revoked');
CREATE TYPE public.contact_consent_status AS ENUM ('granted', 'withdrawn');
CREATE TYPE public.submission_kind AS ENUM ('letter', 'song');
CREATE TYPE public.admin_audit_action AS ENUM (
  'admin.claim',
  'invitation.create',
  'invitation.update',
  'invitation.archive',
  'invitation.token.rotate',
  'invitation.token.revoke',
  'rsvp.correct',
  'letters.read',
  'songs.read',
  'contacts.read',
  'retention.update',
  'retention.purge'
);

CREATE TABLE public.invitations (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  token_hash bytea,
  token_generation integer NOT NULL DEFAULT 1,
  token_revoked_at timestamptz,
  display_name text NOT NULL,
  status public.invitation_status NOT NULL DEFAULT 'pending',
  max_seats integer NOT NULL,
  attending_seats integer,
  rsvp_note text,
  responded_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
  archived_at timestamptz,
  CONSTRAINT invitations_display_name_length
    CHECK (pg_catalog.char_length(pg_catalog.btrim(display_name)) BETWEEN 2 AND 120),
  CONSTRAINT invitations_max_seats_positive
    CHECK (max_seats > 0),
  CONSTRAINT invitations_token_generation_positive
    CHECK (token_generation > 0),
  CONSTRAINT invitations_token_revocation_consistent
    CHECK (
      (token_hash IS NOT NULL AND token_revoked_at IS NULL)
      OR (token_hash IS NULL AND token_revoked_at IS NOT NULL)
    ),
  CONSTRAINT invitations_token_hash_length
    CHECK (token_hash IS NULL OR pg_catalog.octet_length(token_hash) = 32),
  CONSTRAINT invitations_rsvp_note_length
    CHECK (rsvp_note IS NULL OR pg_catalog.char_length(rsvp_note) <= 500),
  CONSTRAINT invitations_response_consistent
    CHECK (
      (status = 'pending' AND attending_seats IS NULL AND responded_at IS NULL)
      OR (
        status = 'confirmed'
        AND attending_seats IS NOT NULL
        AND attending_seats BETWEEN 1 AND max_seats
        AND responded_at IS NOT NULL
      )
      OR (
        status = 'declined'
        AND attending_seats IS NOT NULL
        AND attending_seats = 0
        AND responded_at IS NOT NULL
      )
    )
);

CREATE UNIQUE INDEX invitations_token_hash_unique
  ON public.invitations (token_hash)
  WHERE token_hash IS NOT NULL;
CREATE INDEX invitations_status_created_at_idx
  ON public.invitations (status, created_at DESC)
  WHERE archived_at IS NULL;
CREATE INDEX invitations_display_name_lower_idx
  ON public.invitations (pg_catalog.lower(display_name));

CREATE TABLE public.invitation_contacts (
  invitation_id uuid PRIMARY KEY
    REFERENCES public.invitations(id) ON DELETE CASCADE,
  email text,
  phone text,
  consent_status public.contact_consent_status NOT NULL DEFAULT 'granted',
  consent_at timestamptz NOT NULL,
  consent_version text NOT NULL,
  withdrawn_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
  CONSTRAINT invitation_contacts_has_contact
    CHECK (
      (
        consent_status = 'granted'
        AND (email IS NOT NULL OR phone IS NOT NULL)
        AND withdrawn_at IS NULL
      )
      OR (
        consent_status = 'withdrawn'
        AND email IS NULL
        AND phone IS NULL
        AND withdrawn_at IS NOT NULL
      )
    ),
  CONSTRAINT invitation_contacts_email_length
    CHECK (email IS NULL OR pg_catalog.char_length(email) <= 254),
  CONSTRAINT invitation_contacts_email_valid
    CHECK (
      email IS NULL
      OR (
        email = pg_catalog.lower(pg_catalog.btrim(email))
        AND email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$'
      )
    ),
  CONSTRAINT invitation_contacts_phone_length
    CHECK (phone IS NULL OR pg_catalog.char_length(phone) <= 32),
  CONSTRAINT invitation_contacts_phone_valid
    CHECK (phone IS NULL OR phone ~ '^[+0-9][0-9 ()-]{6,20}$'),
  CONSTRAINT invitation_contacts_consent_version_length
    CHECK (pg_catalog.char_length(consent_version) BETWEEN 1 AND 64)
);

CREATE INDEX invitation_contacts_granted_idx
  ON public.invitation_contacts (consent_at DESC)
  WHERE consent_status = 'granted';

CREATE TABLE public.letters (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  invitation_id uuid NOT NULL
    REFERENCES public.invitations(id) ON DELETE CASCADE,
  author_name text NOT NULL,
  title text,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
  CONSTRAINT letters_author_name_length
    CHECK (pg_catalog.char_length(pg_catalog.btrim(author_name)) BETWEEN 2 AND 80),
  CONSTRAINT letters_title_length
    CHECK (title IS NULL OR pg_catalog.char_length(title) <= 100),
  CONSTRAINT letters_message_length
    CHECK (pg_catalog.char_length(pg_catalog.btrim(message)) BETWEEN 5 AND 1500)
);

CREATE INDEX letters_invitation_created_at_idx
  ON public.letters (invitation_id, created_at DESC);

CREATE TABLE public.songs (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  invitation_id uuid NOT NULL
    REFERENCES public.invitations(id) ON DELETE CASCADE,
  submitted_by text NOT NULL,
  song_title text NOT NULL,
  artist text NOT NULL,
  spotify_url text,
  dedication text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
  CONSTRAINT songs_submitter_length
    CHECK (pg_catalog.char_length(pg_catalog.btrim(submitted_by)) BETWEEN 2 AND 80),
  CONSTRAINT songs_title_length
    CHECK (pg_catalog.char_length(pg_catalog.btrim(song_title)) BETWEEN 1 AND 120),
  CONSTRAINT songs_artist_length
    CHECK (pg_catalog.char_length(pg_catalog.btrim(artist)) BETWEEN 1 AND 120),
  CONSTRAINT songs_spotify_url_valid
    CHECK (
      spotify_url IS NULL
      OR (
        pg_catalog.char_length(spotify_url) <= 2048
        AND spotify_url ~ '^https://(open\.spotify\.com|spotify\.link)(/[^[:space:]]*)?$'
      )
    ),
  CONSTRAINT songs_dedication_length
    CHECK (dedication IS NULL OR pg_catalog.char_length(dedication) <= 300)
);

CREATE INDEX songs_created_at_idx ON public.songs (created_at DESC);
CREATE INDEX songs_invitation_created_at_idx
  ON public.songs (invitation_id, created_at DESC);

CREATE TABLE public.invitation_submission_limits (
  invitation_id uuid NOT NULL
    REFERENCES public.invitations(id) ON DELETE CASCADE,
  kind public.submission_kind NOT NULL,
  last_submitted_at timestamptz,
  PRIMARY KEY (invitation_id, kind)
);

CREATE TABLE public.admin_users (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  auth_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE RESTRICT,
  authorized_email text NOT NULL UNIQUE,
  status public.admin_user_status NOT NULL DEFAULT 'pending',
  authorized_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
  authorized_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  linked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
  CONSTRAINT admin_users_email_normalized
    CHECK (
      authorized_email = pg_catalog.lower(pg_catalog.btrim(authorized_email))
      AND authorized_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    ),
  CONSTRAINT admin_users_active_is_linked
    CHECK (
      (status = 'active' AND auth_user_id IS NOT NULL AND linked_at IS NOT NULL)
      OR status <> 'active'
    )
);

CREATE TABLE public.admin_audit_log (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  actor_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action public.admin_audit_action NOT NULL,
  invitation_id uuid REFERENCES public.invitations(id) ON DELETE SET NULL,
  reason text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
  CONSTRAINT admin_audit_reason_length
    CHECK (reason IS NULL OR pg_catalog.char_length(pg_catalog.btrim(reason)) BETWEEN 8 AND 500),
  CONSTRAINT admin_audit_details_object
    CHECK (pg_catalog.jsonb_typeof(details) = 'object'),
  CONSTRAINT admin_audit_details_size
    CHECK (pg_catalog.char_length(details::text) <= 2000),
  CONSTRAINT admin_audit_no_raw_token
    CHECK (
      COALESCE(reason, '') !~ '[A-Za-z0-9_-]{43}'
      AND details::text !~ '[A-Za-z0-9_-]{43}'
    ),
  CONSTRAINT admin_audit_no_personal_or_secret_data
    CHECK (
      COALESCE(reason, '') !~* '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}'
      AND details::text !~* '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}'
      AND COALESCE(reason, '') !~ '(^|[^0-9])[+]?[0-9]{10,}([^0-9]|$)|(^|[^0-9])[+]?[0-9][0-9 ().-]{10,}[0-9]([^0-9]|$)'
      AND details::text !~ '(^|[^0-9])[+]?[0-9]{10,}([^0-9]|$)|(^|[^0-9])[+]?[0-9][0-9 ().-]{10,}[0-9]([^0-9]|$)'
      AND COALESCE(reason, '') !~* '(password|passwd|secret|api[_ -]?key|authorization)[[:space:]]*[:=]|bearer[[:space:]]+[A-Za-z0-9._~-]+'
      AND details::text !~* '(password|passwd|secret|api[_ -]?key|authorization)[[:space:]]*[:=]|bearer[[:space:]]+[A-Za-z0-9._~-]+'
    )
);

CREATE INDEX admin_audit_created_at_idx
  ON public.admin_audit_log (created_at DESC);
CREATE INDEX admin_audit_invitation_created_at_idx
  ON public.admin_audit_log (invitation_id, created_at DESC)
  WHERE invitation_id IS NOT NULL;

CREATE TABLE public.consent_policy_versions (
  version text PRIMARY KEY,
  consent_text text NOT NULL,
  active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
  CONSTRAINT consent_policy_version_length
    CHECK (pg_catalog.char_length(version) BETWEEN 1 AND 64),
  CONSTRAINT consent_policy_text_length
    CHECK (pg_catalog.char_length(pg_catalog.btrim(consent_text)) BETWEEN 20 AND 1000)
);

CREATE UNIQUE INDEX consent_policy_one_active_idx
  ON public.consent_policy_versions (active)
  WHERE active;

INSERT INTO public.consent_policy_versions (version, consent_text, active)
VALUES (
  'reminders-v1',
  'Autorizo expresamente que mi correo electrónico o teléfono se utilice únicamente para recibir recordatorios relacionados con esta celebración.',
  true
);

CREATE TABLE public.event_retention_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  event_date date NOT NULL,
  post_event_retention_days integer NOT NULL DEFAULT 90,
  contacts_delete_after date,
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
  CONSTRAINT event_retention_days_valid
    CHECK (post_event_retention_days BETWEEN 1 AND 3650),
  CONSTRAINT contacts_delete_after_not_before_event
    CHECK (contacts_delete_after IS NULL OR contacts_delete_after >= event_date)
);

ALTER TYPE public.invitation_status OWNER TO postgres;
ALTER TYPE public.admin_user_status OWNER TO postgres;
ALTER TYPE public.contact_consent_status OWNER TO postgres;
ALTER TYPE public.submission_kind OWNER TO postgres;
ALTER TYPE public.admin_audit_action OWNER TO postgres;
ALTER TABLE public.invitations OWNER TO postgres;
ALTER TABLE public.invitation_contacts OWNER TO postgres;
ALTER TABLE public.letters OWNER TO postgres;
ALTER TABLE public.songs OWNER TO postgres;
ALTER TABLE public.invitation_submission_limits OWNER TO postgres;
ALTER TABLE public.admin_users OWNER TO postgres;
ALTER TABLE public.admin_audit_log OWNER TO postgres;
ALTER TABLE public.consent_policy_versions OWNER TO postgres;
ALTER TABLE public.event_retention_policy OWNER TO postgres;

-- Fecha ya configurada en src/data/eventConfig.ts; revisar si el evento cambia.
INSERT INTO public.event_retention_policy (singleton, event_date, post_event_retention_days)
VALUES (true, DATE '2027-02-04', 90);

CREATE FUNCTION app_private.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := pg_catalog.clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE FUNCTION app_private.verified_auth_email(p_auth_user_id uuid)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT pg_catalog.lower(u.email)
  FROM auth.users AS u
  WHERE u.id = p_auth_user_id
    AND u.email_confirmed_at IS NOT NULL;
$$;

CREATE FUNCTION app_private.list_confirmed_playlist()
RETURNS TABLE (
  song_title text,
  artist text,
  spotify_url text,
  dedication text,
  created_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT s.song_title, s.artist, s.spotify_url, s.dedication, s.created_at
  FROM public.songs AS s
  JOIN public.invitations AS source_invitation
    ON source_invitation.id = s.invitation_id
  WHERE source_invitation.status = 'confirmed'
    AND source_invitation.archived_at IS NULL
    AND source_invitation.token_hash IS NOT NULL
    AND source_invitation.token_revoked_at IS NULL
  ORDER BY s.created_at DESC;
$$;

ALTER FUNCTION app_private.touch_updated_at() OWNER TO postgres;
ALTER FUNCTION app_private.verified_auth_email(uuid) OWNER TO postgres;
ALTER FUNCTION app_private.list_confirmed_playlist() OWNER TO postgres;

REVOKE ALL ON FUNCTION app_private.verified_auth_email(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION app_private.list_confirmed_playlist()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER invitations_touch_updated_at
  BEFORE UPDATE ON public.invitations
  FOR EACH ROW EXECUTE FUNCTION app_private.touch_updated_at();
CREATE TRIGGER invitation_contacts_touch_updated_at
  BEFORE UPDATE ON public.invitation_contacts
  FOR EACH ROW EXECUTE FUNCTION app_private.touch_updated_at();
CREATE TRIGGER admin_users_touch_updated_at
  BEFORE UPDATE ON public.admin_users
  FOR EACH ROW EXECUTE FUNCTION app_private.touch_updated_at();

GRANT USAGE ON SCHEMA public TO service_role;

ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitation_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.letters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.songs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitation_submission_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_policy_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_retention_policy ENABLE ROW LEVEL SECURITY;

-- Defense in depth: RPC-only access. No direct table grants, including service_role.
REVOKE ALL ON TABLE
  public.invitations,
  public.invitation_contacts,
  public.letters,
  public.songs,
  public.invitation_submission_limits,
  public.admin_users,
  public.admin_audit_log,
  public.consent_policy_versions,
  public.event_retention_policy
FROM PUBLIC, anon, authenticated, service_role;

-- Future project tables/functions are closed by default when created by postgres.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION app_private.touch_updated_at() FROM PUBLIC, anon, authenticated, service_role;

-- Allowlist only; these rows do not create Supabase Auth users or credentials.
INSERT INTO public.admin_users (authorized_email, status)
VALUES
  ('andresgvelasquezdev@gmail.com', 'pending'),
  ('kathalina.unad@gmail.com', 'pending');

