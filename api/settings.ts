import type { ServerResponse } from 'node:http';
import type { BusinessSettings } from '../src/types/domain.ts';
import {
  getSettings,
  importStateToTables,
  isDatabaseConfigured,
  loadAllTablesAsState,
  resetAllTables,
  upsertSettings,
} from './_lib/db.ts';
import { type ApiRequest, getQueryParams, readJsonBody, sendJson } from './_lib/http.ts';
import { validateWorkspaceState } from './_lib/validate.ts';

export default async function handler(req: ApiRequest, res: ServerResponse): Promise<void> {
  if (!isDatabaseConfigured()) {
    sendJson(res, 200, { configured: false });
    return;
  }

  try {
    const params = getQueryParams(req);

    if (req.method === 'GET') {
      if (params.get('action') === 'export') {
        const state = await loadAllTablesAsState();
        sendJson(res, 200, { configured: true, data: state });
        return;
      }
      const settings = await getSettings();
      sendJson(res, 200, { configured: true, settings });
      return;
    }

    if (req.method === 'PUT') {
      const bodyResult = await readJsonBody(req);
      if (!bodyResult.ok) {
        sendJson(res, bodyResult.status, { error: bodyResult.error });
        return;
      }
      const current = await getSettings();
      const partial = bodyResult.data as Partial<BusinessSettings>;
      const merged: BusinessSettings = {
        ...current,
        ...partial,
        currency: 'PKR',
      };
      const saved = await upsertSettings(merged);
      sendJson(res, 200, { configured: true, settings: saved });
      return;
    }

    if (req.method === 'POST') {
      const bodyResult = await readJsonBody(req);
      if (!bodyResult.ok) {
        sendJson(res, bodyResult.status, { error: bodyResult.error });
        return;
      }
      const body = bodyResult.data as Record<string, unknown>;
      if (body.action === 'reset') {
        await resetAllTables();
        const settings = await getSettings();
        sendJson(res, 200, { configured: true, reset: true, settings });
        return;
      }
      if (body.action === 'import') {
        const validation = validateWorkspaceState(body.state);
        if (!validation.ok) {
          sendJson(res, 400, { error: validation.error });
          return;
        }
        await importStateToTables(validation.state);
        sendJson(res, 200, { configured: true, imported: true });
        return;
      }
      sendJson(res, 400, { error: 'Unsupported action.' });
      return;
    }

    res.setHeader('Allow', 'GET, PUT, POST');
    sendJson(res, 405, { error: 'Method not allowed.' });
  } catch (err) {
    console.error('/api/settings error:', err);
    sendJson(res, 500, { error: 'Settings operation failed.' });
  }
}
