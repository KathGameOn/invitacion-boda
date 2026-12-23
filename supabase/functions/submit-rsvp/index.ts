import { jsonResponse, serve } from '../_shared/http.ts';
import { callRpc, pgBytea, readGuestRequest } from '../_shared/guest.ts';
import { publicInvitationFromRpc } from '../_shared/public-invitation.ts';
import {
  HttpError,
  optionalString,
  requireBoolean,
  requireInteger,
  requireString,
} from '../_shared/validation.ts';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_PATTERN = /^[+0-9][0-9 ()-]{6,20}$/;

Deno.serve(serve(async (request) => {
  const { body, service, tokenHash } = await readGuestRequest(request, [
    'token',
    'status',
    'attendingSeats',
    'rsvpNote',
    'email',
    'phone',
    'reminderConsent',
  ], ['token', 'status', 'reminderConsent']);

  const status = requireString(body.status, 'status', 1, 16);
  if (status !== 'confirmed' && status !== 'declined') {
    throw new HttpError(
      400,
      'invalid_request',
      'La respuesta no es válida.',
    );
  }

  const reminderConsent = requireBoolean(body.reminderConsent, 'reminderConsent');
  const rsvpNote = optionalString(body.rsvpNote, 'rsvpNote', 500);
  let email: string | null = null;
  let phone: string | null = null;
  const effectiveConsent = status === 'confirmed' && reminderConsent;

  if (effectiveConsent) {
    email = optionalString(body.email, 'email', 254);
    phone = optionalString(body.phone, 'phone', 32);
    if (
      (email && !EMAIL_PATTERN.test(email))
      || (phone && !PHONE_PATTERN.test(phone))
      || (!email && !phone)
    ) {
      throw new HttpError(
        400,
        'invalid_contact',
        'Los datos de contacto no son válidos.',
      );
    }
  }

  const attendingSeats = status === 'confirmed'
    ? requireInteger(body.attendingSeats, 'attendingSeats', 1, Number.MAX_SAFE_INTEGER)
    : null;

  const result = await callRpc<unknown>(service, 'submit_invitation_rsvp', {
    p_token_hash: pgBytea(tokenHash),
    p_status: status,
    p_attending_seats: attendingSeats,
    p_rsvp_note: rsvpNote,
    p_email: email,
    p_phone: phone,
    p_reminder_consent: effectiveConsent,
    p_consent_version: 'reminders-v1',
  });

  return jsonResponse({ invitation: publicInvitationFromRpc(result) });
}));
