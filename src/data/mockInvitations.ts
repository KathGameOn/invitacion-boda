import type { InvitationRecord } from '../types/invitation';

/**
 * DATOS EXCLUSIVAMENTE SIMULADOS PARA PRUEBAS LOCALES DE LA FASE 3.
 *
 * - NO representan invitados, respuestas ni cupos reales.
 * - Están aislados en este archivo para ser retirados al conectar Supabase en la Fase 4.
 * - Todas las entradas llevan `isSimulated: true`.
 */
export const MOCK_SEED_INVITATIONS: InvitationRecord[] = [
  {
    id: 'mock-inv-pending',
    token: 'demo-pendiente',
    displayName: 'Familia de Prueba (Pendiente)',
    maxSeats: 4,
    status: 'pending',
    attendingSeats: null,
    rsvpNote: null,
    respondedAt: null,
    contact: {
      email: null,
      phone: null,
      reminderConsent: false,
      reminderConsentAt: null,
    },
    lastLetterSubmittedAt: null,
    lastSongSubmittedAt: null,
    letters: [],
    songs: [],
    isSimulated: true,
  },
  {
    id: 'mock-inv-confirmed',
    token: 'demo-confirmada',
    displayName: 'Familia de Prueba (Confirmada)',
    maxSeats: 3,
    status: 'confirmed',
    attendingSeats: 2,
    rsvpNote: 'Ejemplo de nota registrada en simulación local.',
    respondedAt: '2026-12-20T18:00:00.000Z',
    contact: {
      email: 'ejemplo@dominio-simulado.invalid',
      phone: null,
      reminderConsent: true,
      reminderConsentAt: '2026-12-20T18:00:00.000Z',
    },
    lastLetterSubmittedAt: null,
    lastSongSubmittedAt: null,
    letters: [],
    songs: [],
    isSimulated: true,
  },
  {
    id: 'mock-inv-declined',
    token: 'demo-declinada',
    displayName: 'Familia de Prueba (Declinada)',
    maxSeats: 2,
    status: 'declined',
    attendingSeats: 0,
    rsvpNote: null,
    respondedAt: '2026-12-20T19:00:00.000Z',
    contact: {
      email: null,
      phone: null,
      reminderConsent: false,
      reminderConsentAt: null,
    },
    lastLetterSubmittedAt: null,
    lastSongSubmittedAt: null,
    letters: [],
    songs: [],
    isSimulated: true,
  },
];

export const MOCK_TOKENS_SUMMARY = [
  { token: 'demo-pendiente', label: 'Pendiente (4 cupos)' },
  { token: 'demo-confirmada', label: 'Confirmada (2/3 cupos)' },
  { token: 'demo-declinada', label: 'Declinada (bloqueada)' },
] as const;
