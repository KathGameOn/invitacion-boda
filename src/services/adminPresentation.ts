export type AdminRow = Record<string, unknown>;

const ROW_COLLECTION_KEYS = [
  'data',
  'rows',
  'items',
  'results',
  'invitations',
  'letters',
  'songs',
  'contacts',
  'audit',
] as const;

function isRecord(value: unknown): value is AdminRow {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function adminRows(value: unknown, depth = 0): AdminRow[] {
  if (depth > 3) throw new Error('La respuesta administrativa excede el formato esperado.');
  if (Array.isArray(value)) {
    if (value.some((row) => !isRecord(row))) {
      throw new Error('La respuesta administrativa contiene registros inválidos.');
    }
    return value;
  }
  if (!isRecord(value)) {
    throw new Error('La respuesta administrativa no contiene una lista de registros.');
  }

  for (const key of ROW_COLLECTION_KEYS) {
    if (key in value) {
      const rows = adminRows(value[key], depth + 1);
      if (rows.length > 0 || Array.isArray(value[key])) return rows;
    }
  }

  throw new Error('La respuesta administrativa no coincide con el contrato esperado.');
}

export function adminValue(row: AdminRow, ...keys: string[]): unknown {
  for (const key of keys) {
    const value = row[key];
    if (value !== undefined && value !== null) return value;
  }
  return null;
}

export function adminText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value === null || value === undefined) return '—';
  return JSON.stringify(value);
}

function integerField(row: AdminRow, ...keys: string[]): number | null {
  const value = adminValue(row, ...keys);
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
  return null;
}

function textField(row: AdminRow, ...keys: string[]): string | null {
  const value = adminValue(row, ...keys);
  return typeof value === 'string' ? value : null;
}

export interface InvitationSummary {
  invitations: number;
  assignedSeats: number | null;
  confirmedSeats: number | null;
  confirmed: number;
  pending: number;
  declined: number;
  consentedContacts: number | null;
}

export function summarizeInvitations(
  invitations: readonly AdminRow[],
  consentedContactCount: number | null,
): InvitationSummary {
  let assignedSeats = 0;
  let confirmedSeats = 0;
  let hasAssignedSeats = true;
  let hasConfirmedSeats = true;
  let confirmed = 0;
  let pending = 0;
  let declined = 0;

  for (const invitation of invitations) {
    const status = textField(invitation, 'status');
    if (status !== 'pending' && status !== 'confirmed' && status !== 'declined') {
      throw new Error('Una invitación tiene un estado inesperado.');
    }
    const maxSeats = integerField(invitation, 'max_seats', 'maxSeats');
    const attendingSeats = integerField(invitation, 'attending_seats', 'attendingSeats');

    if (maxSeats === null) hasAssignedSeats = false;
    else assignedSeats += maxSeats;

    if (status === 'confirmed') {
      confirmed += 1;
      if (attendingSeats === null) hasConfirmedSeats = false;
      else confirmedSeats += attendingSeats;
    } else if (status === 'pending') {
      pending += 1;
    } else if (status === 'declined') {
      declined += 1;
    }
  }

  return {
    invitations: invitations.length,
    assignedSeats: hasAssignedSeats ? assignedSeats : null,
    confirmedSeats: hasConfirmedSeats ? confirmedSeats : null,
    confirmed,
    pending,
    declined,
    consentedContacts: consentedContactCount,
  };
}

export const ADMIN_DEMO_DATA = {
  invitations: [
    {
      invitation_id: 'demo-invitation-001',
      display_name: 'Grupo de demostración A',
      status: 'confirmed',
      max_seats: 2,
      attending_seats: 2,
      responded_at: '2026-12-01T16:00:00.000Z',
      token_active: true,
      token_generation: 1,
      archived_at: null,
    },
    {
      invitation_id: 'demo-invitation-002',
      display_name: 'Grupo de demostración B',
      status: 'pending',
      max_seats: 4,
      attending_seats: null,
      responded_at: null,
      token_active: true,
      token_generation: 1,
      archived_at: null,
    },
    {
      invitation_id: 'demo-invitation-003',
      display_name: 'Grupo de demostración C',
      status: 'declined',
      max_seats: 1,
      attending_seats: 0,
      responded_at: '2026-12-02T16:00:00.000Z',
      token_active: false,
      token_generation: 1,
      archived_at: null,
    },
  ],
  letters: [
    {
      letter_id: 'demo-letter-001',
      invitation_id: 'demo-invitation-001',
      author_name: 'Remitente de demostración',
      title: 'Dedicatoria de ejemplo',
      message: 'Contenido ficticio para previsualizar la bandeja privada.',
      created_at: '2026-12-03T18:30:00.000Z',
    },
  ],
  songs: [
    {
      song_id: 'demo-song-001',
      invitation_id: 'demo-invitation-001',
      submitted_by: 'Invitado de demostración',
      song_title: 'Canción de ejemplo',
      artist: 'Artista ficticio',
      spotify_url: null,
      dedication: 'Recomendación de prueba.',
      created_at: '2026-12-03T18:45:00.000Z',
    },
  ],
  contacts: [
    {
      invitation_id: 'demo-invitation-001',
      display_name: 'Grupo de demostración A',
      email: 'demo@example.invalid',
      phone: '0000000000',
      consent_at: '2026-12-01T16:00:00.000Z',
      consent_version: 'demo-v1',
    },
  ],
  audit: [
    {
      audit_id: 'demo-audit-001',
      actor_user_id: 'demo-admin',
      action: 'invitation.created',
      invitation_id: 'demo-invitation-001',
      reason: null,
      details: { mode: 'demo' },
      created_at: '2026-12-01T15:00:00.000Z',
    },
  ],
} satisfies Record<string, AdminRow[]>;

export function formatAdminDate(value: unknown): string {
  if (typeof value !== 'string' || !value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('es-CO', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
}
