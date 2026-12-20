-- Biryani House Shop & Catering Management System
-- Neon PostgreSQL Schema
-- This table is also created automatically on first API request by api/_lib/db.ts.

CREATE TABLE IF NOT EXISTS workspace_state (
  workspace_key TEXT PRIMARY KEY,
  state_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workspace_state_updated_at
  ON workspace_state (updated_at DESC);
