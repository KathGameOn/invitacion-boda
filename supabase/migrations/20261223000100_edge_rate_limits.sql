-- Fase 4C: límites globales por IP y token, persistidos fuera de los isolates.
-- Solo los hashes HMAC generados por Edge Functions se guardan aquí.

CREATE TABLE public.edge_rate_limit_buckets (
  scope text NOT NULL CHECK (scope IN ('ip', 'token')),
  key_hash bytea NOT NULL CHECK (pg_catalog.octet_length(key_hash) = 32),
  window_started_at timestamptz NOT NULL,
  -- The extra slot lets the RPC raise its explicit over-limit error; that
  -- exception rolls the increment back, leaving the persisted count at limit.
  request_count integer NOT NULL CHECK (
    (scope = 'ip' AND request_count BETWEEN 1 AND 61)
    OR (scope = 'token' AND request_count BETWEEN 1 AND 31)
  ),
  CONSTRAINT edge_rate_limit_bucket_pk PRIMARY KEY (scope, key_hash)
);

CREATE INDEX edge_rate_limit_window_idx
  ON public.edge_rate_limit_buckets (window_started_at);

ALTER TABLE public.edge_rate_limit_buckets OWNER TO postgres;
ALTER TABLE public.edge_rate_limit_buckets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.edge_rate_limit_buckets
  FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.edge_rate_limit_buckets TO wedding_guest_rpc_owner;

CREATE POLICY guest_edge_rate_limits
  ON public.edge_rate_limit_buckets
  FOR ALL TO wedding_guest_rpc_owner
  USING (true)
  WITH CHECK (true);

GRANT CREATE ON SCHEMA public TO wedding_guest_rpc_owner;

CREATE FUNCTION public.consume_guest_rate_limit(
  p_ip_key_hash bytea,
  p_token_key_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_window_started_at timestamptz;
  v_request_count integer;
BEGIN
  IF (p_ip_key_hash IS NULL AND p_token_key_hash IS NULL)
    OR (p_ip_key_hash IS NOT NULL
      AND pg_catalog.octet_length(p_ip_key_hash) <> 32)
    OR (p_token_key_hash IS NOT NULL
      AND pg_catalog.octet_length(p_token_key_hash) <> 32) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid rate limit key';
  END IF;

  v_window_started_at := pg_catalog.date_trunc('minute', v_now);

  IF p_ip_key_hash IS NOT NULL THEN
    INSERT INTO public.edge_rate_limit_buckets (
      scope,
      key_hash,
      window_started_at,
      request_count
    )
    VALUES ('ip', p_ip_key_hash, v_window_started_at, 1)
    ON CONFLICT (scope, key_hash) DO UPDATE
    SET window_started_at = CASE
          WHEN public.edge_rate_limit_buckets.window_started_at < EXCLUDED.window_started_at
            THEN EXCLUDED.window_started_at
          ELSE public.edge_rate_limit_buckets.window_started_at
        END,
        request_count = CASE
          WHEN public.edge_rate_limit_buckets.window_started_at < EXCLUDED.window_started_at
            THEN 1
          ELSE public.edge_rate_limit_buckets.request_count + 1
        END
    RETURNING request_count INTO v_request_count;

    IF v_request_count > 60 THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'rate limit exceeded';
    END IF;
  END IF;

  IF p_token_key_hash IS NOT NULL THEN
    INSERT INTO public.edge_rate_limit_buckets (
      scope,
      key_hash,
      window_started_at,
      request_count
    )
    VALUES ('token', p_token_key_hash, v_window_started_at, 1)
    ON CONFLICT (scope, key_hash) DO UPDATE
    SET window_started_at = CASE
          WHEN public.edge_rate_limit_buckets.window_started_at < EXCLUDED.window_started_at
            THEN EXCLUDED.window_started_at
          ELSE public.edge_rate_limit_buckets.window_started_at
        END,
        request_count = CASE
          WHEN public.edge_rate_limit_buckets.window_started_at < EXCLUDED.window_started_at
            THEN 1
          ELSE public.edge_rate_limit_buckets.request_count + 1
        END
    RETURNING request_count INTO v_request_count;

    IF v_request_count > 30 THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'rate limit exceeded';
    END IF;
  END IF;

  WITH expired AS (
    SELECT b.ctid
    FROM public.edge_rate_limit_buckets AS b
    WHERE b.window_started_at < v_now - INTERVAL '5 minutes'
    ORDER BY b.window_started_at
    LIMIT 250
    FOR UPDATE SKIP LOCKED
  )
  DELETE FROM public.edge_rate_limit_buckets AS b
  USING expired AS e
  WHERE b.ctid = e.ctid;

  RETURN pg_catalog.jsonb_build_object('allowed', true);
END;
$$;

ALTER FUNCTION public.consume_guest_rate_limit(bytea, bytea)
  OWNER TO wedding_guest_rpc_owner;
REVOKE CREATE ON SCHEMA public FROM wedding_guest_rpc_owner;
REVOKE ALL ON FUNCTION public.consume_guest_rate_limit(bytea, bytea)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.consume_guest_rate_limit(bytea, bytea)
  TO service_role;
