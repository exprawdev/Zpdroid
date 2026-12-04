
export const dumpSystemSchema = {
  id: "004_dump_system",

  up: `
    -- DUMP REPORTS
    CREATE TABLE IF NOT EXISTS dump_reports (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      user_id UUID NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

      device_id UUID NOT NULL
        REFERENCES devices(id) ON DELETE CASCADE,

      report_name VARCHAR(180) NOT NULL,

      report_type VARCHAR(40) NOT NULL DEFAULT 'diagnostic'
        CHECK (
          report_type IN (
            'diagnostic',
            'application',
            'connection',
            'permission',
            'system'
          )
        ),

      file_name VARCHAR(255) NOT NULL,
      storage_path TEXT NOT NULL,

      mime_type VARCHAR(120) NOT NULL DEFAULT 'application/json',

      file_size_bytes BIGINT NOT NULL
        CHECK (file_size_bytes >= 0),

      hash_algorithm VARCHAR(20) NOT NULL DEFAULT 'sha256'
        CHECK (hash_algorithm = 'sha256'),

      file_hash CHAR(64) NOT NULL,

      status VARCHAR(20) NOT NULL DEFAULT 'uploaded'
        CHECK (
          status IN (
            'pending',
            'uploaded',
            'verified',
            'failed',
            'deleted'
          )
        ),

      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

      error_message TEXT,

      uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      verified_at TIMESTAMPTZ,

      expires_at TIMESTAMPTZ,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_dump_reports_user
      ON dump_reports(user_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_dump_reports_device
      ON dump_reports(device_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_dump_reports_status
      ON dump_reports(status);

    CREATE INDEX IF NOT EXISTS idx_dump_reports_expiry
      ON dump_reports(expires_at);


    -- DUMP EVENT HISTORY
    CREATE TABLE IF NOT EXISTS dump_events (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      dump_id UUID
        REFERENCES dump_reports(id) ON DELETE SET NULL,

      user_id UUID
        REFERENCES users(id) ON DELETE SET NULL,

      device_id UUID
        REFERENCES devices(id) ON DELETE SET NULL,

      event_type VARCHAR(50) NOT NULL
        CHECK (
          event_type IN (
            'created',
            'uploaded',
            'verified',
            'downloaded',
            'failed',
            'deleted',
            'expired'
          )
        ),

      description TEXT,

      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_dump_events_dump
      ON dump_events(dump_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_dump_events_device
      ON dump_events(device_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_dump_events_user
      ON dump_events(user_id, created_at DESC);


    -- DUMP SETTINGS
    CREATE TABLE IF NOT EXISTS dump_settings (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      user_id UUID NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

      device_id UUID
        REFERENCES devices(id) ON DELETE CASCADE,

      enabled BOOLEAN NOT NULL DEFAULT TRUE,

      max_size_mb INTEGER NOT NULL DEFAULT 25
        CHECK (max_size_mb BETWEEN 1 AND 500),

      retention_days INTEGER NOT NULL DEFAULT 30
        CHECK (retention_days BETWEEN 1 AND 365),

      auto_upload BOOLEAN NOT NULL DEFAULT FALSE,

      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

      UNIQUE(user_id, device_id)
    );

    CREATE INDEX IF NOT EXISTS idx_dump_settings_user
      ON dump_settings(user_id);

    CREATE INDEX IF NOT EXISTS idx_dump_settings_device
      ON dump_settings(device_id);
  `,

  down: `
    DROP TABLE IF EXISTS dump_settings;
    DROP TABLE IF EXISTS dump_events;
    DROP TABLE IF EXISTS dump_reports;
  `
};
