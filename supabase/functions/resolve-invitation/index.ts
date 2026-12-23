import { jsonResponse, serve } from '../_shared/http.ts';
import { callRpc, pgBytea, readGuestRequest } from '../_shared/guest.ts';
import {
  publicInvitationFromRpc,
  publicSongsFromRpc,
  type PublicSong,
} from '../_shared/public-invitation.ts';

Deno.serve(serve(async (request) => {
  const { service, tokenHash } = await readGuestRequest(
    request,
    ['token'],
  );
  const result = await callRpc<unknown>(service, 'resolve_invitation', {
    p_token_hash: pgBytea(tokenHash),
  });
  const row = result as Record<string, unknown> | null;
  if (!row || row.valid !== true) {
    return jsonResponse({ invitation: null }, 404);
  }

  let songs: PublicSong[] = [];
  if (row.status === 'confirmed') {
    const playlist = await callRpc<unknown>(service, 'get_confirmed_playlist', {
      p_token_hash: pgBytea(tokenHash),
    });
    songs = publicSongsFromRpc(playlist);
  }

  return jsonResponse({
    invitation: publicInvitationFromRpc(row, songs),
  });
}));
