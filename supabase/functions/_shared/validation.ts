export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export type JsonObject = Record<string, unknown>;

export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function assertExactKeys(
  value: JsonObject,
  allowed: readonly string[],
  required: readonly string[] = [],
): void {
  const allowedSet = new Set(allowed);
  if (Object.keys(value).some((key) => !allowedSet.has(key))) {
    throw new HttpError(400, 'invalid_request', 'La solicitud contiene campos no permitidos.');
  }
  if (required.some((key) => !(key in value))) {
    throw new HttpError(400, 'invalid_request', 'La solicitud está incompleta.');
  }
}

export function requireString(
  value: unknown,
  field: string,
  minLength: number,
  maxLength: number,
  options: { trim?: boolean; allowEmpty?: boolean } = {},
): string {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'invalid_request', `El campo ${field} no es válido.`);
  }
  const normalized = options.trim === false ? value : value.trim();
  if (
    normalized.length > maxLength
    || (!options.allowEmpty && normalized.length < minLength)
  ) {
    throw new HttpError(400, 'invalid_request', `El campo ${field} no es válido.`);
  }
  return normalized;
}

export function optionalString(
  value: unknown,
  field: string,
  maxLength: number,
): string | null {
  if (value === undefined || value === null || value === '') return null;
  return requireString(value, field, 0, maxLength, { allowEmpty: true });
}

export function requireBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') {
    throw new HttpError(400, 'invalid_request', `El campo ${field} no es válido.`);
  }
  return value;
}

export function requireInteger(
  value: unknown,
  field: string,
  min: number,
  max: number,
): number {
  if (
    typeof value !== 'number'
    || !Number.isInteger(value)
    || value < min
    || value > max
  ) {
    throw new HttpError(400, 'invalid_request', `El campo ${field} no es válido.`);
  }
  return value;
}

export function normalizeInvitationToken(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value)) {
    throw new HttpError(404, 'invitation_unavailable', 'La invitación no está disponible.');
  }

  try {
    const decoded = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '=');
    const canonical = btoa(decoded)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
    if (decoded.length !== 32 || canonical !== value) {
      throw new Error('invalid token');
    }
  } catch {
    throw new HttpError(404, 'invitation_unavailable', 'La invitación no está disponible.');
  }

  return value;
}

export async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)),
  );
}

export async function hmacSha256(secret: string, value: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value)),
  );
}

export function toPostgresBytea(bytes: Uint8Array): string {
  return `\\x${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

export function validateAuditReason(value: unknown): string {
  const reason = requireString(value, 'reason', 8, 500);
  const containsPersonalData =
    /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(reason)
    || /(?:^|[^0-9])[+]?[0-9][0-9 ().-]{8,}[0-9](?:$|[^0-9])/.test(reason)
    || /[A-Za-z0-9_-]{43}/.test(reason)
    || /(password|passwd|secret|api[_ -]?key|authorization)\s*[:=]|bearer\s+[A-Za-z0-9._~-]+/i.test(reason);

  if (/[\u0000-\u001f\u007f]/.test(reason) || containsPersonalData) {
    throw new HttpError(
      400,
      'invalid_audit_reason',
      'El motivo de auditoría contiene datos no permitidos.',
    );
  }
  return reason;
}
