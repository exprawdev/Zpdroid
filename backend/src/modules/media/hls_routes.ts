
import { createReadStream } from "node:fs";
import type { FastifyInstance } from "fastify";

import { env } from "../../config/env.js";

import {
  authenticate
} from "../authentication/authentication.js";

import {
  authorizeHlsResource,
  HlsAccessError
} from "./hls_access.js";

import {
  generateHlsPlaylist
} from "./hls_playlist.js";

interface HlsParams {
  streamId: string;
  filename?: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function errorResponse(
  code: string,
  message: string
) {
  return {
    success: false,
    error: {
      code,
      message
    }
  };
}

function sendHlsError(
  reply: Parameters<
    Parameters<FastifyInstance["get"]>[1] extends never
      ? never
      : never
  >[0],
  error: unknown
): never {
  throw error;
}

export async function registerHlsRoutes(
  app: FastifyInstance
): Promise<void> {
  const prefix = `${env.API_PREFIX}/media/hls`;

  // HLS PLAYLIST
  app.get<{
    Params: HlsParams;
  }>(
    `${prefix}/:streamId/index.m3u8`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const userId = request.authUser?.id;
      const { streamId } = request.params;

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      if (!UUID_PATTERN.test(streamId)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_STREAM_ID",
            "ID stream HLS tidak valid"
          )
        );
      }

      try {
        await generateHlsPlaylist(streamId);

        const resource = await authorizeHlsResource({
          streamId,
          userId,
          resource: "playlist"
        });

        reply
          .header(
            "Content-Type",
            "application/vnd.apple.mpegurl"
          )
          .header("Content-Length", String(resource.fileSize))
          .header("Cache-Control", "no-store")
          .header("X-Content-Type-Options", "nosniff");

        return reply.send(
          createReadStream(resource.filePath)
        );
      } catch (error) {
        if (error instanceof HlsAccessError) {
          return reply.code(error.statusCode).send(
            errorResponse(
              "HLS_ACCESS_DENIED",
              error.message
            )
          );
        }

        request.log.error(
          { err: error },
          "HLS playlist request failed"
        );

        return reply.code(404).send(
          errorResponse(
            "HLS_PLAYLIST_UNAVAILABLE",
            "Playlist HLS belum tersedia atau stream telah berakhir"
          )
        );
      }
    }
  );

  // HLS MEDIA SEGMENT
  app.get<{
    Params: HlsParams;
  }>(
    `${prefix}/:streamId/segments/:filename`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const userId = request.authUser?.id;
      const { streamId, filename } = request.params;

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      if (!UUID_PATTERN.test(streamId)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_STREAM_ID",
            "ID stream HLS tidak valid"
          )
        );
      }

      try {
        const resource = await authorizeHlsResource({
          streamId,
          userId,
          resource: "segment",
          filename
        });

        reply
          .header("Content-Type", "video/mp2t")
          .header("Content-Length", String(resource.fileSize))
          .header("Cache-Control", "no-store")
          .header("X-Content-Type-Options", "nosniff");

        return reply.send(
          createReadStream(resource.filePath)
        );
      } catch (error) {
        if (error instanceof HlsAccessError) {
          return reply.code(error.statusCode).send(
            errorResponse(
              "HLS_ACCESS_DENIED",
              error.message
            )
          );
        }

        request.log.error(
          { err: error },
          "HLS segment request failed"
        );

        return reply.code(404).send(
          errorResponse(
            "HLS_SEGMENT_UNAVAILABLE",
            "Segmen HLS tidak tersedia"
          )
        );
      }
    }
  );
}
