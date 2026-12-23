import type { SupabaseClient } from '@supabase/supabase-js';
import { readJsonBody } from './http.ts';
import {
  assertExactKeys,
  hmacSha256,
  HttpError,
  normalizeInvitationToken,
  sha256,
  toPostgresBytea,
  type JsonObject,
} from './validation.ts';
import { createServiceClient } from './supabase.ts';

export interface GuestRequest {
  body: JsonObject;
  service: SupabaseClient;
  token: string;
  tokenHash: Uint8Array;
  honeyTrapped: boolean;
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  const candidate = request.headers.get('cf-connecting-ip')
    ?? (forwarded ? forwarded.split(',').at(-1)?.trim() : null);

  if (
    !candidate
    || candidate.length > 64
    || /[\s,;\u0000-\u001f\u007f]/.test(candidate)
  ) {
    throw new HttpError(503, 'rate_limit_unavailable', 'El servicio no está disponible temporalmente.');
  }

  const ipv4 = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(candidate);
  if (ipv4) {
    const octets = candidate.split('.').map(Number);
    if (octets.some((octet) => octet > 255)) {
      throw new HttpError(503, 'rate_limit_unavailable', 'El servicio no está disponible temporalmente.');
    }
    return octets.join('.');
  }

  try {
    const address = new URL(`http://[${candidate}]/`).hostname;
    if (!address.startsWith('[') || !address.endsWith(']')) throw new Error('invalid ip');
    return address.slice(1, -1).toLowerCase();
  } catch {
    throw new HttpError(503, 'rate_limit_unavailable', 'El servicio no está disponible temporalmente.');
  }
}

async function consumeRateLimit(
  service: SupabaseClient,
  ipHash: Uint8Array | null,
  tokenHash: Uint8Array | null,
): Promise<void> {
  const { error } = await service.rpc('consume_guest_rate_limit', {
    p_ip_key_hash: ipHash ? toPostgresBytea(ipHash) : null,
    p_token_key_hash: tokenHash ? toPostgresBytea(tokenHash) : null,
  });

  if (!error) return;
  if (error.message === 'rate limit exceeded') {
    throw new HttpError(429, 'rate_limited', 'Se alcanzó el límite de solicitudes.', 60);
  }
  console.error('edge_rate_limit_failed', { errorCode: error.code ?? 'unknown' });
  throw new HttpError(503, 'rate_limit_unavailable', 'El servicio no está disponible temporalmente.');
}

export async function readGuestRequest(
  request: Request,
  allowedKeys: readonly string[],
  requiredKeys: readonly string[] = ['token'],
): Promise<GuestRequest> {
  const service = createServiceClient();
  const hmacSecret = Deno.env.get('RATE_LIMIT_HMAC_SECRET') ?? '';
  if (hmacSecret.length < 32) {
    throw new HttpError(503, 'server_not_configured', 'El servicio no está configurado.');
  }

  const ipHash = await hmacSha256(hmacSecret, `ip:${clientIp(request)}`);
  await consumeRateLimit(service, ipHash, null);

  const body = await readJsonBody(request);
  assertExactKeys(body, allowedKeys, requiredKeys);

  const honeypot = body.website;
  if (honeypot !== undefined && typeof honeypot !== 'string') {
    throw new HttpError(400, 'invalid_request', 'La solicitud no es válida.');
  }
  const honeyTrapped = typeof honeypot === 'string' && honeypot.trim().length > 0;

  const token = normalizeInvitationToken(body.token);
  const tokenHash = await sha256(token);
  const tokenRateKey = await hmacSha256(hmacSecret, `token:${token}`);
  await consumeRateLimit(service, null, tokenRateKey);

  return { body, service, token, tokenHash, honeyTrapped };
}

export async function callRpc<T>(
  service: SupabaseClient,
  functionName: string,
  parameters: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await service.rpc(functionName, parameters);
  if (!error) return data as T;

  if (error.message === 'submission cooldown active') {
    throw new HttpError(429, 'cooldown_active', 'Espera un momento antes de volver a enviar.', 30);
  }
  if (error.message === 'response already recorded') {
    throw new HttpError(409, 'already_responded', 'La respuesta ya está registrada y no puede modificarse.');
  }
  if (error.message === 'rate limit exceeded') {
    throw new HttpError(429, 'rate_limited', 'Se alcanzó el límite de solicitudes.', 60);
  }
  if (error.code === 'P0002') {
    throw new HttpError(404, 'invitation_unavailable', 'La invitación no está disponible.');
  }
  if (error.code === '42501') {
    throw new HttpError(403, 'admin_access_denied', 'La operación no está autorizada.');
  }
  if (error.code === '22023') {
    throw new HttpError(400, 'invalid_request', 'La solicitud no es válida.');
  }
  if (error.code === 'P0001') {
    throw new HttpError(409, 'operation_conflict', 'La operación no se pudo completar.');
  }

  console.error('edge_rpc_failed', {
    functionName,
    errorCode: error.code ?? 'unknown',
  });
  throw new HttpError(500, 'operation_failed', 'No fue posible completar la operación.');
}

export function pgBytea(bytes: Uint8Array): string {
  return toPostgresBytea(bytes);
}
