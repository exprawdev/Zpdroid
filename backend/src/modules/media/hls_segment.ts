
import { basename, resolve } from "node:path";
import { stat } from "node:fs/promises";

import { database } from "../../config/database.js";

interface HlsSegmentStream {
  id: string;
  stream_status: string;
  stream_directory: string;
  expires_at: Date;
}

interface HlsSegmentInput {
  streamId: string;
  segmentNumber: number;
  filename: string;
  durationSeconds: number;
}

interface HlsSegmentRecord {
  id: string;
  segment_number: string;
  segment_filename: string;
  storage_path: string;
  duration_seconds: string;
  file_size: string;
}

export interface RegisteredHlsSegment {
  id: string;
  streamId: string;
  segmentNumber: number;
  filename: string;
  storagePath: string;
  durationSeconds: number;
  fileSize: number;
}

export class HlsSegmentError extends Error {
  statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = "HlsSegmentError";
    this.statusCode = statusCode;
  }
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

  const filename = basename(input.filename);

  if (
    filename !== input.filename ||
    !/^segment-[0-9]+\.ts$/.test(filename) ||
    filename !== `segment-${input.segmentNumber}.ts`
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
          id,
          stream_status,
          stream_directory,
          expires_at
        FROM hls_streams
        WHERE id = $1
          AND stream_status IN ('initializing', 'active')
          AND expires_at > NOW()
        FOR UPDATE
      `,
      [input.streamId]
    );

    const stream = streamResult.rows[0];

    if (!stream) {
      throw new HlsSegmentError(
        404,
        "Stream HLS tidak ditemukan atau sudah berakhir"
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

    let fileStats;

    try {
      fileStats = await stat(storagePath);
    } catch {
      throw new HlsSegmentError(
        404,
        "File segmen HLS tidak ditemukan"
      );
    }

    if (!fileStats.isFile() || fileStats.size <= 0) {
      throw new HlsSegmentError(
        400,
        "File segmen HLS kosong atau tidak valid"
      );
    }

    const segmentResult = await client.query<HlsSegmentRecord>(
      `
        INSERT INTO hls_segments (
          stream_id,
          segment_number,
          segment_filename,
          storage_path,
          duration_seconds,
          file_size
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (stream_id, segment_number)
        DO NOTHING
        RETURNING
          id,
          segment_number,
          segment_filename,
          storage_path,
          duration_seconds,
          file_size
      `,
      [
        input.streamId,
        input.segmentNumber,
        filename,
        storagePath,
        input.durationSeconds,
        fileStats.size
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
            file_size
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
        Number(segment.file_size) !== fileStats.size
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
      fileSize: Number(segment.file_size)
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
