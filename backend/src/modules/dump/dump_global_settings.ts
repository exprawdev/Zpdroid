
import { database } from "../../config/database.js";
import { env } from "../../config/env.js";

import type { DumpSettings } from "./dump_service.js";

interface GlobalDumpSettingsRow {
  enabled: boolean;
  max_size_mb: number;
  retention_days: number;
  auto_upload: boolean;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getGlobalDumpSettings(
  userId: string
): Promise<DumpSettings> {
  if (!UUID_PATTERN.test(userId)) {
    throw new Error("Invalid user ID");
  }

  const result = await database.query<GlobalDumpSettingsRow>(
    `
      SELECT
        enabled,
        max_size_mb,
        retention_days,
        auto_upload
      FROM dump_settings
      WHERE user_id = $1
        AND device_id IS NULL
      LIMIT 1
    `,
    [userId]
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
