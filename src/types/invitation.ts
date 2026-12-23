export type InvitationStatus = 'pending' | 'confirmed' | 'declined';

export interface RsvpContactInfo {
  email: string | null;
  phone: string | null;
  /** Consentimiento explícito otorgado por el invitado para recordatorios */
  reminderConsent: boolean;
  reminderConsentAt: string | null;
}

export interface LetterEntry {
  id: string;
  invitationId: string;
  authorName: string;
  title: string | null;
  message: string;
  createdAt: string;
}

export interface PlaylistSongEntry {
  id: string;
  invitationId: string;
  submittedBy: string;
  songTitle: string;
  artist: string;
  spotifyUrl: string | null;
  dedication: string | null;
  createdAt: string;
}

/** Canción pública: nunca contiene identidad del remitente ni datos de la invitación. */
export interface PublicPlaylistSongEntry {
  id: string;
  songTitle: string;
  artist: string;
  spotifyUrl: string | null;
  dedication: string | null;
  createdAt: string;
}

/** Modelo interno usado únicamente por el adaptador simulado y datos administrativos. */
export interface InvitationRecord {
  id: string;
  token: string;
  displayName: string;
  maxSeats: number;
  status: InvitationStatus;
  attendingSeats: number | null;
  rsvpNote: string | null;
  respondedAt: string | null;
  contact: RsvpContactInfo;
  /** Marca de tiempo del último envío de carta (para cooldown de 30 s validado en servidor) */
  lastLetterSubmittedAt: string | null;
  /** Marca de tiempo del último envío de canción (para cooldown de 30 s validado en servidor) */
  lastSongSubmittedAt: string | null;
  letters: LetterEntry[];
  songs: PlaylistSongEntry[];
  /** Bandera explícita para diferenciar datos simulados locales de registros reales de Fase 4 */
  isSimulated: boolean;
}

/** DTO que la interfaz pública puede recibir; excluye contactos, notas y cartas privadas. */
export interface PublicInvitationRecord {
  token: string;
  displayName: string;
  maxSeats: number;
  status: InvitationStatus;
  attendingSeats: number | null;
  respondedAt: string | null;
  lastLetterSubmittedAt: string | null;
  lastSongSubmittedAt: string | null;
  songs: PublicPlaylistSongEntry[];
  isSimulated: boolean;
}

export interface SubmitRsvpInput {
  token: string;
  status: Exclude<InvitationStatus, 'pending'>;
  attendingSeats?: number;
  rsvpNote?: string;
  email?: string;
  phone?: string;
  reminderConsent: boolean;
}

export interface SubmitLetterInput {
  token: string;
  website?: string;
  authorName: string;
  title?: string;
  message: string;
}

export interface SubmitSongInput {
  token: string;
  website?: string;
  submittedBy: string;
  songTitle: string;
  artist: string;
  spotifyUrl?: string;
  dedication?: string;
}

export type AdapterErrorCode =
  | 'NOT_FOUND'
  | 'ALREADY_RESPONDED'
  | 'DECLINED_LOCKED'
  | 'INVALID_STATUS'
  | 'INVALID_SEATS'
  | 'INVALID_EMAIL'
  | 'INVALID_PHONE'
  | 'CONSENT_WITHOUT_CONTACT'
  | 'INVALID_FIELD'
  | 'INVALID_SPOTIFY_URL'
  | 'COOLDOWN_ACTIVE'
  | 'RATE_LIMITED'
  | 'SERVICE_UNAVAILABLE'
  | 'AUTH_REQUIRED'
  | 'ACCESS_DENIED';

export class InvitationAdapterError extends Error {
  readonly code: AdapterErrorCode;
  readonly retryAfterSeconds?: number;

  constructor(code: AdapterErrorCode, message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = 'InvitationAdapterError';
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Contrato unificado del repositorio de invitaciones.
 * En Fase 3 se implementa con un adaptador local persistido en localStorage;
 * en Fase 4 se sustituirá por Supabase sin modificar los componentes de UI.
 */
export interface InvitationRepository {
  readonly mode: 'local-mock' | 'supabase';
  getByToken(token: string): Promise<PublicInvitationRecord | null>;
  submitRsvp(input: SubmitRsvpInput): Promise<PublicInvitationRecord>;
  submitLetter(input: SubmitLetterInput): Promise<{
    invitation: PublicInvitationRecord;
    submittedAt: string;
  }>;
  submitSong(input: SubmitSongInput): Promise<{
    invitation: PublicInvitationRecord;
    song: PublicPlaylistSongEntry;
  }>;
  withdrawReminderConsent(token: string): Promise<void>;
  resetMockData?(): Promise<void>;
}
