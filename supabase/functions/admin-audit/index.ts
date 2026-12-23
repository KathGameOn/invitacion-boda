import {
  actorParameters,
  adminRpc,
  asRows,
  readAdminRequest,
} from '../_shared/admin.ts';
import { jsonResponse, serve } from '../_shared/http.ts';
import { requireInteger } from '../_shared/validation.ts';

Deno.serve(serve(async (request) => {
  const { admin, service, body } = await readAdminRequest(request, ['limit'], []);
  const limit = body.limit === undefined ? 100 : requireInteger(body.limit, 'limit', 1, 500);
  const rows = asRows(await adminRpc<unknown>(service, 'admin_list_audit_log', {
    ...actorParameters(admin),
    p_limit: limit,
  }));

  return jsonResponse({
    entries: rows.map((row) => ({
      auditId: row.audit_id,
      actorUserId: row.actor_user_id,
      action: row.action,
      invitationId: row.invitation_id,
      reason: row.reason,
      details: row.details,
      createdAt: row.created_at,
    })),
  });
}));
