import type { SupabaseClient } from '@supabase/supabase-js';
import { readJsonBody } from './http.ts';
import { callRpc } from './guest.ts';
import { requireVerifiedAdmin, type VerifiedAdmin } from './supabase.ts';
import {
  assertExactKeys,
  HttpError,
  type JsonObject,
} from './validation.ts';

export interface AdminRequest {
  admin: VerifiedAdmin;
  service: SupabaseClient;
  body: JsonObject;
}

export async function readAdminRequest(
  request: Request,
  allowedKeys: readonly string[],
  requiredKeys: readonly string[],
): Promise<AdminRequest> {
  const { admin, service } = await requireVerifiedAdmin(request);
  const body = await readJsonBody(request, 24 * 1024);
  assertExactKeys(body, allowedKeys, requiredKeys);
  return { admin, service, body };
}

export function requireUuid(value: unknown, field = 'id'): string {
  if (
    typeof value !== 'string'
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  ) {
    throw new HttpError(400, 'invalid_request', `El campo ${field} no es válido.`);
  }
  return value;
}

export function actorParameters(admin: VerifiedAdmin): Record<string, unknown> {
  return { p_actor_id: admin.id, p_actor_aal: admin.aal };
}

export function adminRpc<T>(
  service: SupabaseClient,
  functionName: string,
  parameters: Record<string, unknown>,
): Promise<T> {
  return callRpc<T>(service, functionName, parameters);
}

export function asRows(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    throw new HttpError(500, 'invalid_server_response', 'No fue posible completar la solicitud.');
  }
  return value.map((row) => {
    if (typeof row !== 'object' || row === null || Array.isArray(row)) {
      throw new HttpError(500, 'invalid_server_response', 'No fue posible completar la solicitud.');
    }
    return row as Record<string, unknown>;
  });
}

export function assertSafeRecordCount(rows: readonly unknown[], max = 20_000): void {
  if (rows.length > max) {
    throw new HttpError(413, 'export_too_large', 'El resultado es demasiado grande para exportar.');
  }
}
