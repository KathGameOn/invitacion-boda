import { jsonResponse, serve } from '../_shared/http.ts';
import { callRpc, pgBytea, readGuestRequest } from '../_shared/guest.ts';
import { asRpcObject } from '../_shared/public-invitation.ts';
import { HttpError } from '../_shared/validation.ts';

Deno.serve(serve(async (request) => {
  const { service, tokenHash } = await readGuestRequest(request, ['token']);
  const result = await callRpc<unknown>(service, 'withdraw_invitation_reminder_consent', {
    p_token_hash: pgBytea(tokenHash),
  });
  if (asRpcObject(result).withdrawn !== true) {
    throw new HttpError(500, 'invalid_server_response', 'No fue posible completar la solicitud.');
  }
  return jsonResponse({ withdrawn: true });
}));
