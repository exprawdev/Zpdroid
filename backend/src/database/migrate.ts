
import "dotenv/config";

import {
  database,
  closeDatabase
} from "../config/database.js";

import { initialSchema } from "./migrations/001_initial_schema.js";
import { locationGeofenceSchema } from "./migrations/002_location_geofence.js";
import { mediaSessionsSchema } from "./migrations/003_media_sessions.js";
import { dumpSystemSchema } from "./migrations/004_dump_system.js";
import { notificationsSharedTextSchema } from "./migrations/005_notifications_shared_text.js";
import { authSessionsSecuritySchema } from "./migrations/006_auth_sessions_security.js";
import { deviceSecurityAuditSchema } from "./migrations/007_device_security_audit.js";
import { deviceCommandsSchema } from "./migrations/008_device_commands.js";
import { deviceConnectionsSchema } from "./migrations/009_device_connections.js";
import { mediaStorageHlsSchema } from "./migrations/010_media_storage_hls.js";
import { databaseIntegritySchema } from "./migrations/011_database_integrity.js";
import { refreshTokenHistorySchema } from "./migrations/012_refresh_token_history.js";
import { deviceCredentialsSchema } from "./migrations/013_device_credentials.js";
import { pairingCredentialHandoffSchema } from "./migrations/014_pairing_credential_handoff.js";
import { geofenceEventPaginationIndexSchema } from "./migrations/015_geofence_event_pagination_index.js";
import { deviceLocationPaginationIndexSchema } from "./migrations/016_device_location_pagination_index.js";
import { dumpSettingsGlobalUniqueSchema } from "./migrations/017_dump_settings_global_unique.js";

interface Migration {
  id: string;
  up: string;
  down: string;
}

const migrations: Migration[] = [
  initialSchema,
  locationGeofenceSchema,
  mediaSessionsSchema,
  dumpSystemSchema,
  notificationsSharedTextSchema,
  authSessionsSecuritySchema,
  deviceSecurityAuditSchema,
  deviceCommandsSchema,
  deviceConnectionsSchema,
  mediaStorageHlsSchema,
  databaseIntegritySchema,
  refreshTokenHistorySchema,
  deviceCredentialsSchema,
  pairingCredentialHandoffSchema,
  geofenceEventPaginationIndexSchema,
  deviceLocationPaginationIndexSchema,
  dumpSettingsGlobalUniqueSchema
];

const MIGRATION_LOCK_ID = 741852963;

function selectMigrations(): Migration[] {
  const targetArgument = process.argv.find(
    (argument) => argument.startsWith("--target=")
  );

  if (!targetArgument) {
    return migrations;
  }

  const targetId = targetArgument.slice("--target=".length);

  const targetIndex = migrations.findIndex(
    (migration) => migration.id === targetId
  );

  if (targetIndex < 0) {
    throw new Error(`Unknown migration target: ${targetId}`);
  }

  return migrations.slice(0, targetIndex + 1);
}

async function runMigrations(): Promise<void> {
  const selectedMigrations = selectMigrations();
  const client = await database.connect();

  let lockAcquired = false;

  try {
    await client.query(
      "SELECT pg_advisory_lock($1)",
      [MIGRATION_LOCK_ID]
    );

    lockAcquired = true;

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id VARCHAR(150) PRIMARY KEY,
        executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    for (const migration of selectedMigrations) {
      const existing = await client.query(
        "SELECT id FROM schema_migrations WHERE id = $1",
        [migration.id]
      );

      if ((existing.rowCount ?? 0) > 0) {
        console.info(
          `Migration already applied: ${migration.id}`
        );

        continue;
      }

      console.info(
        `Running migration: ${migration.id}`
      );

      await client.query("BEGIN");

      try {
        await client.query(migration.up);

        await client.query(
          `
            INSERT INTO schema_migrations (id)
            VALUES ($1)
          `,
          [migration.id]
        );

        await client.query("COMMIT");

        console.info(
          `Migration completed: ${migration.id}`
        );
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    }

    console.info(
      "Selected ZPDROID migrations completed successfully."
    );
  } finally {
    try {
      if (lockAcquired) {
        await client.query(
          "SELECT pg_advisory_unlock($1)",
          [MIGRATION_LOCK_ID]
        );
      }
    } finally {
      client.release();
    }
  }
}

async function main(): Promise<void> {
  try {
    await runMigrations();
  } catch (error) {
    console.error(
      "ZPDROID database migration failed:",
      error
    );

    process.exitCode = 1;
  } finally {
    await closeDatabase();
  }
}

void main();
