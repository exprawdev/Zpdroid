
export const deviceCommandsSchema = {
  id: "008_device_commands",

  up: `
    -- DEVICE COMMAND QUEUE
    CREATE TABLE IF NOT EXISTS device_commands (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      user_id UUID NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

      device_id UUID NOT NULL
        REFERENCES devices(id) ON DELETE CASCADE,

      command_type VARCHAR(60) NOT NULL
        CHECK (
          command_type IN (
            'refresh_status',
            'sync_permissions',
            'request_location',
            'start_camera_session',
            'stop_camera_session',
            'start_audio_session',
            'stop_audio_session',
            'start_screen_session',
            'stop_screen_session',
            'send_shared_text',
            'create_dump',
            'cancel_operation'
          )
        ),

      payload JSONB NOT NULL DEFAULT '{}'::jsonb,

      command_status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (
          command_status IN (
            'pending',
            'sent',
            'acknowledged',
            'running',
            'completed',
            'failed',
            'cancelled',
            'expired'
          )
        ),

      requires_consent BOOLEAN NOT NULL DEFAULT FALSE,

      consent_type VARCHAR(40)
        CHECK (
          consent_type IS NULL
          OR consent_type IN (
            'location',
            'camera',
            'microphone',
            'screen_share',
            'shared_text'
          )
        ),

      requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      sent_at TIMESTAMPTZ,
      acknowledged_at TIMESTAMPTZ,
      started_at TIMESTAMPTZ,
      completed_at TIMESTAMPTZ,

      expires_at TIMESTAMPTZ NOT NULL,

      retry_count SMALLINT NOT NULL DEFAULT 0
        CHECK (retry_count >= 0),

      max_retries SMALLINT NOT NULL DEFAULT 3
        CHECK (max_retries BETWEEN 0 AND 10),

      error_code VARCHAR(80),
      error_message TEXT,

      CHECK (
        NOT requires_consent
        OR consent_type IS NOT NULL
      )
    );

    CREATE INDEX IF NOT EXISTS idx_device_commands_device
      ON device_commands(device_id, requested_at DESC);

    CREATE INDEX IF NOT EXISTS idx_device_commands_user
      ON device_commands(user_id, requested_at DESC);

    CREATE INDEX IF NOT EXISTS idx_device_commands_pending
      ON device_commands(command_status, expires_at)
      WHERE command_status IN ('pending', 'sent', 'acknowledged');

    CREATE INDEX IF NOT EXISTS idx_device_commands_expiry
      ON device_commands(expires_at);


    -- COMMAND EXECUTION HISTORY
    CREATE TABLE IF NOT EXISTS device_command_events (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      command_id UUID NOT NULL
        REFERENCES device_commands(id) ON DELETE CASCADE,

      device_id UUID NOT NULL
        REFERENCES devices(id) ON DELETE CASCADE,

      event_type VARCHAR(40) NOT NULL
        CHECK (
          event_type IN (
            'created',
            'sent',
            'acknowledged',
            'started',
            'progress',
            'completed',
            'failed',
            'cancelled',
            'expired',
            'retry'
          )
        ),

      event_message TEXT,
      event_data JSONB NOT NULL DEFAULT '{}'::jsonb,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_command_events_command
      ON device_command_events(command_id, created_at ASC);

    CREATE INDEX IF NOT EXISTS idx_command_events_device
      ON device_command_events(device_id, created_at DESC);


    -- COMMAND APPROVALS
    CREATE TABLE IF NOT EXISTS device_command_approvals (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      command_id UUID NOT NULL
        REFERENCES device_commands(id) ON DELETE CASCADE,

      consent_id UUID
        REFERENCES device_consents(id) ON DELETE SET NULL,

      approval_status VARCHAR(20) NOT NULL
        CHECK (
          approval_status IN (
            'approved',
            'denied',
            'revoked',
            'expired'
          )
        ),

      approved_at TIMESTAMPTZ,
      expires_at TIMESTAMPTZ NOT NULL,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_command_approvals_command
      ON device_command_approvals(command_id);

    CREATE INDEX IF NOT EXISTS idx_command_approvals_expiry
      ON device_command_approvals(expires_at);
  `,

  down: `
    DROP TABLE IF EXISTS device_command_approvals;
    DROP TABLE IF EXISTS device_command_events;
    DROP TABLE IF EXISTS device_commands;
  `
};
