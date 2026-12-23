import {
  actorParameters,
  adminRpc,
  asRows,
  readAdminRequest,
} from '../_shared/admin.ts';
import { jsonResponse, serve } from '../_shared/http.ts';
import { HttpError } from '../_shared/validation.ts';
import { requireUuid } from '../_shared/admin.ts';

Deno.serve(serve(async (request) => {
  const { admin, service, body } = await readAdminRequest(
    request,
    ['invitationId'],
    [],
  );
  const invitationId = body.invitationId === undefined || body.invitationId === null
    ? null
    : requireUuid(body.invitationId, 'invitationId');
  const rows = asRows(await adminRpc<unknown>(service, 'admin_list_letters', {
    ...actorParameters(admin),
    p_invitation_id: invitationId,
  }));
  if (rows.length > 10_000) {
    throw new HttpError(413, 'result_too_large', 'El resultado supera el límite permitido.');
  }

  return jsonResponse({
    letters: rows.map((row) => ({
      letterId: row.letter_id,
      invitationId: row.invitation_id,
      authorName: row.author_name,
      title: row.title,
      message: row.message,
      createdAt: row.created_at,
    })),
  });
}));
