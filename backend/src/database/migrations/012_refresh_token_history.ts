
export const refreshTokenHistorySchema = {
  id: "012_refresh_token_history",

  up: `
    CREATE TABLE IF NOT EXISTS auth_refresh_tokens (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      session_id UUID NOT NULL
        REFERENCES auth_sessions(id) ON DELETE CASCADE,

      token_hash CHAR(64) NOT NULL UNIQUE,

      issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

      consumed_at TIMESTAMPTZ,

      expires_at TIMESTAMPTZ NOT NULL,

      CHECK (
        consumed_at IS NULL
        OR consumed_at >= issued_at
      )
    );

    CREATE INDEX IF NOT EXISTS idx_auth_refresh_tokens_session
      ON auth_refresh_tokens(session_id, issued_at DESC);

    CREATE INDEX IF NOT EXISTS idx_auth_refresh_tokens_expiry
      ON auth_refresh_tokens(expires_at);

    CREATE INDEX IF NOT EXISTS idx_auth_refresh_tokens_consumed
      ON auth_refresh_tokens(session_id, consumed_at)
      WHERE consumed_at IS NOT NULL;
  `,

  down: `
    DROP TABLE IF EXISTS auth_refresh_tokens;
  `
};
