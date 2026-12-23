import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { HttpError } from './validation.ts';

const AUTHORIZED_ADMIN_EMAILS = new Set([
  'andresgvelasquezdev@gmail.com',
  'kathalina.unad@gmail.com',
]);

export interface VerifiedAdmin {
  id: string;
  email: string;
  aal: 'aal2';
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) {
    throw new HttpError(503, 'server_not_configured', 'El servicio no está configurado.');
  }
  return value;
}

export function createServiceClient(): SupabaseClient {
  return createClient(
    requiredEnv('SUPABASE_URL'),
    requiredEnv('SUPABASE_SERVICE_ROLE_KEY'),
    {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    },
  );
}

function createAuthClient(): SupabaseClient {
  return createClient(
    requiredEnv('SUPABASE_URL'),
    requiredEnv('SUPABASE_ANON_KEY'),
    {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    },
  );
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function includesTotpMethod(value: unknown): boolean {
  return Array.isArray(value) && value.some((entry) => {
    const method = typeof entry === 'string'
      ? entry
      : typeof entry === 'object' && entry !== null && !Array.isArray(entry)
        ? (entry as Record<string, unknown>).method
        : null;
    return method === 'totp' || method === 'mfa/totp';
  });
}

export async function requireVerifiedAdmin(request: Request): Promise<{
  admin: VerifiedAdmin;
  service: SupabaseClient;
}> {
  const authorization = request.headers.get('authorization') ?? '';
  const match = /^Bearer ([A-Za-z0-9._~-]{20,8192})$/i.exec(authorization);
  if (!match) {
    throw new HttpError(401, 'authentication_required', 'Se requiere una sesión administrativa válida.');
  }

  const accessToken = match[1];
  const auth = createAuthClient();
  const [{ data: claimsData, error: claimsError }, { data: userData, error: userError }] =
    await Promise.all([
      auth.auth.getClaims(accessToken),
      auth.auth.getUser(accessToken),
    ]);

  const claims = claimsData?.claims;
  const user: User | null = userData?.user ?? null;
  const projectUrl = requiredEnv('SUPABASE_URL').replace(/\/+$/, '');
  const audience = claims?.aud;
  const validAudience = audience === 'authenticated'
    || (Array.isArray(audience) && audience.includes('authenticated'));

  if (
    claimsError
    || userError
    || !claims
    || !user
    || !isUuid(claims.sub)
    || claims.sub !== user.id
    || claims.iss !== `${projectUrl}/auth/v1`
    || !validAudience
    || claims.role !== 'authenticated'
    || claims.aal !== 'aal2'
    || !includesTotpMethod(claims.amr)
    || !user.email
    || !user.email_confirmed_at
  ) {
    throw new HttpError(401, 'authentication_required', 'La sesión administrativa no cumple los requisitos.');
  }

  const email = user.email.trim().toLowerCase();
  const verifiedTotp = user.factors?.some(
    (factor) => factor.factor_type === 'totp' && factor.status === 'verified',
  ) ?? false;

  if (!AUTHORIZED_ADMIN_EMAILS.has(email) || !verifiedTotp) {
    throw new HttpError(403, 'admin_access_denied', 'La cuenta no está autorizada para administrar.');
  }

  return {
    admin: { id: user.id, email, aal: 'aal2' },
    service: createServiceClient(),
  };
}
