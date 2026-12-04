
export const deviceSecurityAuditSchema = {
  id: "007_device_security_audit",

  up: `
    -- DEVICE CONSENT RECORDS
    CREATE TABLE IF NOT EXISTS device_consents (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      device_id UUID NOT NULL
        REFERENCES devices(id) ON DELETE CASCADE,

      user_id UUID NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

      consent_type VARCHAR(40) NOT NULL
        CHECK (
          consent_type IN (
            'location',
            'camera',
            'microphone',
            'screen_share',
            'notifications',
            'shared_text',
            'background_location'
          )
        ),

      consent_status VARCHAR(20) NOT NULL
        CHECK (
          consent_status IN (
            'granted',
            'denied',
            'revoked'
          )
        ),

      consent_version VARCHAR(30),
      explanation TEXT,

      granted_at TIMESTAMPTZ,
      revoked_at TIMESTAMPTZ,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

      CHECK (
        consent_status <> 'granted'
        OR granted_at IS NOT NULL
      )
    );

    CREATE INDEX IF NOT EXISTS idx_device_consents_device
      ON device_consents(device_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_device_consents_user
      ON device_consents(user_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_device_consents_type
      ON device_consents(device_id, consent_type);


    -- SECURITY AUDIT LOG
    CREATE TABLE IF NOT EXISTS security_audit_logs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      user_id UUID
        REFERENCES users(id) ON DELETE SET NULL,

      device_id UUID
        REFERENCES devices(id) ON DELETE SET NULL,

      event_type VARCHAR(80) NOT NULL,

      event_status VARCHAR(20) NOT NULL DEFAULT 'success'
        CHECK (
          event_status IN (
            'success',
            'failed',
            'blocked',
            'warning'
          )
        ),

      description TEXT,

      ip_address INET,
      user_agent TEXT,

      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_security_audit_user
      ON security_audit_logs(user_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_security_audit_device
      ON security_audit_logs(device_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_security_audit_event
      ON security_audit_logs(event_type, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_security_audit_status
      ON security_audit_logs(event_status, created_at DESC);


    -- DEVICE CONFIGURATION HISTORY
    CREATE TABLE IF NOT EXISTS device_configuration_history (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      device_id UUID NOT NULL
        REFERENCES devices(id) ON DELETE CASCADE,

      user_id UUID
        REFERENCES users(id) ON DELETE SET NULL,

      configuration_key VARCHAR(100) NOT NULL,

      old_value JSONB,
      new_value JSONB,

      change_source VARCHAR(30) NOT NULL DEFAULT 'application'
        CHECK (
          change_source IN (
            'application',
            'user',
            'system',
            'server'
          )
        ),

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_device_config_device
      ON device_configuration_history(device_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_device_config_key
      ON device_configuration_history(configuration_key);


    -- DEVICE SECURITY STATUS
    CREATE TABLE IF NOT EXISTS device_security_status (
      device_id UUID PRIMARY KEY
        REFERENCES devices(id) ON DELETE CASCADE,

      app_integrity_status VARCHAR(20) NOT NULL DEFAULT 'unknown'
        CHECK (
          app_integrity_status IN (
            'unknown',
            'verified',
            'warning',
            'failed'
          )
        ),

      last_security_check TIMESTAMPTZ,

      last_permission_review TIMESTAMPTZ,

      security_notes JSONB NOT NULL DEFAULT '{}'::jsonb,

      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `,

  down: `
    DROP TABLE IF EXISTS device_security_status;
    DROP TABLE IF EXISTS device_configuration_history;
    DROP TABLE IF EXISTS security_audit_logs;
    DROP TABLE IF EXISTS device_consents;
  `
};
