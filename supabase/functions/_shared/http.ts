import { HttpError, isJsonObject, type JsonObject } from './validation.ts';

const BASE_HEADERS = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  Vary: 'Origin',
};

export type EdgeHandler = (request: Request) => Promise<Response>;

function allowedOrigins(): Set<string> {
  const configured = Deno.env.get('EDGE_ALLOWED_ORIGINS') ?? '';
  const origins = configured.split(',').map((entry) => entry.trim()).filter(Boolean);
  const normalized = new Set<string>();

  for (const origin of origins) {
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new HttpError(503, 'server_not_configured', 'El servicio no está configurado.');
    }
    if (
      parsed.origin !== origin
      || (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1')
    ) {
      throw new HttpError(503, 'server_not_configured', 'El servicio no está configurado.');
    }
    normalized.add(origin);
  }

  return normalized;
}

function corsHeaders(request: Request): Headers {
  const headers = new Headers(BASE_HEADERS);
  const origin = request.headers.get('origin');
  if (!origin) return headers;

  let requestOrigin: string;
  try {
    requestOrigin = new URL(origin).origin;
  } catch {
    throw new HttpError(403, 'origin_not_allowed', 'Origen no autorizado.');
  }

  if (origin !== requestOrigin || !allowedOrigins().has(requestOrigin)) {
    throw new HttpError(403, 'origin_not_allowed', 'Origen no autorizado.');
  }

  headers.set('Access-Control-Allow-Origin', requestOrigin);
  headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type, x-client-info');
  headers.set('Access-Control-Max-Age', '600');
  return headers;
}

export function jsonResponse(
  body: unknown,
  status = 200,
  headers = new Headers(),
): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Content-Type', 'application/json; charset=utf-8');
  for (const [key, value] of Object.entries(BASE_HEADERS)) {
    responseHeaders.set(key, value);
  }
  return new Response(JSON.stringify(body), { status, headers: responseHeaders });
}

export function serve(handler: EdgeHandler): (request: Request) => Promise<Response> {
  return async (request) => {
    let headers = new Headers(BASE_HEADERS);
    try {
      headers = corsHeaders(request);
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers });
      }
      if (request.method !== 'POST') {
        throw new HttpError(405, 'method_not_allowed', 'Método no permitido.');
      }
      const response = await handler(request);
      const responseHeaders = new Headers(response.headers);
      for (const [key, value] of headers) responseHeaders.set(key, value);
      for (const [key, value] of Object.entries(BASE_HEADERS)) responseHeaders.set(key, value);
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
      });
    } catch (error) {
      if (error instanceof HttpError) {
        const errorHeaders = new Headers(headers);
        if (error.retryAfterSeconds) {
          errorHeaders.set('Retry-After', String(error.retryAfterSeconds));
        }
        return jsonResponse(
          { error: { code: error.code, message: error.message } },
          error.status,
          errorHeaders,
        );
      }
      console.error('edge_request_failed', {
        errorType: error instanceof Error ? error.name : 'unknown',
      });
      return jsonResponse(
        { error: { code: 'internal_error', message: 'No fue posible completar la solicitud.' } },
        500,
        headers,
      );
    }
  };
}

export async function readJsonBody(
  request: Request,
  maxBytes = 16 * 1024,
): Promise<JsonObject> {
  const contentType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    throw new HttpError(415, 'unsupported_media_type', 'Se requiere una solicitud JSON.');
  }

  const contentLength = request.headers.get('content-length');
  if (contentLength && Number(contentLength) > maxBytes) {
    throw new HttpError(413, 'request_too_large', 'La solicitud supera el tamaño permitido.');
  }
  if (!request.body) {
    throw new HttpError(400, 'invalid_request', 'La solicitud está vacía.');
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new HttpError(413, 'request_too_large', 'La solicitud supera el tamaño permitido.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  let parsed: unknown;
  try {
    const bytes = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new HttpError(400, 'invalid_request', 'El cuerpo JSON no es válido.');
  }

  if (!isJsonObject(parsed)) {
    throw new HttpError(400, 'invalid_request', 'El cuerpo JSON debe ser un objeto.');
  }
  return parsed;
}
