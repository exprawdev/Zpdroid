
import { lstat } from "node:fs/promises";
import { basename, resolve, sep } from "node:path";

import { database } from "../../config/database.js";
import type { HlsMediaType } from "./hls_service.js";

export type HlsAccessResource = "playlist" | "segment";

export interface HlsAccessInput {
  streamId: string;
  userId: string;
  resource: HlsAccessResource;
  filename?: string;
  ipAddress?: string;
}

export interface AuthorizedHlsResource {
  streamId: string;
  mediaType: HlsMediaType;
  resource: HlsAccessResource;
  filePath: string;
  filename: string;
  fileSize: number;
}

interface HlsAccessStream {
  id: string;
  user_id: string;
  stream_directory: string;
  stream_type: HlsMediaType;
  stream_status: string;
}

interface HlsAccessSegment {
  segment_filename: string;
  storage_path: string;
}

export class HlsAccessError extends Error {
  statusCode: number;

  constructor(statusCode: number, message: string) {
    super(message);
    this.name = "HlsAccessError";
    this.statusCode = statusCode;
  }
}

const SESSION_TABLES: Record<HlsMediaType, string> = {
  camera: "camera_sessions",
  audio: "audio_sessions",
  screen: "screen_sessions"
};

function isPathInsideDirectory(
  directory: string,
  filePath: string
): boolean {
  const relative = resolve(filePath).slice(
    resolve(directory).length
  );

  return (
    relative.startsWith(sep) &&
    !relative.includes(`..${sep}`)
  );
}

export async function authorizeHlsResource(
  input: HlsAccessInput
): Promise<AuthorizedHlsResource> {
  if (
    input.resource !== "playlist" &&
    input.resource !== "segment"
  ) {
    throw new HlsAccessError(
      400,
      "Jenis resource HLS tidak valid"
    );
  }

  if (
    input.resource === "segment" &&
    !input.filename
  ) {
    throw new HlsAccessError(
      400,
      "Nama segmen wajib diberikan"
    );
  }

  const client = await database.connect();

  try {
    await client.query("BEGIN");

    const initialResult = await client.query<HlsAccessStream>(
      `
        SELECT
          id,
          user_id,
          stream_directory,
          stream_type,
          stream_status
        FROM hls_streams
        WHERE id = $1
          AND user_id = $2
          AND stream_status = 'active'
          AND expires_at > NOW()
        FOR UPDATE
      `,
      [input.streamId, input.userId]
    );

    const initialStream = initialResult.rows[0];

    if (!initialStream) {
      throw new HlsAccessError(
        404,
        "Stream tidak ditemukan atau akses ditolak"
      );
    }

    const sessionTable = SESSION_TABLES[initialStream.stream_type];

    if (!sessionTable) {
      throw new HlsAccessError(
        400,
        "Jenis media stream tidak valid"
      );
    }

    const authorizedResult = await client.query<HlsAccessStream>(
      `
        SELECT
          hs.id,
          hs.user_id,
          hs.stream_directory,
          hs.stream_type,
          hs.stream_status
        FROM hls_streams AS hs
        INNER JOIN media_sessions AS ms
          ON ms.id = hs.media_session_id
        INNER JOIN ${sessionTable} AS s
          ON s.id = ms.session_id
          AND s.device_id = ms.device_id
          AND s.user_id = ms.user_id
        WHERE hs.id = $1
          AND hs.user_id = $2
          AND hs.stream_status = 'active'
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
      [input.streamId, input.userId]
    );

    const stream = authorizedResult.rows[0];

    if (!stream) {
      throw new HlsAccessError(
        403,
        "Persetujuan media tidak aktif atau akses ditolak"
      );
    }

    const directory = resolve(stream.stream_directory);

    const filename =
      input.resource === "playlist"
        ? "index.m3u8"
        : input.filename!;

    if (
      basename(filename) !== filename ||
      (
        input.resource === "segment" &&
        !/^segment-[0-9]+\.ts$/.test(filename)
      )
    ) {
      throw new HlsAccessError(
        400,
        "Nama file HLS tidak valid"
      );
    }

    let filePath: string;

    if (input.resource === "playlist") {
      filePath = resolve(directory, "index.m3u8");
    } else {
      const segmentResult = await client.query<HlsAccessSegment>(
        `
          SELECT
            segment_filename,
            storage_path
          FROM hls_segments
          WHERE stream_id = $1
            AND segment_filename = $2
        `,
        [input.streamId, filename]
      );

      const segment = segmentResult.rows[0];

      if (!segment) {
        throw new HlsAccessError(
          404,
          "Segmen HLS tidak ditemukan"
        );
      }

      filePath = resolve(segment.storage_path);

      if (
        segment.segment_filename !== filename ||
        resolve(filePath) !== resolve(directory, filename)
      ) {
        throw new HlsAccessError(
          403,
          "Lokasi segmen HLS tidak valid"
        );
      }
    }

    if (!isPathInsideDirectory(directory, filePath)) {
      throw new HlsAccessError(
        403,
        "Akses file di luar direktori stream ditolak"
      );
    }

    let directoryStats;
    let fileStats;

    try {
      directoryStats = await lstat(directory);
      fileStats = await lstat(filePath);
    } catch {
      throw new HlsAccessError(
        404,
        "File HLS tidak tersedia"
      );
    }

    if (!directoryStats.isDirectory()) {
      throw new HlsAccessError(
        403,
        "Direktori stream tidak valid"
      );
    }

    if (!fileStats.isFile() || fileStats.size <= 0) {
      throw new HlsAccessError(
        404,
        "File HLS tidak valid atau kosong"
      );
    }

    // MEDIA ACCESS AUDIT
    await client.query(
      `
        INSERT INTO media_access_logs (
          stream_id,
          user_id,
          access_type,
          access_status,
          ip_address,
          details
        )
        VALUES (
          $1,
          $2,
          'stream',
          'success',
          $3,
          $4::jsonb
        )
      `,
      [
        stream.id,
        input.userId,
        input.ipAddress ?? null,
        JSON.stringify({
          resource: input.resource,
          filename,
          mediaType: stream.stream_type
        })
      ]
    );

    await client.query("COMMIT");

    return {
      streamId: stream.id,
      mediaType: stream.stream_type,
      resource: input.resource,
      filePath,
      filename,
      fileSize: fileStats.size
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
