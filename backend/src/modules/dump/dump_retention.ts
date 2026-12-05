
import { database } from "../../config/database.js";

import {
  deleteDumpFile
} from "./dump_storage.js";

interface ExpiredDumpCandidate {
  id: string;
  user_id: string;
  device_id: string;
}

export interface DumpRetentionResult {
  scanned: number;
  deleted: number;
  failed: number;
  skipped: number;
}

const DEFAULT_BATCH_SIZE = 100;
const MAX_BATCH_SIZE = 1000;

function normalizeBatchSize(value?: number): number {
  if (value === undefined) {
    return DEFAULT_BATCH_SIZE;
  }

  if (!Number.isInteger(value)) {
    throw new Error("DUMP retention batch size must be an integer");
  }

  if (value < 1 || value > MAX_BATCH_SIZE) {
    throw new Error(
      `DUMP retention batch size must be between 1 and ${MAX_BATCH_SIZE}`
    );
  }

  return value;
}

/**
 * Removes expired DUMP files and marks their reports as deleted.
 *
 * Each report is processed in its own database transaction.
 * A failed filesystem deletion rolls back the database transaction,
 * allowing the report to be retried during the next cleanup cycle.
 */
export async function cleanupExpiredDumpReports(
  batchSize?: number
): Promise<DumpRetentionResult> {
  const limit = normalizeBatchSize(batchSize);

  const result: DumpRetentionResult = {
    scanned: 0,
    deleted: 0,
    failed: 0,
    skipped: 0
  };

  const candidates = await database.query<ExpiredDumpCandidate>(
    `
      SELECT
        id,
        user_id,
        device_id
      FROM dump_reports
      WHERE status <> 'deleted'
        AND expires_at IS NOT NULL
        AND expires_at <= NOW()
      ORDER BY expires_at ASC, id ASC
      LIMIT $1
    `,
    [limit]
  );

  result.scanned = candidates.rows.length;

  for (const candidate of candidates.rows) {
    const client = await database.connect();

    let transactionStarted = false;

    try {
      await client.query("BEGIN");
      transactionStarted = true;

      const locked = await client.query<ExpiredDumpCandidate>(
        `
          SELECT
            id,
            user_id,
            device_id
          FROM dump_reports
          WHERE id = $1
            AND user_id = $2
            AND device_id = $3
            AND status <> 'deleted'
            AND expires_at IS NOT NULL
            AND expires_at <= NOW()
          FOR UPDATE
        `,
        [
          candidate.id,
          candidate.user_id,
          candidate.device_id
        ]
      );

      const report = locked.rows[0];

      if (!report) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        result.skipped += 1;
        continue;
      }

      await deleteDumpFile({
        userId: report.user_id,
        deviceId: report.device_id,
        reportId: report.id
      });

      const updated = await client.query(
        `
          UPDATE dump_reports
          SET
            status = 'deleted',
            updated_at = NOW()
          WHERE id = $1
            AND user_id = $2
            AND status <> 'deleted'
          RETURNING id
        `,
        [
          report.id,
          report.user_id
        ]
      );

      if ((updated.rowCount ?? 0) !== 1) {
        throw new Error(
          "Failed to mark expired DUMP report as deleted"
        );
      }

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
          VALUES (
            $1,
            $2,
            $3,
            'expired',
            $4,
            $5::jsonb
          )
        `,
        [
          report.id,
          report.user_id,
          report.device_id,
          "Expired DUMP report and associated file removed",
          JSON.stringify({
            cleanup: "automatic_retention",
            result: "deleted"
          })
        ]
      );

      await client.query("COMMIT");
      transactionStarted = false;

      result.deleted += 1;
    } catch {
      if (transactionStarted) {
        await client.query("ROLLBACK").catch(() => undefined);
      }

      result.failed += 1;
    } finally {
      client.release();
    }
  }

  return result;
}
