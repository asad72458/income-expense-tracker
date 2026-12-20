import type { IncomingMessage, ServerResponse } from 'node:http';
import { isDatabaseConfigured, pingDatabase } from './_lib/db.ts';

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  if (!isDatabaseConfigured()) {
    sendJson(res, 200, { ok: true, database: 'unconfigured' });
    return;
  }

  try {
    await pingDatabase();
    sendJson(res, 200, { ok: true, database: 'connected' });
  } catch (err) {
    console.error('Neon health check failed:', err);
    sendJson(res, 503, { ok: false, database: 'error' });
  }
}
