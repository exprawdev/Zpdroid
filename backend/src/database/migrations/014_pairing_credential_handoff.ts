
export const pairingCredentialHandoffSchema = {
  id: "014_pairing_credential_handoff",

  up: `
    ALTER TABLE pairing_sessions
      ADD COLUMN IF NOT EXISTS claim_token_hash CHAR(64),
      ADD COLUMN IF NOT EXISTS credential_issued_at TIMESTAMPTZ;

    CREATE UNIQUE INDEX IF NOT EXISTS
      idx_pairing_sessions_claim_token
      ON pairing_sessions(claim_token_hash)
      WHERE claim_token_hash IS NOT NULL;

    CREATE INDEX IF NOT EXISTS
      idx_pairing_sessions_credential_issued
      ON pairing_sessions(credential_issued_at);
  `,

  down: `
    DROP INDEX IF EXISTS
      idx_pairing_sessions_credential_issued;

    DROP INDEX IF EXISTS
      idx_pairing_sessions_claim_token;

    ALTER TABLE pairing_sessions
      DROP COLUMN IF EXISTS credential_issued_at,
      DROP COLUMN IF EXISTS claim_token_hash;
  `
};
