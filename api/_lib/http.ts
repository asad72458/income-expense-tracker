import type { IncomingMessage, ServerResponse } from 'node:http';
import { MAX_WORKSPACE_BYTES } from './validate.ts';

export type ApiRequest = IncomingMessage & { body?: unknown };

export function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export function getQueryParams(req: ApiRequest): URLSearchParams {
  const rawUrl = req.url || '/';
  const qIndex = rawUrl.indexOf('?');
  return new URLSearchParams(qIndex >= 0 ? rawUrl.slice(qIndex + 1) : '');
}

export function parsePageParams(params: URLSearchParams, maxLimit = 10): { page: number; limit: number } {
  const rawPage = Number(params.get('page') || 1);
  const rawLimit = Number(params.get('limit') || maxLimit);
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, maxLimit) : maxLimit;
  return { page, limit };
}

export function paginateArray<T>(
  items: T[],
  page: number,
  limit: number,
): {
  items: T[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
} {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;
  return {
    items: items.slice(start, start + limit),
    pagination: { page: safePage, limit, total, totalPages },
  };
}

export type JsonBodyResult =
  | { ok: true; data: unknown; status?: undefined; error?: undefined }
  | { ok: false; data?: undefined; status: number; error: string };

export async function readJsonBody(req: ApiRequest): Promise<JsonBodyResult> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      try {
        return { ok: true, data: JSON.parse(req.body) };
      } catch {
        return { ok: false, status: 400, error: 'Malformed JSON body.' };
      }
    }
    return { ok: true, data: req.body };
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  return new Promise((resolve) => {
    req.on('data', (chunk: Buffer | string) => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      totalBytes += buf.length;
      if (totalBytes > MAX_WORKSPACE_BYTES + 1024 * 64) {
        req.destroy();
        resolve({ ok: false, status: 413, error: 'Request payload too large.' });
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (!raw.trim()) {
          resolve({ ok: false, status: 400, error: 'Empty request body.' });
          return;
        }
        resolve({ ok: true, data: JSON.parse(raw) });
      } catch {
        resolve({ ok: false, status: 400, error: 'Malformed JSON body.' });
      }
    });

    req.on('error', () => {
      resolve({ ok: false, status: 400, error: 'Unable to read request body.' });
    });
  });
}
