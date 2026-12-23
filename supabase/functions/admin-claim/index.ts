import { readAdminRequest, adminRpc } from '../_shared/admin.ts';
import { jsonResponse, serve } from '../_shared/http.ts';
import { HttpError } from '../_shared/validation.ts';

Deno.serve(serve(async (request) => {
  const { admin, service } = await readAdminRequest(request, [], []);
  const result = await adminRpc<unknown>(service, 'claim_admin_access', {
    p_auth_user_id: admin.id,
  });
  if (
    typeof result !== 'object'
    || result === null
    || Array.isArray(result)
    || (result as Record<string, unknown>).authorized !== true
  ) {
    throw new HttpError(403, 'admin_access_denied', 'La cuenta no está autorizada para administrar.');
  }
  return jsonResponse({ authorized: true });
}));
