
import { randomUUID } from "node:crypto";
import { chmod, mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

import type { PoolClient } from "pg";

import { database } from "../../config/database.js";
import { env } from "../../config/env.js";

export type HlsMediaType = "camera" | "audio" | "screen";

interface CreateHlsStreamInput {
  userId: string;
  deviceId: string;
  sessionId: string;
  mediaType: HlsMediaType;
}

interface MediaSessionRow {
  media_session_id: string;
  device_id: string;
  user_id: string;
  media_type: HlsMediaType;
  stream_status: string;
  hls_enabled: boolean;
  session_status: string;
  consent_granted: boolean;
}

interface HlsStreamRow {
  id: string;
  expires_at: Date;
}

export interface CreatedHlsStream {
  streamId: string;
  mediaSessionId: string;
  streamDirectory: string;
  playlistPath: string;
  segmentDurationSeconds: number;
  playlistWindow: number;
  expiresAt: Date;
}

const SESSION_TABLES: Record<HlsMediaType, string> = {
  camera: "camera_sessions",
  audio: "audio_sessions",
  screen: "screen_sessions"
};

class HlsServiceError extends Error {
  statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = "HlsServiceError";
    this.statusCode = statusCode;
  }
}

async function rollbackQuietly(
  client: PoolClient
): Promise<void> {
  try {
    await client.query("ROLLBACK");
  } catch {
    // Preserve the original error.
  }
}

export async function createHlsStream(
  input: CreateHlsStreamInput
): Promise<CreatedHlsStream> {
  if (!env.HLS_ENABLED) {
    throw new HlsServiceError(
      503,
      "Layanan HLS sedang dinonaktifkan"
    );
  }

  const sessionTable = SESSION_TABLES[input.mediaType];

  if (!sessionTable) {
    throw new HlsServiceError(
      400,
      "Jenis media tidak didukung"
    );
  }

  const client = await database.connect();

  const streamId = randomUUID();

  const streamDirectory = resolve(
    env.STORAGE_PATH,
    "hls",
    streamId
  );

  const playlistPath = resolve(
    streamDirectory,
    "index.m3u8"
  );

  let directoryCreated = false;

  try {
    await client.query("BEGIN");

    const sessionResult = await client.query<MediaSessionRow>(
      `
        SELECT
          ms.id AS media_session_id,
          ms.device_id,
          ms.user_id,
          ms.media_type,
          ms.stream_status,
          ms.hls_enabled,
          s.status AS session_status,
          s.consent_granted
        FROM media_sessions AS ms
        INNER JOIN ${sessionTable} AS s
          ON s.id = ms.session_id
          AND s.device_id = ms.device_id
          AND s.user_id = ms.user_id
        WHERE ms.session_id = $1
          AND ms.device_id = $2
          AND ms.user_id = $3
          AND ms.media_type = $4
          AND ms.stream_status = 'active'
          AND ms.hls_enabled = TRUE
          AND s.status = 'active'
          AND s.consent_granted = TRUE
          AND EXISTS (
            SELECT 1
            FROM media_consents AS mc
            WHERE mc.session_id = ms.session_id
              AND mc.device_id = ms.device_id
              AND mc.media_type = ms.media_type
              AND mc.consent_granted = TRUE
              AND mc.revoked_at IS NULL
          )
        FOR UPDATE OF ms, s
      `,
      [
        input.sessionId,
        input.deviceId,
        input.userId,
        input.mediaType
      ]
    );

    const session = sessionResult.rows[0];

    if (!session) {
      throw new HlsServiceError(
        403,
        "Sesi tidak aktif, tidak dimiliki pengguna, atau belum memiliki persetujuan media yang valid"
      );
    }

    const streamResult = await client.query<HlsStreamRow>(
      `
        INSERT INTO hls_streams (
          id,
          user_id,
          device_id,
          media_session_id,
          stream_type,
          stream_status,
          playlist_path,
          stream_directory,
          segment_duration_seconds,
          playlist_window,
          expires_at
        )
        VALUES (
          $1,
          $2,
          $3,
          $4,
          $5,
          'initializing',
          $6,
          $7,
          $8,
          $9,
          NOW() + INTERVAL '30 minutes'
        )
        RETURNING id, expires_at
      `,
      [
        streamId,
        input.userId,
        input.deviceId,
        session.media_session_id,
        input.mediaType,
        playlistPath,
        streamDirectory,
        env.HLS_SEGMENT_DURATION_SECONDS,
        env.HLS_PLAYLIST_WINDOW
      ]
    );

    const stream = streamResult.rows[0];

    if (!stream) {
      throw new Error("Gagal membuat data HLS stream");
    }

    await mkdir(streamDirectory, {
      recursive: true,
      mode: 0o700
    });

    directoryCreated = true;

    await chmod(streamDirectory, 0o700);

    await client.query("COMMIT");

    return {
      streamId: stream.id,
      mediaSessionId: session.media_session_id,
      streamDirectory,
      playlistPath,
      segmentDurationSeconds:
        env.HLS_SEGMENT_DURATION_SECONDS,
      playlistWindow: env.HLS_PLAYLIST_WINDOW,
      expiresAt: stream.expires_at
    };
  } catch (error) {
    await rollbackQuietly(client);

    if (directoryCreated) {
      await rm(streamDirectory, {
        recursive: true,
        force: true
      }).catch(() => undefined);
    }

    throw error;
  } finally {
    client.release();
  }
}
