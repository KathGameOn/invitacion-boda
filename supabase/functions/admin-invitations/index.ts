import {
  actorParameters,
  adminRpc,
  asRows,
  readAdminRequest,
  requireUuid,
} from '../_shared/admin.ts';
import { jsonResponse, serve } from '../_shared/http.ts';
import {
  assertExactKeys,
  HttpError,
  optionalString,
  requireInteger,
  requireString,
  validateAuditReason,
} from '../_shared/validation.ts';

const BODY_KEYS = [
  'action',
  'invitationId',
  'displayName',
  'maxSeats',
  'status',
  'attendingSeats',
  'rsvpNote',
  'reason',
  'search',
  'limit',
  'offset',
] as const;

function readAction(value: unknown): string {
  return requireString(value, 'action', 1, 32);
}

function requireInvitationResult(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new HttpError(500, 'invalid_server_response', 'No fue posible completar la solicitud.');
  }
  return value as Record<string, unknown>;
}

Deno.serve(serve(async (request) => {
  const { admin, service, body } = await readAdminRequest(request, BODY_KEYS, ['action']);
  const action = readAction(body.action);
  const actor = actorParameters(admin);

  if (action === 'create') {
    assertExactKeys(body, ['action', 'displayName', 'maxSeats'], ['action', 'displayName', 'maxSeats']);
    const result = requireInvitationResult(await adminRpc<unknown>(
      service,
      'admin_create_invitation',
      {
        ...actor,
        p_display_name: requireString(body.displayName, 'displayName', 2, 120),
        p_max_seats: requireInteger(body.maxSeats, 'maxSeats', 1, Number.MAX_SAFE_INTEGER),
      },
    ));
    if (
      typeof result.invitation_id !== 'string'
      || typeof result.token !== 'string'
      || typeof result.display_name !== 'string'
      || typeof result.max_seats !== 'number'
    ) {
      throw new HttpError(500, 'invalid_server_response', 'No fue posible crear la invitación.');
    }
    return jsonResponse({
      invitationId: result.invitation_id,
      token: result.token,
      displayName: result.display_name,
      maxSeats: result.max_seats,
    });
  }

  if (action === 'update') {
    assertExactKeys(body, ['action', 'invitationId', 'displayName', 'maxSeats'], [
      'action',
      'invitationId',
      'displayName',
      'maxSeats',
    ]);
    const result = await adminRpc<unknown>(service, 'admin_update_invitation', {
      ...actor,
      p_invitation_id: requireUuid(body.invitationId, 'invitationId'),
      p_display_name: requireString(body.displayName, 'displayName', 2, 120),
      p_max_seats: requireInteger(body.maxSeats, 'maxSeats', 1, Number.MAX_SAFE_INTEGER),
    });
    return jsonResponse(result);
  }

  if (action === 'correct-rsvp') {
    assertExactKeys(body, [
      'action',
      'invitationId',
      'status',
      'attendingSeats',
      'rsvpNote',
      'reason',
    ], ['action', 'invitationId', 'status', 'reason']);
    const status = requireString(body.status, 'status', 1, 16);
    if (status !== 'confirmed' && status !== 'declined') {
      throw new HttpError(400, 'invalid_request', 'El estado de respuesta no es válido.');
    }
    const result = await adminRpc<unknown>(service, 'admin_correct_invitation_rsvp', {
      ...actor,
      p_invitation_id: requireUuid(body.invitationId, 'invitationId'),
      p_status: status,
      p_attending_seats: status === 'confirmed'
        ? requireInteger(body.attendingSeats, 'attendingSeats', 1, Number.MAX_SAFE_INTEGER)
        : null,
      p_rsvp_note: optionalString(body.rsvpNote, 'rsvpNote', 500),
      p_reason: validateAuditReason(body.reason),
    });
    return jsonResponse(result);
  }

  if (action === 'regenerate-token' || action === 'revoke-token') {
    assertExactKeys(body, ['action', 'invitationId'], ['action', 'invitationId']);
    const invitationId = requireUuid(body.invitationId, 'invitationId');
    const result = requireInvitationResult(await adminRpc<unknown>(
      service,
      action === 'regenerate-token'
        ? 'admin_regenerate_invitation_token'
        : 'admin_revoke_invitation_token',
      { ...actor, p_invitation_id: invitationId },
    ));
    if (action === 'revoke-token') return jsonResponse({ revoked: result.revoked === true });
    if (typeof result.token !== 'string' || typeof result.token_generation !== 'number') {
      throw new HttpError(500, 'invalid_server_response', 'No fue posible regenerar el enlace.');
    }
    return jsonResponse({
      token: result.token,
      tokenGeneration: result.token_generation,
    });
  }

  if (action === 'archive') {
    assertExactKeys(body, ['action', 'invitationId', 'reason'], [
      'action',
      'invitationId',
      'reason',
    ]);
    const result = await adminRpc<unknown>(service, 'admin_archive_invitation', {
      ...actor,
      p_invitation_id: requireUuid(body.invitationId, 'invitationId'),
      p_reason: validateAuditReason(body.reason),
    });
    return jsonResponse(result);
  }

  if (action === 'list') {
    assertExactKeys(body, ['action', 'status', 'search', 'limit', 'offset'], ['action']);
    const status = body.status === undefined || body.status === null
      ? null
      : requireString(body.status, 'status', 1, 16);
    if (status !== null && !['pending', 'confirmed', 'declined'].includes(status)) {
      throw new HttpError(400, 'invalid_request', 'El filtro de estado no es válido.');
    }
    const search = optionalString(body.search, 'search', 120);
    const limit = body.limit === undefined ? 50 : requireInteger(body.limit, 'limit', 1, 100);
    const offset = body.offset === undefined ? 0 : requireInteger(body.offset, 'offset', 0, 1_000_000);
    const rows = asRows(await adminRpc<unknown>(
      service,
      'admin_list_invitations',
      {
        ...actor,
        p_status: status,
        p_search: search,
        p_limit: limit,
        p_offset: offset,
      },
    ));
    return jsonResponse({
      invitations: rows.map((row) => ({
        invitationId: row.invitation_id,
        displayName: row.display_name,
        status: row.status,
        maxSeats: row.max_seats,
        attendingSeats: row.attending_seats,
        respondedAt: row.responded_at,
        tokenActive: row.token_active,
        tokenGeneration: row.token_generation,
        archivedAt: row.archived_at,
      })),
    });
  }

  throw new HttpError(400, 'invalid_action', 'La operación administrativa no es válida.');
}));
