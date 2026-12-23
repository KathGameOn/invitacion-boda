import {
  actorParameters,
  adminRpc,
  asRows,
  assertSafeRecordCount,
  readAdminRequest,
} from '../_shared/admin.ts';
import { csvResponse } from '../_shared/csv.ts';
import { jsonResponse, serve } from '../_shared/http.ts';
import {
  HttpError,
  requireString,
  validateAuditReason,
} from '../_shared/validation.ts';

Deno.serve(serve(async (request) => {
  const { admin, service, body } = await readAdminRequest(
    request,
    ['reason', 'format'],
    ['reason'],
  );
  const reason = validateAuditReason(body.reason);
  const format = body.format === undefined ? 'json' : requireString(body.format, 'format', 1, 8);
  if (format !== 'json' && format !== 'csv') {
    throw new HttpError(400, 'invalid_format', 'El formato de exportación no es válido.');
  }

  const rows = asRows(await adminRpc<unknown>(service, 'admin_list_consented_contacts', {
    ...actorParameters(admin),
    p_reason: reason,
  }));
  assertSafeRecordCount(rows);

  const contacts = rows.map((row) => ({
    invitationId: row.invitation_id,
    displayName: row.display_name,
    email: row.email,
    phone: row.phone,
    consentAt: row.consent_at,
    consentVersion: row.consent_version,
  }));

  if (format === 'csv') {
    return csvResponse(contacts, [
      { key: 'invitationId', label: 'ID invitación' },
      { key: 'displayName', label: 'Invitación' },
      { key: 'email', label: 'Correo consentido' },
      { key: 'phone', label: 'Teléfono consentido' },
      { key: 'consentAt', label: 'Fecha del consentimiento' },
      { key: 'consentVersion', label: 'Versión del consentimiento' },
    ], 'contactos-consentidos.csv');
  }
  return jsonResponse({ contacts });
}));
