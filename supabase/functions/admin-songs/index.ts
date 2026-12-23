import {
  actorParameters,
  adminRpc,
  asRows,
  assertSafeRecordCount,
  readAdminRequest,
} from '../_shared/admin.ts';
import { csvResponse } from '../_shared/csv.ts';
import { jsonResponse, serve } from '../_shared/http.ts';
import { HttpError, requireString } from '../_shared/validation.ts';

Deno.serve(serve(async (request) => {
  const { admin, service, body } = await readAdminRequest(request, ['format'], []);
  const format = body.format === undefined ? 'json' : requireString(body.format, 'format', 1, 8);
  if (format !== 'json' && format !== 'csv') {
    throw new HttpError(400, 'invalid_format', 'El formato de exportación no es válido.');
  }

  const rows = asRows(await adminRpc<unknown>(service, 'admin_list_songs', {
    ...actorParameters(admin),
  }));
  assertSafeRecordCount(rows);

  const songs = rows.map((row) => ({
    songId: row.song_id,
    invitationId: row.invitation_id,
    submittedBy: row.submitted_by,
    songTitle: row.song_title,
    artist: row.artist,
    spotifyUrl: row.spotify_url,
    dedication: row.dedication,
    createdAt: row.created_at,
  }));

  if (format === 'csv') {
    return csvResponse(songs, [
      { key: 'songId', label: 'ID canción' },
      { key: 'invitationId', label: 'ID invitación' },
      { key: 'submittedBy', label: 'Sugerida por' },
      { key: 'songTitle', label: 'Canción' },
      { key: 'artist', label: 'Artista' },
      { key: 'spotifyUrl', label: 'Spotify' },
      { key: 'dedication', label: 'Dedicatoria' },
      { key: 'createdAt', label: 'Fecha' },
    ], 'recomendaciones-musicales.csv');
  }
  return jsonResponse({ songs });
}));
