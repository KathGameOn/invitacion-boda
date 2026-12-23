import { HttpError, isJsonObject } from './validation.ts';

export interface PublicSong {
  id: string;
  songTitle: string;
  artist: string;
  spotifyUrl: string | null;
  dedication: string | null;
  createdAt: string;
}

export interface PublicInvitation {
  displayName: string;
  maxSeats: number;
  status: 'pending' | 'confirmed' | 'declined';
  attendingSeats: number | null;
  respondedAt: string | null;
  lastLetterSubmittedAt: string | null;
  lastSongSubmittedAt: string | null;
  songs: PublicSong[];
  isSimulated: false;
}

export function asRpcObject(value: unknown): Record<string, unknown> {
  if (!isJsonObject(value)) {
    throw new HttpError(500, 'invalid_server_response', 'No fue posible completar la solicitud.');
  }
  return value;
}

function validStatus(value: unknown): value is PublicInvitation['status'] {
  return value === 'pending' || value === 'confirmed' || value === 'declined';
}

export function publicInvitationFromRpc(
  value: unknown,
  songs: PublicSong[] = [],
): PublicInvitation {
  const row = asRpcObject(value);
  if (
    !validStatus(row.status)
    || typeof row.display_name !== 'string'
    || (!Number.isInteger(row.max_seats) && row.status !== 'declined')
  ) {
    throw new HttpError(500, 'invalid_server_response', 'No fue posible completar la solicitud.');
  }

  return {
    displayName: row.display_name,
    maxSeats: typeof row.max_seats === 'number' ? row.max_seats : 0,
    status: row.status,
    attendingSeats: typeof row.attending_seats === 'number' ? row.attending_seats : null,
    respondedAt: typeof row.responded_at === 'string' ? row.responded_at : null,
    lastLetterSubmittedAt: null,
    lastSongSubmittedAt: null,
    songs,
    isSimulated: false,
  };
}

export function publicSongsFromRpc(value: unknown): PublicSong[] {
  if (!Array.isArray(value)) {
    throw new HttpError(500, 'invalid_server_response', 'No fue posible completar la solicitud.');
  }

  return value.map((entry, index) => {
    const row = asRpcObject(entry);
    if (
      typeof row.song_title !== 'string'
      || typeof row.artist !== 'string'
      || typeof row.created_at !== 'string'
    ) {
      throw new HttpError(500, 'invalid_server_response', 'No fue posible completar la solicitud.');
    }

    return {
      id: `${row.created_at}-${index}`,
      songTitle: row.song_title,
      artist: row.artist,
      spotifyUrl: typeof row.spotify_url === 'string' ? row.spotify_url : null,
      dedication: typeof row.dedication === 'string' ? row.dedication : null,
      createdAt: row.created_at,
    };
  });
}
