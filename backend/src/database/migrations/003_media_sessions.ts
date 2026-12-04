
export const mediaSessionsSchema = {
  id: "003_media_sessions",

  up: `
    CREATE TABLE IF NOT EXISTS camera_sessions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

      status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'active', 'ended', 'rejected', 'failed')),

      consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
      consented_at TIMESTAMPTZ,

      started_at TIMESTAMPTZ,
      ended_at TIMESTAMPTZ,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_camera_sessions_device
      ON camera_sessions(device_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS audio_sessions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

      status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'active', 'ended', 'rejected', 'failed')),

      consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
      consented_at TIMESTAMPTZ,

      started_at TIMESTAMPTZ,
      ended_at TIMESTAMPTZ,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_audio_sessions_device
      ON audio_sessions(device_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS screen_sessions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

      status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'active', 'ended', 'rejected', 'failed')),

      consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
      consented_at TIMESTAMPTZ,

      started_at TIMESTAMPTZ,
      ended_at TIMESTAMPTZ,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_screen_sessions_device
      ON screen_sessions(device_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS media_sessions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

      media_type VARCHAR(20) NOT NULL
        CHECK (media_type IN ('camera', 'audio', 'screen')),

      session_id UUID NOT NULL,
      stream_status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (stream_status IN ('pending', 'active', 'ended', 'failed')),

      hls_enabled BOOLEAN NOT NULL DEFAULT FALSE,
      stream_started_at TIMESTAMPTZ,
      stream_ended_at TIMESTAMPTZ,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_media_sessions_device
      ON media_sessions(device_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_media_sessions_status
      ON media_sessions(stream_status, created_at DESC);

    CREATE TABLE IF NOT EXISTS media_consents (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id UUID NOT NULL,
      device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,

      media_type VARCHAR(20) NOT NULL
        CHECK (media_type IN ('camera', 'audio', 'screen')),

      consent_granted BOOLEAN NOT NULL,
      consented_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      revoked_at TIMESTAMPTZ,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_media_consents_device
      ON media_consents(device_id, created_at DESC);
  `,

  down: `
    DROP TABLE IF EXISTS media_consents;
    DROP TABLE IF EXISTS media_sessions;
    DROP TABLE IF EXISTS screen_sessions;
    DROP TABLE IF EXISTS audio_sessions;
    DROP TABLE IF EXISTS camera_sessions;
  `
};
