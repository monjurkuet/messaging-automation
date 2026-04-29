ALTER TABLE contacts
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'api',
  ADD COLUMN IF NOT EXISTS external_chat_id text;

CREATE UNIQUE INDEX IF NOT EXISTS contacts_source_external_chat_id_idx
  ON contacts (source, external_chat_id)
  WHERE external_chat_id IS NOT NULL;

ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'api',
  ADD COLUMN IF NOT EXISTS external_message_id text,
  ADD COLUMN IF NOT EXISTS sync_run_id uuid,
  ADD COLUMN IF NOT EXISTS ingestion_metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS messages_source_external_message_id_idx
  ON messages (source, external_message_id)
  WHERE external_message_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS web_sync_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL DEFAULT 'whatsapp-web',
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'failed')),
  diagnostics jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS web_sync_checkpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL DEFAULT 'whatsapp-web',
  external_chat_id text NOT NULL,
  last_external_message_id text,
  last_synced_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, external_chat_id)
);
