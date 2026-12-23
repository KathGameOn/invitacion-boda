import { InvitationAdapterError } from '../types/invitation';
import { getSupabaseClient } from './supabaseClient';

interface EdgeErrorPayload {
  error?: {
    code?: unknown;
  };
}

function adapterError(code: unknown, status: number, retryAfterSeconds?: number): InvitationAdapterError {
  if (code === 'invitation_unavailable' || status === 404) {
    return new InvitationAdapterError('NOT_FOUND', 'La invitación no está disponible.');
  }
  if (code === 'already_responded') {
    return new InvitationAdapterError(
      'ALREADY_RESPONDED',
      'La respuesta ya está registrada y no puede modificarse.',
    );
  }
  if (code === 'cooldown_active') {
    return new InvitationAdapterError(
      'COOLDOWN_ACTIVE',
      'Espera un momento antes de volver a enviar.',
      retryAfterSeconds ?? 30,
    );
  }
  if (code === 'rate_limited') {
    return new InvitationAdapterError(
      'RATE_LIMITED',
      'Se alcanzó el límite de solicitudes. Inténtelo más tarde.',
      retryAfterSeconds,
    );
  }
  if (code === 'invalid_spotify_url') {
    return new InvitationAdapterError(
      'INVALID_SPOTIFY_URL',
      'El enlace de Spotify no es válido.',
    );
  }
  if (code === 'authentication_required' || status === 401) {
    return new InvitationAdapterError('AUTH_REQUIRED', 'Se requiere una sesión administrativa válida.');
  }
  if (code === 'admin_access_denied' || status === 403) {
    return new InvitationAdapterError('ACCESS_DENIED', 'La cuenta no está autorizada para esta operación.');
  }
  if (status === 400 || status === 409) {
    return new InvitationAdapterError('INVALID_FIELD', 'La solicitud no es válida o no se pudo completar.');
  }
  return new InvitationAdapterError(
    'SERVICE_UNAVAILABLE',
    'No fue posible conectar con el servicio. Inténtelo nuevamente.',
  );
}

export async function invokeEdge<T>(
  functionName: string,
  body: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await getSupabaseClient().functions.invoke<T>(functionName, { body });
  if (error) {
    const response = error.context instanceof Response ? error.context : null;
    let payload: EdgeErrorPayload | null = null;
    if (response) {
      try {
        payload = await response.clone().json() as EdgeErrorPayload;
      } catch {
        payload = null;
      }
    }
    const retryAfter = response?.headers.get('Retry-After');
    const retryAfterSeconds = retryAfter && /^\d+$/.test(retryAfter)
      ? Number(retryAfter)
      : undefined;
    throw adapterError(payload?.error?.code, response?.status ?? 503, retryAfterSeconds);
  }
  if (data === null) {
    throw new InvitationAdapterError('SERVICE_UNAVAILABLE', 'El servicio no devolvió una respuesta válida.');
  }
  return data;
}
