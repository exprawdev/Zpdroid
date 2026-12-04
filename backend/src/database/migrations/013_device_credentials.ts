
export const deviceCredentialsSchema = {
  id: "013_device_credentials",

  up: `
    -- DEVICE AUTHENTICATION CREDENTIALS
    -- Backend menyimpan hash, bukan token asli.

    CREATE TABLE IF NOT EXISTS device_credentials (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      device_id UUID NOT NULL UNIQUE
        REFERENCES devices(id) ON DELETE CASCADE,

      credential_hash CHAR(64) NOT NULL UNIQUE,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

      last_used_at TIMESTAMPTZ,

      expires_at TIMESTAMPTZ,

      revoked_at TIMESTAMPTZ,

      revoked_reason VARCHAR(120),

      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_device_credentials_device
      ON device_credentials(device_id);

    CREATE INDEX IF NOT EXISTS idx_device_credentials_active
      ON device_credentials(credential_hash)
      WHERE revoked_at IS NULL;
  `,

  down: `
    DROP TABLE IF EXISTS device_credentials;
  `
};
