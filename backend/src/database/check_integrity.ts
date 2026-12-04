
import "dotenv/config";

import {
  database,
  closeDatabase
} from "../config/database.js";

interface IntegrityCheck {
  name: string;
  sql: string;
}

interface CountResult {
  count: string;
}

const requiredMigrations = [
  "001_initial_schema",
  "002_location_geofence",
  "003_media_sessions",
  "004_dump_system",
  "005_notifications_shared_text",
  "006_auth_sessions_security",
  "007_device_security_audit",
  "008_device_commands",
  "009_device_connections",
  "010_media_storage_hls"
];

const ownershipTables = [
  "pairing_sessions",
  "camera_sessions",
  "audio_sessions",
  "screen_sessions",
  "media_sessions",
  "dump_reports",
  "dump_settings",
  "notifications",
  "shared_texts",
  "device_consents",
  "device_commands",
  "media_files",
  "hls_streams"
];

function createOwnershipCheck(table: string): IntegrityCheck {
  return {
    name: `${table}: device ownership mismatch`,
    sql: `
      SELECT COUNT(*)::text AS count
      FROM ${table} AS child
      LEFT JOIN devices AS device
        ON device.id = child.device_id
      WHERE child.device_id IS NOT NULL
        AND (
          device.id IS NULL
          OR device.user_id <> child.user_id
        )
    `
  };
}

const integrityChecks: IntegrityCheck[] = [
  ...ownershipTables.map(createOwnershipCheck),

  {
    name: "media_consents: missing matching media session",
    sql: `
      SELECT COUNT(*)::text AS count
      FROM media_consents AS consent
      LEFT JOIN media_sessions AS session
        ON session.media_type = consent.media_type
        AND session.session_id = consent.session_id
        AND session.device_id = consent.device_id
      WHERE session.id IS NULL
    `
  },

  {
    name: "hls_streams: media session belongs to another device",
    sql: `
      SELECT COUNT(*)::text AS count
      FROM hls_streams AS stream
      LEFT JOIN media_sessions AS session
        ON session.id = stream.media_session_id
        AND session.device_id = stream.device_id
      WHERE stream.media_session_id IS NOT NULL
        AND session.id IS NULL
    `
  },

  {
    name: "device_command_events: command belongs to another device",
    sql: `
      SELECT COUNT(*)::text AS count
      FROM device_command_events AS event
      LEFT JOIN device_commands AS command
        ON command.id = event.command_id
        AND command.device_id = event.device_id
      WHERE command.id IS NULL
    `
  },

  {
    name: "device_command_approvals: consent belongs to another device",
    sql: `
      SELECT COUNT(*)::text AS count
      FROM device_command_approvals AS approval
      INNER JOIN device_commands AS command
        ON command.id = approval.command_id
      LEFT JOIN device_consents AS consent
        ON consent.id = approval.consent_id
        AND consent.device_id = command.device_id
      WHERE approval.consent_id IS NOT NULL
        AND consent.id IS NULL
    `
  }
];

async function checkMigrationHistory(): Promise<boolean> {
  const result = await database.query<{ id: string }>(
    `
      SELECT id
      FROM schema_migrations
    `
  );

  const applied = new Set(
    result.rows.map((row) => row.id)
  );

  const missing = requiredMigrations.filter(
    (id) => !applied.has(id)
  );

  if (missing.length > 0) {
    console.error(
      "Migration history is incomplete:"
    );

    for (const id of missing) {
      console.error(`- ${id}`);
    }

    return false;
  }

  console.info(
    "Migration history 001-010: OK"
  );

  return true;
}

async function runIntegrityChecks(): Promise<void> {
  console.info("");
  console.info("======================================");
  console.info(" ZPDROID DATABASE INTEGRITY PREFLIGHT");
  console.info("======================================");
  console.info("");

  const historyReady = await checkMigrationHistory();

  if (!historyReady) {
    throw new Error(
      "Required migrations are missing. Integrity checks stopped."
    );
  }

  let totalProblems = 0;

  for (const check of integrityChecks) {
    const result = await database.query<CountResult>(
      check.sql
    );

    const count = Number(result.rows[0]?.count ?? "0");

    if (count === 0) {
      console.info(`[OK] ${check.name}`);
      continue;
    }

    totalProblems += count;

    console.error(
      `[PROBLEM] ${check.name}: ${count} row(s)`
    );
  }

  console.info("");
  console.info("--------------------------------------");
  console.info(`Total integrity problems: ${totalProblems}`);
  console.info("--------------------------------------");

  if (totalProblems > 0) {
    throw new Error(
      "Integrity preflight failed. Migration 011 must not be run."
    );
  }

  console.info("");
  console.info(
    "All integrity checks passed."
  );

  console.info(
    "Migration 011 is eligible for the next validation stage."
  );
}

async function main(): Promise<void> {
  try {
    await runIntegrityChecks();
  } catch (error) {
    console.error("");
    console.error(
      "ZPDROID integrity preflight failed:",
      error
    );

    process.exitCode = 1;
  } finally {
    await closeDatabase();
  }
}

void main();
