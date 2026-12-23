import { jsonResponse, serve } from '../_shared/http.ts';
import { callRpc, pgBytea, readGuestRequest } from '../_shared/guest.ts';
import {
  HttpError,
  optionalString,
  requireString,
} from '../_shared/validation.ts';

function validSpotifyUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      && (url.hostname === 'open.spotify.com' || url.hostname === 'spotify.link')
      && !url.username
      && !url.password
      && !url.port;
  } catch {
    return false;
  }
}

Deno.serve(serve(async (request) => {
  const { body, service, tokenHash, honeyTrapped } = await readGuestRequest(request, [
    'token',
    'submittedBy',
    'songTitle',
    'artist',
    'spotifyUrl',
    'dedication',
    'website',
  ], ['token', 'submittedBy', 'songTitle', 'artist']);

  if (honeyTrapped) {
    return jsonResponse({ submitted: true, created_at: new Date().toISOString() });
  }

  const submittedBy = requireString(body.submittedBy, 'submittedBy', 2, 80);
  const songTitle = requireString(body.songTitle, 'songTitle', 1, 120);
  const artist = requireString(body.artist, 'artist', 1, 120);
  const spotifyUrl = optionalString(body.spotifyUrl, 'spotifyUrl', 2048);
  const dedication = optionalString(body.dedication, 'dedication', 300);

  if (spotifyUrl && !validSpotifyUrl(spotifyUrl)) {
    throw new HttpError(400, 'invalid_spotify_url', 'El enlace de Spotify no es válido.');
  }

  const result = await callRpc<unknown>(service, 'submit_invitation_song', {
    p_token_hash: pgBytea(tokenHash),
    p_submitted_by: submittedBy,
    p_song_title: songTitle,
    p_artist: artist,
    p_spotify_url: spotifyUrl,
    p_dedication: dedication,
  });
  const row = result as Record<string, unknown> | null;
  if (!row || row.submitted !== true || typeof row.created_at !== 'string') {
    throw new Error('Unexpected song submission response');
  }

  return jsonResponse({ submitted: true, created_at: row.created_at });
}));
