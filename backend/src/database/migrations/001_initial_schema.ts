
export const initialSchema = {
  id: "001_initial_schema",

  up: `
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      email VARCHAR(255) NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name VARCHAR(120),
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS devices (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_name VARCHAR(120) NOT NULL,
      device_code VARCHAR(64) NOT NULL UNIQUE,
      platform VARCHAR(40) NOT NULL DEFAULT 'android',
      app_version VARCHAR(40),
      is_paired BOOLEAN NOT NULL DEFAULT FALSE,
      is_online BOOLEAN NOT NULL DEFAULT FALSE,
      last_seen_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_devices_user_id
      ON devices(user_id);

    CREATE INDEX IF NOT EXISTS idx_devices_online
      ON devices(user_id, is_online);

    CREATE TABLE IF NOT EXISTS pairing_sessions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_id UUID REFERENCES devices(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'expired', 'cancelled')),
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      approved_at TIMESTAMPTZ
    );

    CREATE INDEX IF NOT EXISTS idx_pairing_sessions_user
      ON pairing_sessions(user_id);

    CREATE INDEX IF NOT EXISTS idx_pairing_sessions_expiry
      ON pairing_sessions(expires_at);

    CREATE TABLE IF NOT EXISTS device_permissions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
      permission_name VARCHAR(80) NOT NULL,
      is_granted BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(device_id, permission_name)
    );

    CREATE TABLE IF NOT EXISTS device_status (
      device_id UUID PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
      battery_level SMALLINT CHECK (
        battery_level IS NULL OR battery_level BETWEEN 0 AND 100
      ),
      charging BOOLEAN,
      network_type VARCHAR(30),
      app_version VARCHAR(40),
      last_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_id UUID REFERENCES devices(id) ON DELETE SET NULL,
      event_type VARCHAR(80) NOT NULL,
      description TEXT,
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_activity_user_created
      ON activity_logs(user_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_activity_device_created
      ON activity_logs(device_id, created_at DESC);
  `,

  down: `
    DROP TABLE IF EXISTS activity_logs;
    DROP TABLE IF EXISTS device_status;
    DROP TABLE IF EXISTS device_permissions;
    DROP TABLE IF EXISTS pairing_sessions;
    DROP TABLE IF EXISTS devices;
    DROP TABLE IF EXISTS users;
  `
};
