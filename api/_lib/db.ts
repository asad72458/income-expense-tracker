import { neon } from '@neondatabase/serverless';
import type { AppState } from '../../src/types/domain.ts';
import { sanitizeWorkspaceKey } from './validate.ts';

let schemaReadyPromise: Promise<void> | null = null;

function getDatabaseUrl(): string | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  if (!url.startsWith('postgres://') && !url.startsWith('postgresql://')) {
    return null;
  }
  return url;
}

export function isDatabaseConfigured(): boolean {
  return getDatabaseUrl() !== null;
}

function getSqlClient() {
  const url = getDatabaseUrl();
  if (!url) {
    throw new Error('DATABASE_URL is not configured.');
  }
  return neon(url);
}

export async function ensureSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    const sql = getSqlClient();
    schemaReadyPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS workspace_state (
          workspace_key TEXT PRIMARY KEY,
          state_json JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
}

export async function loadWorkspaceState(
  rawKey = 'default',
): Promise<{ data: AppState | null; updatedAt: string | null }> {
  await ensureSchema();
  const sql = getSqlClient();
  const workspaceKey = sanitizeWorkspaceKey(rawKey);
  const rows = await sql`
    SELECT state_json, updated_at
    FROM workspace_state
    WHERE workspace_key = ${workspaceKey}
    LIMIT 1
  `;

  if (!rows.length) {
    return { data: null, updatedAt: null };
  }

  const row = rows[0] as { state_json: AppState; updated_at: string | Date };
  const updatedAt =
    row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at);
  return { data: row.state_json, updatedAt };
}

export async function saveWorkspaceState(
  state: AppState,
  rawKey = 'default',
): Promise<{ updatedAt: string }> {
  await ensureSchema();
  const sql = getSqlClient();
  const workspaceKey = sanitizeWorkspaceKey(rawKey);
  const serialized = JSON.stringify(state);

  const rows = await sql`
    INSERT INTO workspace_state (workspace_key, state_json, updated_at)
    VALUES (${workspaceKey}, ${serialized}::jsonb, NOW())
    ON CONFLICT (workspace_key)
    DO UPDATE SET state_json = EXCLUDED.state_json, updated_at = NOW()
    RETURNING updated_at
  `;

  const row = rows[0] as { updated_at: string | Date } | undefined;
  const updatedAt =
    row?.updated_at instanceof Date
      ? row.updated_at.toISOString()
      : String(row?.updated_at || new Date().toISOString());

  return { updatedAt };
}

export async function pingDatabase(): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  const sql = getSqlClient();
  await sql`SELECT 1 AS ok`;
  return true;
}
