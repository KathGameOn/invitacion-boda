import { jsonResponse, serve } from '../_shared/http.ts';
import { callRpc, pgBytea, readGuestRequest } from '../_shared/guest.ts';
import {
  optionalString,
  requireString,
} from '../_shared/validation.ts';

Deno.serve(serve(async (request) => {
  const { body, service, tokenHash, honeyTrapped } = await readGuestRequest(request, [
    'token',
    'authorName',
    'title',
    'message',
    'website',
  ], ['token', 'authorName', 'message']);

  if (honeyTrapped) {
    return jsonResponse({ submitted: true, created_at: new Date().toISOString() });
  }

  const authorName = requireString(body.authorName, 'authorName', 2, 80);
  const title = optionalString(body.title, 'title', 100);
  const message = requireString(body.message, 'message', 5, 1500);
  const result = await callRpc<unknown>(service, 'submit_invitation_letter', {
    p_token_hash: pgBytea(tokenHash),
    p_author_name: authorName,
    p_title: title,
    p_message: message,
  });
  const row = result as Record<string, unknown> | null;
  if (!row || row.submitted !== true || typeof row.created_at !== 'string') {
    throw new Error('Unexpected letter submission response');
  }

  return jsonResponse({ submitted: true, created_at: row.created_at });
}));
