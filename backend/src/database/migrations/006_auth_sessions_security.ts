
export const authSessionsSecuritySchema = {
  id: "006_auth_sessions_security",

  up: `
    -- AUTHENTICATION SESSIONS
    CREATE TABLE IF NOT EXISTS auth_sessions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      user_id UUID NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

      refresh_token_hash CHAR(64) NOT NULL UNIQUE,

      device_name VARCHAR(150),
      device_fingerprint_hash CHAR(64),

      ip_address INET,
      user_agent TEXT,

      expires_at TIMESTAMPTZ NOT NULL,
      last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

      revoked_at TIMESTAMPTZ,
      revoke_reason VARCHAR(100),

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

      CHECK (
        revoked_at IS NULL
        OR revoked_at >= created_at
      )
    );

    CREATE INDEX IF NOT EXISTS idx_auth_sessions_user
      ON auth_sessions(user_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_auth_sessions_expiry
      ON auth_sessions(expires_at);

    CREATE INDEX IF NOT EXISTS idx_auth_sessions_active
      ON auth_sessions(user_id, expires_at)
      WHERE revoked_at IS NULL;


    -- LOGIN HISTORY
    CREATE TABLE IF NOT EXISTS login_history (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      user_id UUID
        REFERENCES users(id) ON DELETE SET NULL,

      email_attempted VARCHAR(255),

      ip_address INET,
      user_agent TEXT,

      login_status VARCHAR(20) NOT NULL
        CHECK (
          login_status IN (
            'success',
            'failed',
            'blocked',
            'revoked'
          )
        ),

      failure_reason VARCHAR(100),

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_login_history_user
      ON login_history(user_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_login_history_ip
      ON login_history(ip_address, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_login_history_status
      ON login_history(login_status, created_at DESC);


    -- LOGIN ATTEMPT PROTECTION
    CREATE TABLE IF NOT EXISTS login_attempts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      identifier_hash CHAR(64) NOT NULL,
      ip_address INET,

      failed_attempts INTEGER NOT NULL DEFAULT 0
        CHECK (failed_attempts >= 0),

      first_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

      locked_until TIMESTAMPTZ,

      UNIQUE(identifier_hash, ip_address)
    );

    CREATE INDEX IF NOT EXISTS idx_login_attempts_locked
      ON login_attempts(locked_until)
      WHERE locked_until IS NOT NULL;


    -- TOKEN REVOCATION
    CREATE TABLE IF NOT EXISTS revoked_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      token_hash CHAR(64) NOT NULL UNIQUE,

      user_id UUID
        REFERENCES users(id) ON DELETE CASCADE,

      expires_at TIMESTAMPTZ NOT NULL,

      revoked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

      reason VARCHAR(100)
    );

    CREATE INDEX IF NOT EXISTS idx_revoked_tokens_hash
      ON revoked_tokens(token_hash);

    CREATE INDEX IF NOT EXISTS idx_revoked_tokens_expiry
      ON revoked_tokens(expires_at);


    -- PASSWORD RESET REQUESTS
    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      user_id UUID NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

      token_hash CHAR(64) NOT NULL UNIQUE,

      expires_at TIMESTAMPTZ NOT NULL,

      used_at TIMESTAMPTZ,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_password_reset_user
      ON password_reset_tokens(user_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_password_reset_expiry
      ON password_reset_tokens(expires_at);
  `,

  down: `
    DROP TABLE IF EXISTS password_reset_tokens;
    DROP TABLE IF EXISTS revoked_tokens;
    DROP TABLE IF EXISTS login_attempts;
    DROP TABLE IF EXISTS login_history;
    DROP TABLE IF EXISTS auth_sessions;
  `
};
