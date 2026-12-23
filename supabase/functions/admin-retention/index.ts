import {
  actorParameters,
  adminRpc,
  readAdminRequest,
} from '../_shared/admin.ts';
import { jsonResponse, serve } from '../_shared/http.ts';
import {
  HttpError,
  requireString,
  validateAuditReason,
} from '../_shared/validation.ts';

function requireDate(value: unknown): string {
  const date = requireString(value, 'deleteAfter', 10, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new HttpError(400, 'invalid_request', 'La fecha no es válida.');
  }
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new HttpError(400, 'invalid_request', 'La fecha no es válida.');
  }
  return date;
}

Deno.serve(serve(async (request) => {
  const { admin, service, body } = await readAdminRequest(
    request,
    ['action', 'deleteAfter', 'reason'],
    ['action', 'reason'],
  );
  const action = requireString(body.action, 'action', 1, 32);
  const reason = validateAuditReason(body.reason);

  if (action === 'set-contact-purge-date') {
    if (!('deleteAfter' in body)) {
      throw new HttpError(400, 'invalid_request', 'La fecha de eliminación es obligatoria.');
    }
    const result = await adminRpc<unknown>(service, 'admin_set_contact_purge_after', {
      ...actorParameters(admin),
      p_delete_after: requireDate(body.deleteAfter),
      p_reason: reason,
    });
    return jsonResponse(result);
  }

  if (action === 'purge-expired-data') {
    if ('deleteAfter' in body) {
      throw new HttpError(400, 'invalid_request', 'La solicitud contiene campos no permitidos.');
    }
    const result = await adminRpc<unknown>(service, 'admin_purge_expired_data', {
      ...actorParameters(admin),
      p_reason: reason,
    });
    return jsonResponse(result);
  }

  throw new HttpError(400, 'invalid_action', 'La operación de retención no es válida.');
}));
