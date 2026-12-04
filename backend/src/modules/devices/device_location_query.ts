
import type { FastifyInstance } from "fastify";

import { database } from "../../config/database.js";
import { env } from "../../config/env.js";

import {
  authenticate
} from "../authentication/authentication.js";

interface DeviceLocationParams {
  deviceId: string;
}

interface LocationQuery {
  limit?: string;
  cursor?: string;
}

interface LocationRow {
  id: string;
  device_id: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  speed: number | null;
  heading: number | null;
  recorded_at: Date;
  received_at: Date;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_HISTORY_RECORDS = 10000;
const DEFAULT_PAGE_SIZE = 100;
const MAX_PAGE_SIZE = 500;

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

function parseCursor(cursor: string): {
  recordedAt: Date;
  id: string;
} | null {
  const separator = cursor.lastIndexOf(",");

  if (separator < 1) {
    return null;
  }

  const timestamp = cursor.slice(0, separator);
  const id = cursor.slice(separator + 1);
  const recordedAt = new Date(timestamp);

  if (
    !Number.isFinite(recordedAt.getTime()) ||
    !UUID_PATTERN.test(id)
  ) {
    return null;
  }

  return {
    recordedAt,
    id
  };
}

function createCursor(location: LocationRow): string {
  return `${new Date(location.recorded_at).toISOString()},${location.id}`;
}

export async function registerDeviceLocationQueryRoutes(
  app: FastifyInstance
): Promise<void> {
  const prefix = `${env.API_PREFIX}/devices`;

  // GET LATEST DEVICE LOCATION
  app.get<{
    Params: DeviceLocationParams;
  }>(
    `${prefix}/:deviceId/location`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const userId = request.authUser?.id;
      const { deviceId } = request.params;

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      if (!UUID_PATTERN.test(deviceId)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_DEVICE_ID",
            "ID perangkat tidak valid"
          )
        );
      }

      const result = await database.query<LocationRow>(
        `
          SELECT
            l.id,
            l.device_id,
            l.latitude,
            l.longitude,
            l.accuracy,
            l.altitude,
            l.speed,
            l.heading,
            l.recorded_at,
            l.received_at
          FROM device_locations l
          INNER JOIN devices d
            ON d.id = l.device_id
          WHERE d.id = $1
            AND d.user_id = $2
            AND d.is_paired = TRUE
          ORDER BY l.recorded_at DESC, l.id DESC
          LIMIT 1
        `,
        [deviceId, userId]
      );

      const location = result.rows[0];

      if (!location) {
        const deviceResult = await database.query(
          `
            SELECT id
            FROM devices
            WHERE id = $1
              AND user_id = $2
              AND is_paired = TRUE
            LIMIT 1
          `,
          [deviceId, userId]
        );

        if (!deviceResult.rows[0]) {
          return reply.code(404).send(
            errorResponse(
              "DEVICE_NOT_FOUND",
              "Perangkat tidak ditemukan atau belum dipasangkan"
            )
          );
        }

        return {
          success: true,
          data: {
            deviceId,
            location: null
          }
        };
      }

      return {
        success: true,
        data: {
          deviceId,
          location
        }
      };
    }
  );

  // GET DEVICE LOCATION HISTORY WITH CURSOR PAGINATION
  app.get<{
    Params: DeviceLocationParams;
    Querystring: LocationQuery;
  }>(
    `${prefix}/:deviceId/locations`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const userId = request.authUser?.id;
      const { deviceId } = request.params;

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      if (!UUID_PATTERN.test(deviceId)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_DEVICE_ID",
            "ID perangkat tidak valid"
          )
        );
      }

      const rawLimit = request.query.limit;
      const limit = rawLimit === undefined
        ? DEFAULT_PAGE_SIZE
        : Number(rawLimit);

      if (
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > MAX_PAGE_SIZE
      ) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_LIMIT",
            "Limit harus berupa angka antara 1 sampai 500"
          )
        );
      }

      let cursor: {
        recordedAt: Date;
        id: string;
      } | null = null;

      if (request.query.cursor !== undefined) {
        cursor = parseCursor(request.query.cursor);

        if (!cursor) {
          return reply.code(400).send(
            errorResponse(
              "INVALID_CURSOR",
              "Cursor riwayat lokasi tidak valid"
            )
          );
        }
      }

      const deviceResult = await database.query(
        `
          SELECT id
          FROM devices
          WHERE id = $1
            AND user_id = $2
            AND is_paired = TRUE
          LIMIT 1
        `,
        [deviceId, userId]
      );

      if (!deviceResult.rows[0]) {
        return reply.code(404).send(
          errorResponse(
            "DEVICE_NOT_FOUND",
            "Perangkat tidak ditemukan atau belum dipasangkan"
          )
        );
      }

      let result;

      if (cursor) {
        result = await database.query<LocationRow>(
          `
            WITH history_window AS (
              SELECT
                id,
                device_id,
                latitude,
                longitude,
                accuracy,
                altitude,
                speed,
                heading,
                recorded_at,
                received_at
              FROM device_locations
              WHERE device_id = $1
              ORDER BY recorded_at DESC, id DESC
              LIMIT ${MAX_HISTORY_RECORDS}
            )
            SELECT *
            FROM history_window
            WHERE (recorded_at, id) < ($2::timestamptz, $3::uuid)
            ORDER BY recorded_at DESC, id DESC
            LIMIT $4
          `,
          [
            deviceId,
            cursor.recordedAt,
            cursor.id,
            limit + 1
          ]
        );
      } else {
        result = await database.query<LocationRow>(
          `
            WITH history_window AS (
              SELECT
                id,
                device_id,
                latitude,
                longitude,
                accuracy,
                altitude,
                speed,
                heading,
                recorded_at,
                received_at
              FROM device_locations
              WHERE device_id = $1
              ORDER BY recorded_at DESC, id DESC
              LIMIT ${MAX_HISTORY_RECORDS}
            )
            SELECT *
            FROM history_window
            ORDER BY recorded_at DESC, id DESC
            LIMIT $2
          `,
          [
            deviceId,
            limit + 1
          ]
        );
      }

      const hasMore = result.rows.length > limit;
      const locations = result.rows.slice(0, limit);
      const lastLocation = locations[locations.length - 1];

      return {
        success: true,
        data: {
          deviceId,
          locations,
          total: locations.length,
          limit,
          hasMore,
          nextCursor: hasMore && lastLocation
            ? createCursor(lastLocation)
            : null,
          maximumHistoryRecords: MAX_HISTORY_RECORDS
        }
      };
    }
  );
}
