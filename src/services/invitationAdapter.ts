import { MOCK_SEED_INVITATIONS } from '../data/mockInvitations';
import {
  InvitationAdapterError,
  type InvitationRecord,
  type InvitationRepository,
  type LetterEntry,
  type PublicInvitationRecord,
  type PublicPlaylistSongEntry,
  type PlaylistSongEntry,
  type SubmitLetterInput,
  type SubmitRsvpInput,
  type SubmitSongInput,
} from '../types/invitation';

/** Intervalo mínimo exigido entre envíos de cartas o canciones (validado en capa servidor/adaptador). */
export const SUBMISSION_COOLDOWN_SECONDS = 30;
const SUBMISSION_COOLDOWN_MS = SUBMISSION_COOLDOWN_SECONDS * 1000;

const STORAGE_KEY = 'invitacion_boda_fase3_local_mock_v1';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^[+\d][\d\s\-()]{6,20}$/;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

let inMemoryFallback: Record<string, InvitationRecord> | null = null;

function toPublicSong(song: PlaylistSongEntry): PublicPlaylistSongEntry {
  return {
    id: song.id,
    songTitle: song.songTitle,
    artist: song.artist,
    spotifyUrl: song.spotifyUrl,
    dedication: song.dedication,
    createdAt: song.createdAt,
  };
}

function toPublicInvitation(record: InvitationRecord): PublicInvitationRecord {
  return {
    token: record.token,
    displayName: record.displayName,
    maxSeats: record.maxSeats,
    status: record.status,
    attendingSeats: record.attendingSeats,
    respondedAt: record.respondedAt,
    lastLetterSubmittedAt: record.lastLetterSubmittedAt,
    lastSongSubmittedAt: record.lastSongSubmittedAt,
    songs: record.songs.map(toPublicSong),
    isSimulated: record.isSimulated,
  };
}

function buildSeedStore(): Record<string, InvitationRecord> {
  const store: Record<string, InvitationRecord> = {};
  for (const seed of MOCK_SEED_INVITATIONS) {
    store[seed.token] = clone(seed);
  }
  return store;
}

function readStore(): Record<string, InvitationRecord> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = buildSeedStore();
      writeStore(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw) as Record<string, InvitationRecord>;
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Invalid local store shape');
    }
    let sanitizedContacts = false;
    for (const record of Object.values(parsed)) {
      if (
        record?.contact
        && (!record.contact.reminderConsent || record.status !== 'confirmed')
        && (record.contact.email || record.contact.phone)
      ) {
        record.contact = {
          email: null,
          phone: null,
          reminderConsent: false,
          reminderConsentAt: null,
        };
        sanitizedContacts = true;
      }
    }
    if (sanitizedContacts) writeStore(parsed);
    return parsed;
  } catch {
    if (!inMemoryFallback) {
      inMemoryFallback = buildSeedStore();
    }
    return clone(inMemoryFallback);
  }
}

function writeStore(store: Record<string, InvitationRecord>): void {
  inMemoryFallback = clone(store);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Entorno sin almacenamiento persistente: se mantiene el respaldo en memoria
  }
}

export function getRemainingCooldownSeconds(lastIso: string | null, nowMs = Date.now()): number {
  if (!lastIso) return 0;
  const lastMs = Date.parse(lastIso);
  if (Number.isNaN(lastMs)) return 0;
  const elapsed = nowMs - lastMs;
  if (elapsed >= SUBMISSION_COOLDOWN_MS) return 0;
  return Math.ceil((SUBMISSION_COOLDOWN_MS - elapsed) / 1000);
}

export function isValidSpotifyUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'open.spotify.com' || host === 'spotify.link';
  } catch {
    return false;
  }
}

export function normalizeToken(rawToken: string): string {
  return rawToken.trim().toLowerCase();
}

function requireActiveInvitation(
  store: Record<string, InvitationRecord>,
  rawToken: string,
): InvitationRecord {
  const token = normalizeToken(rawToken);
  const record = store[token];
  if (!record) {
    throw new InvitationAdapterError(
      'NOT_FOUND',
      'El enlace de invitación no corresponde a ninguna convocatoria registrada.',
    );
  }
  return record;
}

/**
 * Adaptador local (mock) persistido en localStorage para la Fase 3.
 * Implementa las mismas reglas de negocio e invariantes de seguridad que
 * se ejecutarán en el servidor / Supabase en la Fase 4:
 * - Los invitados nunca pueden alterar `maxSeats` ni modificar una respuesta registrada.
 * - Si la invitación está declinada, se bloquea cualquier acción adicional.
 * - Validación estricta de cupos enteros en [1, maxSeats].
 * - Intervalo mínimo de 30 s entre envíos de cartas y entre envíos de canciones.
 */
export const localInvitationAdapter: InvitationRepository = {
  mode: 'local-mock',

  async getByToken(rawToken: string): Promise<PublicInvitationRecord | null> {
    const store = readStore();
    const record = store[normalizeToken(rawToken)];
    return record ? toPublicInvitation(clone(record)) : null;
  },

  async submitRsvp(input: SubmitRsvpInput): Promise<PublicInvitationRecord> {
    const store = readStore();
    const record = requireActiveInvitation(store, input.token);

    if (record.status !== 'pending') {
      throw new InvitationAdapterError(
        'ALREADY_RESPONDED',
        'Esta invitación ya cuenta con una respuesta registrada y no puede modificarse.',
      );
    }

    if (input.status !== 'confirmed' && input.status !== 'declined') {
      throw new InvitationAdapterError(
        'INVALID_STATUS',
        'La respuesta debe ser confirmada o declinada.',
      );
    }

    const shouldKeepContact = input.status === 'confirmed' && input.reminderConsent;
    const email = shouldKeepContact ? input.email?.trim() || null : null;
    const phone = shouldKeepContact ? input.phone?.trim() || null : null;
    const note = input.rsvpNote?.trim() || null;

    if (shouldKeepContact && email && !EMAIL_REGEX.test(email)) {
      throw new InvitationAdapterError(
        'INVALID_EMAIL',
        'El correo electrónico ingresado no tiene un formato válido.',
      );
    }

    if (shouldKeepContact && phone && !PHONE_REGEX.test(phone)) {
      throw new InvitationAdapterError(
        'INVALID_PHONE',
        'El teléfono ingresado no tiene un formato válido.',
      );
    }

    if (shouldKeepContact && !email && !phone) {
      throw new InvitationAdapterError(
        'CONSENT_WITHOUT_CONTACT',
        'Para autorizar recordatorios debéis indicar al menos un correo electrónico o teléfono.',
      );
    }

    if (note && note.length > 500) {
      throw new InvitationAdapterError(
        'INVALID_FIELD',
        'La nota adicional no puede superar los 500 caracteres.',
      );
    }

    let attendingSeats = 0;
    if (input.status === 'confirmed') {
      const requested = Number(input.attendingSeats);
      if (
        !Number.isInteger(requested) ||
        requested < 1 ||
        requested > record.maxSeats
      ) {
        throw new InvitationAdapterError(
          'INVALID_SEATS',
          `El número de asistentes debe ser un entero entre 1 y ${record.maxSeats} cupos asignados.`,
        );
      }
      attendingSeats = requested;
    }

    const nowIso = new Date().toISOString();
    const updated: InvitationRecord = {
      ...record,
      status: input.status,
      attendingSeats,
      rsvpNote: note,
      respondedAt: nowIso,
      contact: {
        email,
        phone,
        reminderConsent: shouldKeepContact,
        reminderConsentAt: shouldKeepContact ? nowIso : null,
      },
    };

    store[record.token] = updated;
    writeStore(store);
    return toPublicInvitation(clone(updated));
  },

  async submitLetter(input: SubmitLetterInput): Promise<{
    invitation: PublicInvitationRecord;
    submittedAt: string;
  }> {
    const store = readStore();
    const record = requireActiveInvitation(store, input.token);

    if (record.status === 'declined') {
      throw new InvitationAdapterError(
        'DECLINED_LOCKED',
        'No es posible enviar cartas desde una invitación declinada.',
      );
    }

    const remaining = getRemainingCooldownSeconds(record.lastLetterSubmittedAt);
    if (remaining > 0) {
      throw new InvitationAdapterError(
        'COOLDOWN_ACTIVE',
        `Por favor esperad ${remaining} segundos antes de enviar otra carta.`,
        remaining,
      );
    }

    const authorName = input.authorName.trim();
    const title = input.title?.trim() || null;
    const message = input.message.trim();

    if (authorName.length < 2 || authorName.length > 80) {
      throw new InvitationAdapterError(
        'INVALID_FIELD',
        'El nombre del remitente debe tener entre 2 y 80 caracteres.',
      );
    }

    if (title && title.length > 100) {
      throw new InvitationAdapterError(
        'INVALID_FIELD',
        'El título de la dedicatoria no puede superar los 100 caracteres.',
      );
    }

    if (message.length < 5 || message.length > 1500) {
      throw new InvitationAdapterError(
        'INVALID_FIELD',
        'El mensaje debe tener entre 5 y 1500 caracteres.',
      );
    }

    const nowIso = new Date().toISOString();
    const letter: LetterEntry = {
      id: generateId('letter'),
      invitationId: record.id,
      authorName,
      title,
      message,
      createdAt: nowIso,
    };

    const updated: InvitationRecord = {
      ...record,
      lastLetterSubmittedAt: nowIso,
      letters: [letter, ...record.letters],
    };

    store[record.token] = updated;
    writeStore(store);
    return {
      invitation: toPublicInvitation(clone(updated)),
      submittedAt: nowIso,
    };
  },

  async submitSong(input: SubmitSongInput): Promise<{
    invitation: PublicInvitationRecord;
    song: PublicPlaylistSongEntry;
  }> {
    const store = readStore();
    const record = requireActiveInvitation(store, input.token);

    if (record.status === 'declined') {
      throw new InvitationAdapterError(
        'DECLINED_LOCKED',
        'No es posible sugerir canciones desde una invitación declinada.',
      );
    }

    const remaining = getRemainingCooldownSeconds(record.lastSongSubmittedAt);
    if (remaining > 0) {
      throw new InvitationAdapterError(
        'COOLDOWN_ACTIVE',
        `Por favor esperad ${remaining} segundos antes de sugerir otra canción.`,
        remaining,
      );
    }

    const submittedBy = input.submittedBy.trim();
    const songTitle = input.songTitle.trim();
    const artist = input.artist.trim();
    const spotifyUrl = input.spotifyUrl?.trim() || null;
    const dedication = input.dedication?.trim() || null;

    if (submittedBy.length < 2 || submittedBy.length > 80) {
      throw new InvitationAdapterError(
        'INVALID_FIELD',
        'Indicá quién sugiere la canción (entre 2 y 80 caracteres).',
      );
    }

    if (songTitle.length < 1 || songTitle.length > 120) {
      throw new InvitationAdapterError(
        'INVALID_FIELD',
        'El nombre de la canción es obligatorio (máximo 120 caracteres).',
      );
    }

    if (artist.length < 1 || artist.length > 120) {
      throw new InvitationAdapterError(
        'INVALID_FIELD',
        'El nombre del artista es obligatorio (máximo 120 caracteres).',
      );
    }

    if (spotifyUrl && !isValidSpotifyUrl(spotifyUrl)) {
      throw new InvitationAdapterError(
        'INVALID_SPOTIFY_URL',
        'El enlace de Spotify debe comenzar por https://open.spotify.com/ o https://spotify.link/.',
      );
    }

    if (dedication && dedication.length > 300) {
      throw new InvitationAdapterError(
        'INVALID_FIELD',
        'La dedicatoria musical no puede superar los 300 caracteres.',
      );
    }

    const nowIso = new Date().toISOString();
    const song: PlaylistSongEntry = {
      id: generateId('song'),
      invitationId: record.id,
      submittedBy,
      songTitle,
      artist,
      spotifyUrl,
      dedication,
      createdAt: nowIso,
    };

    const updated: InvitationRecord = {
      ...record,
      lastSongSubmittedAt: nowIso,
      songs: [song, ...record.songs],
    };

    store[record.token] = updated;
    writeStore(store);
    return {
      invitation: toPublicInvitation(clone(updated)),
      song: toPublicSong(clone(song)),
    };
  },

  async withdrawReminderConsent(token: string): Promise<void> {
    const store = readStore();
    const record = requireActiveInvitation(store, token);
    const updated: InvitationRecord = {
      ...record,
      contact: {
        email: null,
        phone: null,
        reminderConsent: false,
        reminderConsentAt: null,
      },
    };
    store[record.token] = updated;
    writeStore(store);
  },

  async resetMockData(): Promise<void> {
    writeStore(buildSeedStore());
  },
};

/** Instancia activa del repositorio (en Fase 4 cambiará a Supabase). */
export const invitationRepository: InvitationRepository = localInvitationAdapter;
