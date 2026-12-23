import { jsonResponse, serve } from '../_shared/http.ts';
import { callRpc, pgBytea, readGuestRequest } from '../_shared/guest.ts';
import { publicSongsFromRpc } from '../_shared/public-invitation.ts';

Deno.serve(serve(async (request) => {
  const { service, tokenHash } = await readGuestRequest(request, ['token']);
  const rows = await callRpc<unknown>(service, 'get_confirmed_playlist', {
    p_token_hash: pgBytea(tokenHash),
  });
  return jsonResponse({ songs: publicSongsFromRpc(rows) });
}));
