import type { IncomingMessage, ServerResponse } from 'node:http';
import { isDatabaseConfigured, loadWorkspaceState, saveWorkspaceState } from './_lib/db.ts';
import { MAX_WORKSPACE_BYTES, validateWorkspaceState } from './_lib/validate.ts';

type ApiRequest = IncomingMessage & { body?: unknown };

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: ApiRequest): Promise<{ ok: true; data: unknown } | { ok: false; status: number; error: string }> {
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

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  if (req.method === 'GET') {
    if (!isDatabaseConfigured()) {
      sendJson(res, 200, { configured: false, data: null, updatedAt: null });
      return;
    }

    try {
      const result = await loadWorkspaceState('default');
      sendJson(res, 200, {
        configured: true,
        data: result.data,
        updatedAt: result.updatedAt,
      });
    } catch (err) {
      console.error('Failed to load workspace state from Neon:', err);
      sendJson(res, 500, { error: 'Unable to load workspace data.' });
    }
    return;
  }

  if (req.method === 'PUT') {
    if (!isDatabaseConfigured()) {
      sendJson(res, 200, { configured: false, saved: false });
      return;
    }

    const bodyResult = await readJsonBody(req);
    if (!bodyResult.ok) {
      sendJson(res, bodyResult.status, { error: bodyResult.error });
      return;
    }

    const validation = validateWorkspaceState(bodyResult.data);
    if (!validation.ok) {
      sendJson(res, 400, { error: validation.error });
      return;
    }

    try {
      const saved = await saveWorkspaceState(validation.state, 'default');
      sendJson(res, 200, {
        configured: true,
        saved: true,
        updatedAt: saved.updatedAt,
      });
    } catch (err) {
      console.error('Failed to save workspace state to Neon:', err);
      sendJson(res, 500, { error: 'Unable to save workspace data.' });
    }
    return;
  }

  res.setHeader('Allow', 'GET, PUT');
  sendJson(res, 405, { error: 'Method not allowed.' });
}
