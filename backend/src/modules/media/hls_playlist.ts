import { rename, writeFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";

import { database } from "../../config/database.js";

interface HlsPlaylistStream {
  id: string;
  stream_status: string;
  stream_directory: string;
  playlist_window: number;
  expires_at: Date;
}

interface HlsPlaylistSegment {
  segment_number: string;
  segment_filename: string;
  duration_seconds: string;
}

export async function generateHlsPlaylist(
  streamId: string
): Promise<string> {
  const streamResult = await database.query<HlsPlaylistStream>(
    `
      SELECT
        id,
        stream_status,
        stream_directory,
        playlist_window,
        expires_at
      FROM hls_streams
      WHERE id = $1
        AND stream_status IN ('initializing', 'active')
        AND expires_at > NOW()
    `,
    [streamId]
  );

  const stream = streamResult.rows[0];

  if (!stream) {
    throw new Error("Stream tidak ditemukan atau sudah berakhir");
  }

  const directory = resolve(stream.stream_directory);
  const playlistPath = resolve(directory, "index.m3u8");

  if (dirname(playlistPath) !== directory) {
    throw new Error("Direktori playlist tidak valid");
  }

  const segmentResult = await database.query<HlsPlaylistSegment>(
    `
      SELECT
        segment_number,
        segment_filename,
        duration_seconds
      FROM hls_segments
      WHERE stream_id = $1
      ORDER BY segment_number DESC
      LIMIT $2
    `,
    [streamId, stream.playlist_window]
  );

  const segments = segmentResult.rows.reverse();

  if (segments.length === 0) {
    throw new Error("Belum ada segmen HLS yang tersedia");
  }

  const safeSegments = segments.map((segment) => {
    const filename = basename(segment.segment_filename);

    if (
      filename !== segment.segment_filename ||
      !/^segment-[0-9]+\.ts$/.test(filename)
    ) {
      throw new Error("Nama segmen HLS tidak valid");
    }

    const duration = Number(segment.duration_seconds);

    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error("Durasi segmen HLS tidak valid");
    }

    return {
      filename,
      duration,
      segmentNumber: segment.segment_number
    };
  });

  const firstSegment = safeSegments.at(0);

  if (!firstSegment) {
    throw new Error("Segmen HLS pertama tidak tersedia");
  }

  const targetDuration = Math.max(
    1,
    Math.ceil(
      Math.max(...safeSegments.map((segment) => segment.duration))
    )
  );

  const mediaSequence = firstSegment.segmentNumber;

  const lines = [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
    `#EXT-X-TARGETDURATION:${targetDuration}`,
    `#EXT-X-MEDIA-SEQUENCE:${mediaSequence}`
  ];

  for (const segment of safeSegments) {
    lines.push(
      `#EXTINF:${segment.duration.toFixed(3)},`,
      segment.filename
    );
  }

  if (stream.stream_status !== "active") {
    lines.push("#EXT-X-ENDLIST");
  }

  const content = `${lines.join("\n")}\n`;
  const temporaryPath = `${playlistPath}.tmp`;

  await writeFile(temporaryPath, content, {
    encoding: "utf8",
    mode: 0o600
  });

  await rename(temporaryPath, playlistPath);

  return content;
}
