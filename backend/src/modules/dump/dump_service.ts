
import type { PoolClient } from "pg";

import { database } from "../../config/database.js";
import { env } from "../../config/env.js";

export type DumpReportType =
  | "diagnostic"
  | "application"
  | "connection"
  | "permission"
  | "system";

export type DumpReportStatus =
  | "pending"
  | "uploaded"
  | "verified"
  | "failed"
  | "deleted";

export type DumpEventType =
  | "created"
  | "uploaded"
  | "verified"
  | "downloaded"
  | "failed"
  | "deleted"
  | "expired";

export interface CreateDumpReportInput {
  id?: string;
  userId: string;
  deviceId: string;
  reportName: string;
  reportType: DumpReportType;
  fileName: string;
  storagePath: string;
  mimeType: string;
  fileSizeBytes: number;
  fileHash: string;
  metadata?: Record<string, unknown>;
  expiresAt?: Date | null;
}

export interface DumpSettings {
  enabled: boolean;
  maxSizeMb: number;
  retentionDays: number;
  autoUpload: boolean;
}

export interface DumpReportRow {
  id: string;
  user_id: string;
  device_id: string;
  report_name: string;
  report_type: DumpReportType;
  file_name: string;
  storage_path: string;
  mime_type: string;
  file_size_bytes: string;
  hash_algorithm: string;
  file_hash: string;
  status: DumpReportStatus;
  metadata: Record<string, unknown>;
  error_message: string | null;
  uploaded_at: Date;
  verified_at: Date | null;
  expires_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface DumpSettingsRow {
  enabled: boolean;
  max_size_mb: number;
  retention_days: number;
  auto_upload: boolean;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const REPORT_TYPES: DumpReportType[] = [
  "diagnostic",
  "application",
  "connection",
  "permission",
  "system"
];

function validateUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

function validateReportType(
  value: string
): value is DumpReportType {
  return REPORT_TYPES.includes(value as DumpReportType);
}

async function insertDumpEvent(
  client: PoolClient,
  input: {
    dumpId?: string | null;
    userId: string;
    deviceId: string;
    eventType: DumpEventType;
    description?: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await client.query(
    `
      INSERT INTO dump_events (
        dump_id,
        user_id,
        device_id,
        event_type,
        description,
        metadata
      )
      VALUES ($1, $2, $3, $4, $5, $6::jsonb)
    `,
    [
      input.dumpId ?? null,
      input.userId,
      input.deviceId,
      input.eventType,
      input.description ?? null,
      JSON.stringify(input.metadata ?? {})
    ]
  );
}

export async function ownsDumpDevice(
  userId: string,
  deviceId: string
): Promise<boolean> {
  if (!validateUuid(userId) || !validateUuid(deviceId)) {
    return false;
  }

  const result = await database.query(
    `
      SELECT 1
      FROM devices
      WHERE id = $1
        AND user_id = $2
      LIMIT 1
    `,
    [deviceId, userId]
  );

  return (result.rowCount ?? 0) > 0;
}

export async function getDumpSettings(
  userId: string,
  deviceId: string
): Promise<DumpSettings> {
  if (!validateUuid(userId) || !validateUuid(deviceId)) {
    throw new Error("Invalid user or device ID");
  }

  const result = await database.query<DumpSettingsRow>(
    `
      SELECT
        enabled,
        max_size_mb,
        retention_days,
        auto_upload
      FROM dump_settings
      WHERE user_id = $1
        AND (
          device_id = $2
          OR device_id IS NULL
        )
      ORDER BY
        CASE WHEN device_id = $2 THEN 0 ELSE 1 END
      LIMIT 1
    `,
    [userId, deviceId]
  );

  const settings = result.rows[0];

  if (!settings) {
    return {
      enabled: env.DUMP_ENABLED,
      maxSizeMb: Math.min(25, env.DUMP_MAX_SIZE_MB),
      retentionDays: env.DUMP_RETENTION_DAYS,
      autoUpload: false
    };
  }

  return {
    enabled: env.DUMP_ENABLED && settings.enabled,
    maxSizeMb: Math.min(
      settings.max_size_mb,
      env.DUMP_MAX_SIZE_MB
    ),
    retentionDays: Math.min(
      settings.retention_days,
      env.DUMP_RETENTION_DAYS
    ),
    autoUpload: settings.auto_upload
  };
}

export async function updateDumpSettings(
  userId: string,
  deviceId: string | null,
  settings: DumpSettings
): Promise<DumpSettings> {
  if (!validateUuid(userId)) {
    throw new Error("Invalid user ID");
  }

  if (deviceId !== null && !validateUuid(deviceId)) {
    throw new Error("Invalid device ID");
  }

  if (
    !Number.isInteger(settings.maxSizeMb) ||
    settings.maxSizeMb < 1 ||
    settings.maxSizeMb > 500
  ) {
    throw new Error("Maximum DUMP size must be between 1 and 500 MB");
  }

  if (
    !Number.isInteger(settings.retentionDays) ||
    settings.retentionDays < 1 ||
    settings.retentionDays > 365
  ) {
    throw new Error("Retention must be between 1 and 365 days");
  }

  if (
    typeof settings.enabled !== "boolean" ||
    typeof settings.autoUpload !== "boolean"
  ) {
    throw new Error("Invalid DUMP settings");
  }

  if (deviceId !== null) {
    const owned = await ownsDumpDevice(userId, deviceId);

    if (!owned) {
      throw new Error("Device not found");
    }
  }

  const isGlobal = deviceId === null;

  const upsertSql = isGlobal
    ? `
        INSERT INTO dump_settings (
          user_id,
          device_id,
          enabled,
          max_size_mb,
          retention_days,
          auto_upload,
          updated_at
        )
        VALUES ($1, NULL, $2, $3, $4, $5, NOW())
        ON CONFLICT (user_id) WHERE device_id IS NULL
        DO UPDATE SET
          enabled = EXCLUDED.enabled,
          max_size_mb = EXCLUDED.max_size_mb,
          retention_days = EXCLUDED.retention_days,
          auto_upload = EXCLUDED.auto_upload,
          updated_at = NOW()
        RETURNING
          enabled,
          max_size_mb,
          retention_days,
          auto_upload
      `
    : `
        INSERT INTO dump_settings (
          user_id,
          device_id,
          enabled,
          max_size_mb,
          retention_days,
          auto_upload,
          updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, NOW())
        ON CONFLICT (user_id, device_id)
        DO UPDATE SET
          enabled = EXCLUDED.enabled,
          max_size_mb = EXCLUDED.max_size_mb,
          retention_days = EXCLUDED.retention_days,
          auto_upload = EXCLUDED.auto_upload,
          updated_at = NOW()
        RETURNING
          enabled,
          max_size_mb,
          retention_days,
          auto_upload
      `;

  const queryValues = isGlobal
    ? [
        userId,
        settings.enabled,
        settings.maxSizeMb,
        settings.retentionDays,
        settings.autoUpload
      ]
    : [
        userId,
        deviceId,
        settings.enabled,
        settings.maxSizeMb,
        settings.retentionDays,
        settings.autoUpload
      ];

  const result = await database.query<DumpSettingsRow>(
    upsertSql,
    queryValues
  );

  const saved = result.rows[0];

  if (!saved) {
    throw new Error("Failed to save DUMP settings");
  }

  return {
    enabled: env.DUMP_ENABLED && saved.enabled,
    maxSizeMb: Math.min(
      saved.max_size_mb,
      env.DUMP_MAX_SIZE_MB
    ),
    retentionDays: Math.min(
      saved.retention_days,
      env.DUMP_RETENTION_DAYS
    ),
    autoUpload: saved.auto_upload
  };
}

export async function createDumpReport(
  input: CreateDumpReportInput
): Promise<DumpReportRow> {
  if (
    !validateUuid(input.userId) ||
    !validateUuid(input.deviceId)
  ) {
    throw new Error("Invalid user or device ID");
  }

  if (
    input.id !== undefined &&
    !validateUuid(input.id)
  ) {
    throw new Error("Invalid DUMP report ID");
  }

  if (!validateReportType(input.reportType)) {
    throw new Error("Invalid DUMP report type");
  }

  if (
    !input.reportName.trim() ||
    input.reportName.length > 180
  ) {
    throw new Error("Invalid DUMP report name");
  }

  if (
    !input.fileName.trim() ||
    input.fileName.length > 255
  ) {
    throw new Error("Invalid DUMP file name");
  }

  if (
    !input.storagePath.trim() ||
    input.storagePath.length > 4096
  ) {
    throw new Error("Invalid DUMP storage path");
  }

  if (
    !Number.isSafeInteger(input.fileSizeBytes) ||
    input.fileSizeBytes < 0
  ) {
    throw new Error("Invalid DUMP file size");
  }

  if (!/^[a-f0-9]{64}$/i.test(input.fileHash)) {
    throw new Error("Invalid SHA-256 hash");
  }

  if (
    !input.mimeType.trim() ||
    input.mimeType.length > 120
  ) {
    throw new Error("Invalid MIME type");
  }

  const settings = await getDumpSettings(
    input.userId,
    input.deviceId
  );

  if (!settings.enabled) {
    throw new Error("DUMP is disabled for this device");
  }

  const maximumBytes = settings.maxSizeMb * 1024 * 1024;

  if (input.fileSizeBytes > maximumBytes) {
    throw new Error("DUMP file exceeds the configured size limit");
  }

  const client = await database.connect();

  try {
    await client.query("BEGIN");

    const deviceResult = await client.query(
      `
        SELECT 1
        FROM devices
        WHERE id = $1
          AND user_id = $2
        FOR UPDATE
      `,
      [input.deviceId, input.userId]
    );

    if ((deviceResult.rowCount ?? 0) === 0) {
      throw new Error("Device not found");
    }

    const result = await client.query<DumpReportRow>(
      `
        INSERT INTO dump_reports (
          id,
          user_id,
          device_id,
          report_name,
          report_type,
          file_name,
          storage_path,
          mime_type,
          file_size_bytes,
          hash_algorithm,
          file_hash,
          status,
          metadata,
          expires_at
        )
        VALUES (
          COALESCE($1::uuid, gen_random_uuid()),
          $2, $3, $4, $5, $6, $7, $8,
          $9, 'sha256', $10, 'pending',
          $11::jsonb,
          COALESCE($12, NOW() + ($13 * INTERVAL '1 day'))
        )
        RETURNING *
      `,
      [
        input.id ?? null,
        input.userId,
        input.deviceId,
        input.reportName.trim(),
        input.reportType,
        input.fileName.trim(),
        input.storagePath,
        input.mimeType,
        input.fileSizeBytes,
        input.fileHash.toLowerCase(),
        JSON.stringify(input.metadata ?? {}),
        input.expiresAt ?? null,
        settings.retentionDays
      ]
    );

    const report = result.rows[0];

    if (!report) {
      throw new Error("Failed to create DUMP report");
    }

    await insertDumpEvent(client, {
      dumpId: report.id,
      userId: input.userId,
      deviceId: input.deviceId,
      eventType: "created",
      description: "DUMP report record created and awaiting upload verification"
    });

    await client.query("COMMIT");

    return report;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getDumpReport(
  userId: string,
  reportId: string
): Promise<DumpReportRow | null> {
  if (!validateUuid(userId) || !validateUuid(reportId)) {
    return null;
  }

  const result = await database.query<DumpReportRow>(
    `
      SELECT *
      FROM dump_reports
      WHERE id = $1
        AND user_id = $2
        AND status <> 'deleted'
      LIMIT 1
    `,
    [reportId, userId]
  );

  return result.rows[0] ?? null;
}

export async function listDumpReports(
  userId: string,
  options: {
    deviceId?: string;
    limit?: number;
    offset?: number;
  } = {}
): Promise<{
  reports: DumpReportRow[];
  total: number;
}> {
  if (!validateUuid(userId)) {
    throw new Error("Invalid user ID");
  }

  const limit = Math.min(
    Math.max(Math.trunc(options.limit ?? 50), 1),
    100
  );

  const offset = Math.max(
    Math.trunc(options.offset ?? 0),
    0
  );

  if (
    options.deviceId &&
    !validateUuid(options.deviceId)
  ) {
    throw new Error("Invalid device ID");
  }

  const result = await database.query<DumpReportRow>(
    `
      SELECT *
      FROM dump_reports
      WHERE user_id = $1
        AND status <> 'deleted'
        AND (
          $2::uuid IS NULL
          OR device_id = $2
        )
      ORDER BY created_at DESC, id DESC
      LIMIT $3
      OFFSET $4
    `,
    [
      userId,
      options.deviceId ?? null,
      limit,
      offset
    ]
  );

  const countResult = await database.query<{ total: string }>(
    `
      SELECT COUNT(*)::text AS total
      FROM dump_reports
      WHERE user_id = $1
        AND status <> 'deleted'
        AND (
          $2::uuid IS NULL
          OR device_id = $2
        )
    `,
    [
      userId,
      options.deviceId ?? null
    ]
  );

  return {
    reports: result.rows,
    total: Number(countResult.rows[0]?.total ?? 0)
  };
}

export async function updateDumpReportStatus(
  userId: string,
  reportId: string,
  status: DumpReportStatus,
  options: {
    errorMessage?: string | null;
    verified?: boolean;
  } = {}
): Promise<DumpReportRow | null> {
  if (
    !validateUuid(userId) ||
    !validateUuid(reportId)
  ) {
    return null;
  }

  const client = await database.connect();

  try {
    await client.query("BEGIN");

    const current = await client.query<DumpReportRow>(
      `
        SELECT *
        FROM dump_reports
        WHERE id = $1
          AND user_id = $2
        FOR UPDATE
      `,
      [reportId, userId]
    );

    const report = current.rows[0];

    if (!report || report.status === "deleted") {
      await client.query("ROLLBACK");
      return null;
    }

    const allowedTransitions: Record<
      DumpReportStatus,
      DumpReportStatus[]
    > = {
      pending: ["uploaded", "failed", "deleted"],
      uploaded: ["verified", "failed", "deleted"],
      verified: ["deleted"],
      failed: ["deleted"],
      deleted: []
    };

    if (!allowedTransitions[report.status].includes(status)) {
      throw new Error(
        `Invalid DUMP status transition: ${report.status} -> ${status}`
      );
    }

    if (
      status === "verified" &&
      options.verified !== true
    ) {
      throw new Error("Verification must be explicitly confirmed");
    }

    if (
      status === "failed" &&
      !options.errorMessage?.trim()
    ) {
      throw new Error("An error message is required for failed DUMP reports");
    }

    const result = await client.query<DumpReportRow>(
      `
        UPDATE dump_reports
        SET
          status = $1,
          error_message = $2,
          verified_at = CASE
            WHEN $1 = 'verified' THEN NOW()
            ELSE verified_at
          END,
          updated_at = NOW()
        WHERE id = $3
          AND user_id = $4
        RETURNING *
      `,
      [
        status,
        status === "failed"
          ? options.errorMessage!.trim()
          : null,
        reportId,
        userId
      ]
    );

    const updated = result.rows[0];

    if (!updated) {
      throw new Error("Failed to update DUMP report");
    }

    const eventType: DumpEventType =
      status === "verified"
        ? "verified"
        : status === "failed"
          ? "failed"
          : status === "deleted"
            ? "deleted"
            : "uploaded";

    await insertDumpEvent(client, {
      dumpId: reportId,
      userId,
      deviceId: report.device_id,
      eventType,
      description: options.errorMessage ??
        `DUMP status changed to ${status}`
    });

    await client.query("COMMIT");

    return updated;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function recordDumpDownload(
  userId: string,
  reportId: string
): Promise<boolean> {
  if (
    !validateUuid(userId) ||
    !validateUuid(reportId)
  ) {
    return false;
  }

  const client = await database.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query<DumpReportRow>(
      `
        SELECT *
        FROM dump_reports
        WHERE id = $1
          AND user_id = $2
          AND status = 'verified'
          AND (
            expires_at IS NULL
            OR expires_at > NOW()
          )
        FOR UPDATE
      `,
      [reportId, userId]
    );

    const report = result.rows[0];

    if (!report) {
      await client.query("ROLLBACK");
      return false;
    }

    await insertDumpEvent(client, {
      dumpId: reportId,
      userId,
      deviceId: report.device_id,
      eventType: "downloaded",
      description: "Verified DUMP report downloaded"
    });

    await client.query("COMMIT");

    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
