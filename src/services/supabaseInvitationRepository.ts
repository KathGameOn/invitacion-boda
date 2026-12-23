import {
  InvitationAdapterError,
  type InvitationRepository,
  type PublicInvitationRecord,
  type PublicPlaylistSongEntry,
  type SubmitLetterInput,
  type SubmitRsvpInput,
  type SubmitSongInput,
} from '../types/invitation';
import { invokeEdge } from './edgeClient';

type EdgeInvitation = Omit<PublicInvitationRecord, 'token' | 'isSimulated'>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseInvitation(value: unknown, token: string): PublicInvitationRecord {
  if (!isRecord(value)) {
    throw new InvitationAdapterError('SERVICE_UNAVAILABLE', 'La respuesta de la invitación no es válida.');
  }

  const status = value.status;
  if (
    typeof value.displayName !== 'string'
    || typeof value.maxSeats !== 'number'
    || !Number.isInteger(value.maxSeats)
    || (status !== 'pending' && status !== 'confirmed' && status !== 'declined')
    || !Array.isArray(value.songs)
  ) {
    throw new InvitationAdapterError('SERVICE_UNAVAILABLE', 'La respuesta de la invitación no es válida.');
  }

  const songs: PublicPlaylistSongEntry[] = value.songs.map((song) => {
    if (
      !isRecord(song)
      || typeof song.id !== 'string'
      || typeof song.songTitle !== 'string'
      || typeof song.artist !== 'string'
      || typeof song.createdAt !== 'string'
      || (song.spotifyUrl !== null && typeof song.spotifyUrl !== 'string')
      || (song.dedication !== null && typeof song.dedication !== 'string')
    ) {
      throw new InvitationAdapterError('SERVICE_UNAVAILABLE', 'La respuesta de la playlist no es válida.');
    }
    return {
      id: song.id,
      songTitle: song.songTitle,
      artist: song.artist,
      spotifyUrl: song.spotifyUrl,
      dedication: song.dedication,
      createdAt: song.createdAt,
    };
  });

  return {
    token,
    displayName: value.displayName,
    maxSeats: value.maxSeats,
    status,
    attendingSeats: typeof value.attendingSeats === 'number' ? value.attendingSeats : null,
    respondedAt: typeof value.respondedAt === 'string' ? value.respondedAt : null,
    lastLetterSubmittedAt: typeof value.lastLetterSubmittedAt === 'string'
      ? value.lastLetterSubmittedAt
      : null,
    lastSongSubmittedAt: typeof value.lastSongSubmittedAt === 'string'
      ? value.lastSongSubmittedAt
      : null,
    songs,
    isSimulated: false,
  };
}

function requiredResponseRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new InvitationAdapterError('SERVICE_UNAVAILABLE', 'El servicio devolvió una respuesta no válida.');
  }
  return value;
}

export class SupabaseInvitationRepository implements InvitationRepository {
  readonly mode = 'supabase' as const;
  private readonly cache = new Map<string, PublicInvitationRecord>();
  private readonly lastLetterByToken = new Map<string, string>();
  private readonly lastSongByToken = new Map<string, string>();

  private remember(invitation: PublicInvitationRecord): PublicInvitationRecord {
    const current = this.cache.get(invitation.token);
    const updated = {
      ...invitation,
      lastLetterSubmittedAt: this.lastLetterByToken.get(invitation.token)
        ?? current?.lastLetterSubmittedAt
        ?? invitation.lastLetterSubmittedAt,
      lastSongSubmittedAt: this.lastSongByToken.get(invitation.token)
        ?? current?.lastSongSubmittedAt
        ?? invitation.lastSongSubmittedAt,
    };
    this.cache.set(invitation.token, updated);
    return updated;
  }

  async getByToken(token: string): Promise<PublicInvitationRecord | null> {
    try {
      const result = await invokeEdge<{ invitation: EdgeInvitation | null }>(
        'resolve-invitation',
        { token },
      );
      if (result.invitation === null) return null;
      return this.remember(parseInvitation(result.invitation, token));
    } catch (error) {
      if (error instanceof InvitationAdapterError && error.code === 'NOT_FOUND') return null;
      throw error;
    }
  }

  async submitRsvp(input: SubmitRsvpInput): Promise<PublicInvitationRecord> {
    const result = await invokeEdge<{ invitation: EdgeInvitation }>('submit-rsvp', {
      token: input.token,
      status: input.status,
      attendingSeats: input.attendingSeats ?? null,
      rsvpNote: input.rsvpNote ?? null,
      email: input.email ?? null,
      phone: input.phone ?? null,
      reminderConsent: input.reminderConsent,
    });
    return this.remember(parseInvitation(result.invitation, input.token));
  }

  async submitLetter(input: SubmitLetterInput): Promise<{
    invitation: PublicInvitationRecord;
    submittedAt: string;
  }> {
    const current = this.cache.get(input.token) ?? await this.getByToken(input.token);
    if (!current) {
      throw new InvitationAdapterError('NOT_FOUND', 'La invitación no está disponible.');
    }

    const result = requiredResponseRecord(await invokeEdge<unknown>('submit-letter', {
      token: input.token,
      website: input.website ?? '',
      authorName: input.authorName,
      title: input.title ?? null,
      message: input.message,
    }));
    if (result.submitted !== true || typeof result.created_at !== 'string') {
      throw new InvitationAdapterError('SERVICE_UNAVAILABLE', 'No fue posible confirmar el envío.');
    }

    this.lastLetterByToken.set(input.token, result.created_at);
    const invitation = this.remember({
      ...current,
      lastLetterSubmittedAt: result.created_at,
    });
    return { invitation, submittedAt: result.created_at };
  }

  async submitSong(input: SubmitSongInput): Promise<{
    invitation: PublicInvitationRecord;
    song: PublicPlaylistSongEntry;
  }> {
    const current = this.cache.get(input.token) ?? await this.getByToken(input.token);
    if (!current) {
      throw new InvitationAdapterError('NOT_FOUND', 'La invitación no está disponible.');
    }

    const result = requiredResponseRecord(await invokeEdge<unknown>('submit-song', {
      token: input.token,
      website: input.website ?? '',
      submittedBy: input.submittedBy,
      songTitle: input.songTitle,
      artist: input.artist,
      spotifyUrl: input.spotifyUrl ?? null,
      dedication: input.dedication ?? null,
    }));
    if (result.submitted !== true || typeof result.created_at !== 'string') {
      throw new InvitationAdapterError('SERVICE_UNAVAILABLE', 'No fue posible confirmar el envío.');
    }

    this.lastSongByToken.set(input.token, result.created_at);
    const song: PublicPlaylistSongEntry = {
      id: `${result.created_at}-${crypto.randomUUID()}`,
      songTitle: input.songTitle.trim(),
      artist: input.artist.trim(),
      spotifyUrl: input.spotifyUrl?.trim() || null,
      dedication: input.dedication?.trim() || null,
      createdAt: result.created_at,
    };
    const invitation = this.remember({
      ...current,
      lastSongSubmittedAt: result.created_at,
      songs: [song, ...current.songs],
    });
    return { invitation, song };
  }

  async withdrawReminderConsent(token: string): Promise<void> {
    const result = requiredResponseRecord(
      await invokeEdge<unknown>('withdraw-consent', { token }),
    );
    if (result.withdrawn !== true) {
      throw new InvitationAdapterError('SERVICE_UNAVAILABLE', 'No fue posible actualizar el consentimiento.');
    }
  }
}
