
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat } from "node:fs/promises";
import { basename, resolve } from "node:path";

import { database } from "../../config/database.js";
import type { HlsMediaType } from "./hls_service.js";

interface HlsSegmentInput {
  streamId: string;
  segmentNumber: number;
  durationSeconds: number;
}

interface HlsSegmentStream {
  id: string;
  stream_status: string;
  stream_directory: string;
  stream_type: HlsMediaType;
}

interface HlsSegmentRecord {
  id: string;
  segment_number: string;
  segment_filename: string;
  storage_path: string;
  duration_seconds: string;
  file_size: string;
  file_hash: string;
}

export interface RegisteredHlsSegment {
  id: string;
  streamId: string;
  segmentNumber: number;
  filename: string;
  storagePath: string;
  durationSeconds: number;
  fileSize: number;
  fileHash: string;
}

export class HlsSegmentError extends Error {
  statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = "HlsSegmentError";
    this.statusCode = statusCode;
  }
}

const SESSION_TABLES: Record<HlsMediaType, string> = {
  camera: "camera_sessions",
  audio: "audio_sessions",
  screen: "screen_sessions"
};

async function calculateFileHash(
  filePath: string
): Promise<string> {
  const hash = createHash("sha256");

  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk);
  }

  return hash.digest("hex");
}

export async function registerHlsSegment(
  input: HlsSegmentInput
): Promise<RegisteredHlsSegment> {
  if (
    !Number.isSafeInteger(input.segmentNumber) ||
    input.segmentNumber < 0
  ) {
    throw new HlsSegmentError(
      400,
      "Nomor segmen HLS tidak valid"
    );
  }

  if (
    !Number.isFinite(input.durationSeconds) ||
    input.durationSeconds <= 0 ||
    input.durationSeconds > 60
  ) {
    throw new HlsSegmentError(
      400,
      "Durasi segmen HLS tidak valid"
    );
  }

  const filename = `segment-${input.segmentNumber}.ts`;

  if (
    basename(filename) !== filename ||
    !/^segment-[0-9]+\.ts$/.test(filename)
  ) {
    throw new HlsSegmentError(
      400,
      "Nama file segmen HLS tidak valid"
    );
  }

  const client = await database.connect();

  try {
    await client.query("BEGIN");

    const streamResult = await client.query<HlsSegmentStream>(
      `
        SELECT
          hs.id,
          hs.stream_status,
          hs.stream_directory,
          hs.stream_type
        FROM hls_streams AS hs
        INNER JOIN media_sessions AS ms
          ON ms.id = hs.media_session_id
        INNER JOIN ${
          "camera_sessions"
        } AS s
          ON FALSE
        WHERE hs.id = $1
          AND hs.stream_status IN ('initializing', 'active')
          AND hs.expires_at > NOW()
      `,
      [input.streamId]
    );

    let stream = streamResult.rows[0];

    if (!stream) {
      const fallbackResult = await client.query<HlsSegmentStream>(
        `
          SELECT
            hs.id,
            hs.stream_status,
            hs.stream_directory,
            hs.stream_type
          FROM hls_streams AS hs
          WHERE hs.id = $1
            AND hs.stream_status IN ('initializing', 'active')
            AND hs.expires_at > NOW()
        `,
        [input.streamId]
      );

      stream = fallbackResult.rows[0];
    }

    if (!stream) {
      throw new HlsSegmentError(
        404,
        "Stream HLS tidak ditemukan atau sudah berakhir"
      );
    }

    const sessionTable = SESSION_TABLES[stream.stream_type];

    if (!sessionTable) {
      throw new HlsSegmentError(
        400,
        "Jenis media stream tidak valid"
      );
    }

    const authorizedResult = await client.query<HlsSegmentStream>(
      `
        SELECT
          hs.id,
          hs.stream_status,
          hs.stream_directory,
          hs.stream_type
        FROM hls_streams AS hs
        INNER JOIN media_sessions AS ms
          ON ms.id = hs.media_session_id
        INNER JOIN ${sessionTable} AS s
          ON s.id = ms.session_id
          AND s.device_id = ms.device_id
          AND s.user_id = ms.user_id
        WHERE hs.id = $1
          AND hs.stream_status IN ('initializing', 'active')
          AND hs.expires_at > NOW()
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
        FOR UPDATE OF hs, ms, s
      `,
      [input.streamId]
    );

    stream = authorizedResult.rows[0];

    if (!stream) {
      throw new HlsSegmentError(
        403,
        "Sesi media tidak aktif atau persetujuan telah dicabut"
      );
    }

    const directory = resolve(stream.stream_directory);
    const storagePath = resolve(directory, filename);

    if (resolve(storagePath, "..") !== directory) {
      throw new HlsSegmentError(
        400,
        "Lokasi penyimpanan segmen tidak valid"
      );
    }

    let directoryStats;
    let fileStats;

    try {
      directoryStats = await lstat(directory);
      fileStats = await lstat(storagePath);
    } catch {
      throw new HlsSegmentError(
        404,
        "Direktori atau file segmen HLS tidak ditemukan"
      );
    }

    if (!directoryStats.isDirectory()) {
      throw new HlsSegmentError(
        400,
        "Direktori stream tidak valid"
      );
    }

    if (!fileStats.isFile() || fileStats.size <= 0) {
      throw new HlsSegmentError(
        400,
        "File segmen HLS kosong atau tidak valid"
      );
    }

    const fileHash = await calculateFileHash(storagePath);

    const segmentResult = await client.query<HlsSegmentRecord>(
      `
        INSERT INTO hls_segments (
          stream_id,
          segment_number,
          segment_filename,
          storage_path,
          duration_seconds,
          file_size,
          file_hash
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (stream_id, segment_number)
        DO NOTHING
        RETURNING
          id,
          segment_number,
          segment_filename,
          storage_path,
          duration_seconds,
          file_size,
          file_hash
      `,
      [
        input.streamId,
        input.segmentNumber,
        filename,
        storagePath,
        input.durationSeconds,
        fileStats.size,
        fileHash
      ]
    );

    let segment = segmentResult.rows[0];

    if (!segment) {
      const existingResult = await client.query<HlsSegmentRecord>(
        `
          SELECT
            id,
            segment_number,
            segment_filename,
            storage_path,
            duration_seconds,
            file_size,
            file_hash
          FROM hls_segments
          WHERE stream_id = $1
            AND segment_number = $2
          FOR UPDATE
        `,
        [input.streamId, input.segmentNumber]
      );

      segment = existingResult.rows[0];

      if (
        !segment ||
        segment.segment_filename !== filename ||
        segment.storage_path !== storagePath ||
        Number(segment.duration_seconds) !== input.durationSeconds ||
        Number(segment.file_size) !== fileStats.size ||
        segment.file_hash !== fileHash
      ) {
        throw new HlsSegmentError(
          409,
          "Nomor segmen sudah digunakan oleh data berbeda"
        );
      }
    }

    if (stream.stream_status === "initializing") {
      await client.query(
        `
          UPDATE hls_streams
          SET
            stream_status = 'active',
            started_at = COALESCE(started_at, NOW())
          WHERE id = $1
            AND stream_status = 'initializing'
        `,
        [input.streamId]
      );
    }

    await client.query("COMMIT");

    return {
      id: segment.id,
      streamId: input.streamId,
      segmentNumber: Number(segment.segment_number),
      filename: segment.segment_filename,
      storagePath: segment.storage_path,
      durationSeconds: Number(segment.duration_seconds),
      fileSize: Number(segment.file_size),
      fileHash: segment.file_hash
    };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Pertahankan error utama.
    }

    throw error;
  } finally {
    client.release();
  }
}
